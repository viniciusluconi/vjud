package aiagent

// The assistant's notes to the team can carry a suggestion: what it would tell the debtor about
// each item the team has to handle. The team accepts or rejects it with the buttons under the note.
// Accepting puts the conversation back in the assistant's queue, and the next run continues the
// conversation following the accepted suggestion. The note's meta is the record: ai_suggestion
// holds the items, the decision (who, when) and, once the assistant acted, the result.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
)

const (
	suggestionPending  = "pending"
	suggestionAccepted = "accepted"
	suggestionRejected = "rejected"

	// Results of acting on an accepted suggestion.
	suggestionSent         = "sent"
	suggestionSilent       = "silent"
	suggestionFailed       = "failed"
	suggestionWindowClosed = "window_closed"
	suggestionSuperseded   = "superseded"
	suggestionNotWithAI    = "not_with_ai"

	// suggestionMaxAge is how long after the decision an accepted suggestion is still acted on.
	suggestionMaxAge = 24 * time.Hour
)

var (
	// ErrSuggestionNotPending means the note has no suggestion waiting for a decision (none, or it
	// was already accepted or rejected).
	ErrSuggestionNotPending = errors.New("suggestion not pending")
	// ErrSuggestionNotWithAI means the conversation is no longer with an enabled WhatsApp assistant,
	// so nobody would act on an accepted suggestion.
	ErrSuggestionNotWithAI = errors.New("conversation not with the assistant")
	// ErrSuggestionWindowClosed means WhatsApp's 24-hour window is closed, so the assistant could not
	// write to the debtor.
	ErrSuggestionWindowClosed = errors.New("whatsapp window closed")
)

// aiSuggestion is the ai_suggestion object in a note's meta.
type aiSuggestion struct {
	Status      string           `json:"status"`
	Kind        string           `json:"kind,omitempty"`
	Items       []suggestionItem `json:"items"`
	DecidedBy   string           `json:"decided_by,omitempty"`
	DecidedByID int              `json:"decided_by_id,omitempty"`
	DecidedAt   string           `json:"decided_at,omitempty"`
	AppliedAt   string           `json:"applied_at,omitempty"`
	Result      string           `json:"result,omitempty"`
}

// suggestionMeta is the meta of a new note that carries a suggestion.
func suggestionMeta(n teamNoteContent) json.RawMessage {
	if len(n.Suggestion) == 0 {
		return nil
	}
	raw, _ := json.Marshal(map[string]any{"ai_suggestion": aiSuggestion{Status: suggestionPending, Kind: n.Kind, Items: n.Suggestion}})
	return raw
}

const (
	sqlDecideSuggestion = `
UPDATE conversation_messages m
SET meta = jsonb_set(m.meta, '{ai_suggestion}', (m.meta->'ai_suggestion') || $3::jsonb), updated_at = NOW()
FROM conversations c
WHERE m.uuid = $1 AND c.uuid = $2 AND c.id = m.conversation_id AND m.private
  AND m.meta->'ai_suggestion'->>'status' = 'pending'
RETURNING m.meta`

	sqlAcceptedSuggestion = `
SELECT uuid, created_at, meta->'ai_suggestion' AS suggestion
FROM conversation_messages
WHERE conversation_id = $1 AND private
  AND meta->'ai_suggestion'->>'status' = 'accepted'
  AND NOT (meta->'ai_suggestion' ? 'applied_at')
ORDER BY id DESC
LIMIT 1`

	// An old note is acted on when it is accepted; only the recent ones are looked for again.
	sqlDecisionsToApply = `
SELECT conversation_id FROM ai_thread_messages
WHERE kind = 'request' AND status IN ('accepted', 'answered') AND conversation_id IS NOT NULL AND NOT (meta ? 'applied_at')
UNION
SELECT conversation_id FROM conversation_messages
WHERE created_at > now() - interval '7 days' AND private
  AND meta->'ai_suggestion'->>'status' = 'accepted' AND NOT (meta->'ai_suggestion' ? 'applied_at')
LIMIT 50`

	sqlSuggestionResult = `
UPDATE conversation_messages m
SET meta = jsonb_set(m.meta, '{ai_suggestion}', (m.meta->'ai_suggestion') || $2::jsonb), updated_at = NOW()
FROM conversations c
WHERE m.uuid = $1 AND c.id = m.conversation_id
RETURNING m.meta, c.uuid AS conversation_uuid`
)

// DecideSuggestion records the team's decision on the suggestion of an assistant's note and, when
// accepted, queues the assistant to continue the conversation following it. It returns the note's
// new meta.
func (m *Manager) DecideSuggestion(convUUID, noteUUID string, accept bool, agentID int, agentName string) (json.RawMessage, error) {
	conv, err := m.convo.GetConversation(0, convUUID, "")
	if err != nil {
		return nil, err
	}
	if accept {
		if err := m.canActOnSuggestion(conv); err != nil {
			return nil, err
		}
	}
	status := suggestionRejected
	if accept {
		status = suggestionAccepted
	}
	patch, _ := json.Marshal(map[string]any{
		"status":        status,
		"decided_by":    strings.TrimSpace(agentName),
		"decided_by_id": agentID,
		"decided_at":    time.Now().UTC().Format(time.RFC3339),
	})
	var meta json.RawMessage
	if err := m.db.Get(&meta, sqlDecideSuggestion, noteUUID, convUUID, patch); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrSuggestionNotPending
		}
		m.lo.Error("error recording ai suggestion decision", "conversation_uuid", convUUID, "message_uuid", noteUUID, "error", err)
		return nil, err
	}
	m.lo.Info("ai suggestion decided", "conversation_uuid", convUUID, "message_uuid", noteUUID, "status", status, "agent_id", agentID)
	m.convo.BroadcastMessageUpdate(convUUID, noteUUID, map[string]any{"meta": meta})
	if accept {
		m.enqueue(conv.ID)
	}
	return meta, nil
}

// canActOnSuggestion checks that the assistant would be able to continue the conversation.
func (m *Manager) canActOnSuggestion(conv cmodels.Conversation) error {
	if !conv.AssignedUserID.Valid || nonActionableCategories[conv.StatusCategory.String] {
		return ErrSuggestionNotWithAI
	}
	a, err := m.GetAssistantByUserID(int(conv.AssignedUserID.Int))
	if err != nil || !a.Enabled || !a.HumanPaced {
		return ErrSuggestionNotWithAI
	}
	if conv.InboxChannel == channelWhatsApp && !a.Pacing.WindowGuardDisabled {
		last, ok := m.lastInboundAt(conv.UUID)
		if !ok || time.Since(last) > whatsAppWindow-time.Minute {
			return ErrSuggestionWindowClosed
		}
	}
	return nil
}

// lastInboundAt is when the contact last wrote in the conversation.
func (m *Manager) lastInboundAt(convUUID string) (time.Time, bool) {
	private := false
	msgs, _, err := m.convo.GetConversationMessages(convUUID, 1, 30, &private, []string{cmodels.MessageIncoming})
	if err != nil || len(msgs) == 0 {
		return time.Time{}, false
	}
	return msgs[0].CreatedAt, true
}

// acceptedSuggestion is an accepted suggestion, or an answered request, the assistant has not
// acted on yet.
type acceptedSuggestion struct {
	NoteUUID   string    `db:"uuid"`
	NoteAt     time.Time `db:"created_at"`
	Suggestion []byte    `db:"suggestion"`
	parsed     aiSuggestion
	// thread is the request in the assistant's thread; nil for a note in the conversation.
	thread *models.ThreadMessage
	// answer is what the team replied to the request; empty when it accepted the suggestion.
	answer string
	// asked is the request's text, shown to the model with the answer.
	asked string
	// order is set when nobody asked: the team told the assistant to do answer.
	order bool
}

// what tells the team which decision a note is about.
func (s *acceptedSuggestion) what() string {
	if s.order {
		return "A equipe deu uma ordem"
	}
	if s.answer != "" {
		return "A equipe respondeu ao pedido"
	}
	return "A sugestão foi aceita"
}

// decidedAt is when the team decided; zero when unknown.
func (s *acceptedSuggestion) decidedAt() time.Time {
	at, _ := time.Parse(time.RFC3339, s.parsed.DecidedAt)
	return at
}

// pendingDecision is what the team decided in the conversation and the assistant has not acted on
// yet: a request it answered or a suggestion it accepted.
func (m *Manager) pendingDecision(convID int) (*acceptedSuggestion, bool) {
	if s, ok := m.pendingThreadDecision(convID); ok {
		return s, true
	}
	var s acceptedSuggestion
	if err := m.db.Get(&s, sqlAcceptedSuggestion, convID); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error loading accepted ai suggestion", "conversation_id", convID, "error", err)
		}
		return nil, false
	}
	if err := json.Unmarshal(s.Suggestion, &s.parsed); err != nil || len(s.parsed.Items) == 0 {
		m.setSuggestionResult(s.NoteUUID, suggestionFailed)
		return nil, false
	}
	return &s, true
}

// pendingThreadDecision is the conversation's request in the assistant's thread that the team
// accepted or answered and the assistant has not acted on yet.
func (m *Manager) pendingThreadDecision(convID int) (*acceptedSuggestion, bool) {
	var uuid string
	if err := m.db.Get(&uuid, sqlPendingThreadDecision, convID); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error loading ai thread decision", "conversation_id", convID, "error", err)
		}
		return nil, false
	}
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return nil, false
	}
	meta := parseThreadMeta(msg.Meta)
	s := &acceptedSuggestion{
		NoteUUID: msg.UUID,
		NoteAt:   msg.CreatedAt,
		parsed:   aiSuggestion{Status: msg.Status, Kind: meta.NoteKind, Items: meta.Suggestion, DecidedBy: meta.DecidedBy, DecidedByID: meta.DecidedByID, DecidedAt: meta.DecidedAt},
		thread:   &msg,
		answer:   strings.TrimSpace(meta.Answer),
		asked:    msg.Content,
		order:    meta.Order,
	}
	if s.answer == "" && len(s.parsed.Items) == 0 {
		m.setDecisionResult(s, suggestionFailed)
		return nil, false
	}
	return s, true
}

// resumeDecision puts back in the queue a conversation where the assistant still has a decision to
// act on: the app may have restarted, or its queue been full. One it can no longer act on is closed.
func (m *Manager) resumeDecision(convID int) {
	conv, err := m.convo.GetConversation(convID, "", "")
	if err != nil {
		return
	}
	if errors.Is(m.canActOnSuggestion(conv), ErrSuggestionNotWithAI) {
		if s, ok := m.pendingDecision(convID); ok {
			m.setDecisionResult(s, suggestionNotWithAI)
		}
		return
	}
	m.enqueueIdle(convID)
}

// setDecisionResult closes an accepted suggestion or answered request with what the assistant did.
func (m *Manager) setDecisionResult(s *acceptedSuggestion, result string) {
	if s.thread == nil {
		m.setSuggestionResult(s.NoteUUID, result)
		return
	}
	m.updateThread(s.NoteUUID, "", "", map[string]any{"applied_at": nowRFC3339(), "result": result})
}

// setSuggestionResult closes an accepted suggestion with what the assistant did about it.
func (m *Manager) setSuggestionResult(noteUUID, result string) {
	patch, _ := json.Marshal(map[string]any{"applied_at": time.Now().UTC().Format(time.RFC3339), "result": result})
	var row struct {
		Meta             json.RawMessage `db:"meta"`
		ConversationUUID string          `db:"conversation_uuid"`
	}
	if err := m.db.Get(&row, sqlSuggestionResult, noteUUID, patch); err != nil {
		m.lo.Error("error saving ai suggestion result", "message_uuid", noteUUID, "error", err)
		return
	}
	m.convo.BroadcastMessageUpdate(row.ConversationUUID, noteUUID, map[string]any{"meta": row.Meta})
}

// newestPublicMessage is the conversation's latest message the contact can see (CSAT left out).
func (m *Manager) newestPublicMessage(convUUID string) (cmodels.Message, bool) {
	private := false
	msgs, _, err := m.convo.GetConversationMessages(convUUID, 1, 5, &private, []string{cmodels.MessageIncoming, cmodels.MessageOutgoing})
	if err != nil {
		return cmodels.Message{}, false
	}
	for _, msg := range msgs {
		if !msg.HasCSAT() && !msg.IsContinuityMessage() {
			return msg, true
		}
	}
	return cmodels.Message{}, false
}

// suggestionDecisionLine tells the model, under one of its own notes, what the team decided about
// the note's suggestion.
func suggestionDecisionLine(meta map[string]any) string {
	sg, _ := meta["ai_suggestion"].(map[string]any)
	if sg == nil {
		return ""
	}
	by, _ := sg["decided_by"].(string)
	if by = strings.TrimSpace(by); by == "" {
		by = "equipe"
	}
	switch sg["status"] {
	case suggestionAccepted:
		return "\n[A equipe (" + by + ") aceitou esta sugestão.]"
	case suggestionRejected:
		return "\n[A equipe (" + by + ") recusou esta sugestão: não a use; a equipe cuida deste assunto.]"
	}
	return "\n[Sugestão aguardando a decisão da equipe.]"
}

// suggestionApprovalTurn is the last history entry of a run that acts on an accepted suggestion: a
// team note saying what was accepted, or what the team answered to the request.
func suggestionApprovalTurn(s *acceptedSuggestion, now time.Time, loc *time.Location) aimodels.ChatMessage {
	approver := strings.TrimSpace(s.parsed.DecidedBy)
	if approver == "" {
		approver = "equipe"
	}
	if s.order {
		text := "A equipe (" + approver + ") mandou você fazer isto nesta conversa:\n" + s.answer + "\n\n" +
			"Faça agora, com as suas ferramentas. Esta ordem é a autorização da equipe: não peça outra nem acione a equipe para fazer o que você mesmo consegue. " +
			"Uma ferramenta que gera, envia ou registra algo só foi usada se você a chamou agora e ela respondeu com sucesso: não diga ao devedor que fez algo sem isso. " +
			"Quando ela devolver uma prévia, mostre-a ao devedor e peça a confirmação dele antes do passo seguinte, mesmo que ele já tenha aceitado antes. " +
			"Se a ferramenta recusar ou falhar, use acionar_equipe com o motivo exato que ela devolveu. " +
			"Escreva a <mensagem> na voz do escritório, sem dizer que alguém mandou ou foi consultado, e responda também ao que o devedor escreveu e ficou sem resposta."
		return aimodels.ChatMessage{Role: aimodels.RoleUser, Content: "[" + formatPacedTime(now, loc) + " · " + labelTeamNotePrefx + approver + labelTeamNoteSufx + "]\n" + text}
	}
	if s.answer != "" {
		text := "A equipe respondeu ao seu pedido de " + formatPacedTime(s.NoteAt, loc) + " na conversa com a IA.\n" +
			"Seu pedido:\n" + strings.TrimSpace(s.asked) + "\n\n" +
			"Resposta da equipe (" + approver + "):\n" + s.answer + "\n\n" +
			"Continue agora a conversa com o devedor conforme essa resposta: escreva a <mensagem> na voz do escritório, sem dizer que a equipe respondeu ou que alguém foi consultado, e sem inventar nada além do que a resposta diz. " +
			"Se a resposta disser que a equipe vai falar com o devedor, que não é para responder ou que o assunto está encerrado, use nao_responder. " +
			"Não repita o que já foi dito na conversa e não acione a equipe de novo por este assunto, salvo se a resposta pedir algo que só a equipe faz. " +
			"Se o devedor escreveu algo depois do seu pedido, responda também a isso."
		return aimodels.ChatMessage{Role: aimodels.RoleUser, Content: "[" + formatPacedTime(now, loc) + " · " + labelTeamNotePrefx + approver + labelTeamNoteSufx + "]\n" + text}
	}
	text := "A equipe aprovou a sugestão da sua nota de " + formatPacedTime(s.NoteAt, loc) + ":\n" + suggestionText(s.parsed.Items) + "\n" +
		"Continue agora a conversa com o devedor conforme essa sugestão aprovada: escreva a <mensagem> com o que ela diz, na voz do escritório, sem dizer que a equipe aprovou ou que alguém foi consultado. " +
		"Não repita o que já foi dito na conversa e não acione a equipe de novo por este assunto. Se a sugestão disser para registrar algo no acordo, use registrar_no_acordo. " +
		"Se o devedor escreveu algo depois da sua nota, responda também a isso."
	return aimodels.ChatMessage{Role: aimodels.RoleUser, Content: "[" + formatPacedTime(now, loc) + " · " + labelTeamNotePrefx + approver + labelTeamNoteSufx + "]\n" + text}
}

// runAcceptedSuggestion continues the conversation following a suggestion the team accepted, or
// the team's answer to a request in the assistant's thread. msgs is the conversation's history,
// oldest first.
func (m *Manager) runAcceptedSuggestion(ctx context.Context, conv cmodels.Conversation, a models.Assistant, msgs []cmodels.Message, s *acceptedSuggestion) {
	what := s.what()
	sysUser, _ := m.user.GetSystemUser()
	decided := s.decidedAt()
	if !decided.IsZero() && slices.ContainsFunc(msgs, func(msg cmodels.Message) bool {
		// The decision is stored without the fraction of the second.
		return msg.CreatedAt.Sub(decided) > time.Second && fromOffice(msg, sysUser.ID)
	}) {
		// Somebody of the office did not wait for the assistant.
		m.setDecisionResult(s, suggestionSuperseded)
		return
	}
	if !decided.IsZero() && time.Since(decided) > suggestionMaxAge {
		m.setDecisionResult(s, suggestionFailed)
		m.teamNote(conv, a, noteUrgencyExecute, what+" há mais de 24 horas, mas a IA não chegou a continuar a conversa. Confira a conversa e responda manualmente.", nil)
		return
	}
	last := lastPublic(msgs)
	var lastInbound *cmodels.Message
	for i := len(msgs) - 1; i >= 0; i-- {
		if !msgs[i].Private && msgs[i].Type == cmodels.MessageIncoming && msgs[i].SenderID == conv.ContactID {
			lastInbound = &msgs[i]
			break
		}
	}
	if last == nil || lastInbound == nil {
		m.setDecisionResult(s, suggestionFailed)
		return
	}
	if conv.InboxChannel == channelWhatsApp && !a.Pacing.WindowGuardDisabled && time.Since(lastInbound.CreatedAt) > whatsAppWindow-time.Minute {
		m.setDecisionResult(s, suggestionWindowClosed)
		m.teamNote(conv, a, noteUrgencyExecute, what+", mas a janela de 24 horas do WhatsApp fechou e a IA não pode mais escrever ao devedor. Responda com um modelo aprovado ou aguarde o devedor escrever de novo.", []string{tagWindow})
		return
	}
	var turns int
	if err := m.q.CountAITurnsLastDay.Get(&turns, conv.ID, a.UserID); err == nil && turns >= a.MaxTurns {
		m.setDecisionResult(s, suggestionFailed)
		m.teamNote(conv, a, noteUrgencyExecute, fmt.Sprintf(what+", mas a IA já respondeu %d vezes nas últimas 24 horas nesta conversa (limite de segurança) e não continuou a conversa. Responda manualmente.", turns), nil)
		return
	}

	loc := m.ai.WorkspaceLocation()
	cal := m.loadCalendar(a.Pacing.BusinessHoursID)
	now := time.Now()
	history := m.buildPacedHistory(msgs, conv.ContactID, sysUser.ID, loc)
	if block := customerContextBlock(conv, contactFieldLines(conv.Contact), loc); block != "" {
		history = append([]aimodels.ChatMessage{{Role: aimodels.RoleUser, Content: block}}, history...)
	}
	history = append(history, suggestionApprovalTurn(s, now, loc))

	outcome := &runOutcome{}
	tools := []ai.Tool{
		&silenceTool{outcome: outcome},
		&notifyTeamTool{m: m, conv: conv, assistant: a, outcome: outcome},
		&scheduleReturnTool{m: m, a: a, cal: cal, now: now, outcome: outcome},
	}
	tools = append(tools, m.orvyaTools(a, conv.ID, conv.Contact.PhoneNumber.String, outcome, m.pacedOrvyaHooks(conv, a))...)
	tools = append(tools, m.pacedKnowledgeTools(a)...)
	tctx := pacedToolContext(conv, msgs, outcome)
	runCtx, cancel := context.WithTimeout(ctx, emailRunTimeout)
	defer cancel()
	m.lo.Info("ai paced: acting on accepted suggestion", "conversation_uuid", conv.UUID, "message_uuid", s.NoteUUID, "answered", s.answer != "")
	answer, err := m.ai.RunAgentWithTools(runCtx, m.pacedSystemPrompt(a, now, cal), history, m.maxSteps, tctx, a.ToolIDs, false, false, tools)
	if ctx.Err() != nil {
		// The app is stopping: the sweeper resumes the decision after the restart.
		return
	}

	fresh, ferr := m.convo.GetConversation(conv.ID, "", "")
	if ferr != nil || !fresh.AssignedUserID.Valid || int(fresh.AssignedUserID.Int) != a.UserID || nonActionableCategories[fresh.StatusCategory.String] {
		m.setDecisionResult(s, suggestionFailed)
		return
	}
	// A new message during the run. From the debtor: leave the suggestion accepted and unapplied,
	// so the run that answers the new message acts on it with everything in view. From the office:
	// someone already answered, so the suggestion is closed.
	if newest, ok := m.newestPublicMessage(conv.UUID); !ok || newest.ID != last.ID {
		if ok && newest.Type == cmodels.MessageIncoming && newest.SenderID == conv.ContactID {
			m.lo.Debug("ai paced: debtor wrote while acting on suggestion, will run again", "conversation_uuid", conv.UUID)
			return
		}
		m.setDecisionResult(s, suggestionSuperseded)
		return
	}
	if err != nil {
		m.lo.Error("error acting on accepted ai suggestion", "conversation_uuid", conv.UUID, "error", err)
		m.setDecisionResult(s, suggestionFailed)
		m.teamNote(conv, a, noteUrgencyExecute, what+", mas a IA não conseguiu preparar a resposta (falha no provedor de IA). Responda manualmente.", nil)
		return
	}
	if outcome.silent {
		if draft, _, blocked := extractPacedMessage(answer); blocked == "" {
			m.setDecisionResult(s, suggestionFailed)
			parts := []string{draft}
			if a.Pacing.QuickReplies() {
				parts = splitPacedMessage(draft)
			}
			if !m.askToSend(conv, a, parts, what+", mas fiquei em dúvida entre responder e ficar em silêncio", last.ID) {
				m.teamNote(conv, a, noteUrgencyExecute, what+", mas a IA ficou em dúvida entre responder e ficar em silêncio e não enviou nada. Confira e, se for o caso, envie a resposta que ela preparou:\n\n"+draft, nil)
			}
			return
		}
		m.setDecisionResult(s, suggestionSilent)
		m.saveRunSchedules(conv, a, outcome, cal)
		if s.thread != nil {
			m.reportOnDecision(conv, a, s, "Não enviei nada ao devedor: "+strings.TrimSpace(outcome.silenceReason)+".")
			return
		}
		m.teamNote(conv, a, noteUrgencyExecute, what+", mas a IA decidiu não enviar nada ao devedor ("+outcome.silenceReason+"). Confira a conversa.", nil)
		return
	}
	msg, _, blocked := extractPacedMessage(answer)
	if blocked != "" {
		m.setDecisionResult(s, suggestionFailed)
		m.teamNote(conv, a, noteUrgencyExecute, what+", mas a IA não conseguiu preparar uma resposta segura ("+blocked+"). Responda manualmente.", nil)
		return
	}
	parts := []string{msg}
	if a.Pacing.QuickReplies() {
		parts = splitPacedMessage(msg)
	}
	if !m.typeFor(ctx, conv, *lastInbound, partPause(parts[0])) {
		return
	}
	// Recorded before anything goes out: a send that a restart cuts short is not done again.
	m.setDecisionResult(s, suggestionSent)
	sent, err := m.postPacedParts(ctx, conv, a, *lastInbound, parts)
	if err != nil && sent == 0 {
		m.setDecisionResult(s, suggestionFailed)
		m.teamNote(conv, a, noteUrgencyExecute, what+" e a IA preparou a resposta, mas o envio falhou. Responda manualmente.\n\nResposta preparada:\n"+strings.Join(parts, "\n"), nil)
		return
	}
	if err != nil {
		m.teamNote(conv, a, noteUrgencyExecute, fmt.Sprintf("A IA enviou %d de %d mensagens da resposta e o envio do restante falhou. Confira a conversa.\n\nNão enviado:\n%s", sent, len(parts), strings.Join(parts[sent:], "\n")), nil)
	}
	m.saveRunSchedules(conv, a, outcome, cal)
	if s.thread != nil {
		m.reportOnDecision(conv, a, s, "Enviei ao devedor:\n"+strings.Join(parts[:max(sent, 1)], "\n"))
	}
	if last.ID == lastInbound.ID {
		m.markHandled(conv.ID, lastInbound.ID)
	}
}

// reportOnDecision tells the team in the thread what the assistant did with its decision, as a
// reply to the request.
func (m *Manager) reportOnDecision(conv cmodels.Conversation, a models.Assistant, s *acceptedSuggestion, text string) {
	meta := parseThreadMeta(s.thread.Meta)
	m.postThread(a, threadPost{Kind: threadKindNote, ConversationID: conv.ID, ReplyToID: s.thread.ID, Content: text, Meta: threadMeta{Text: text, Contact: meta.Contact}})
}
