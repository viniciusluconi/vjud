package aiagent

// What the team does in an assistant's thread: the buttons under its messages, and messages of
// its own, usually a reply quoting one of the assistant's requests.

import (
	"context"
	"errors"
	"fmt"
	"runtime/debug"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
)

// Thread actions, one per button.
const (
	// ThreadActionAccept accepts a request's suggestion: the assistant continues the conversation following it.
	ThreadActionAccept = "accept"
	// ThreadActionReject rejects a request's suggestion: the team handles it.
	ThreadActionReject = "reject"
	// ThreadActionResolve closes a request the team handled itself.
	ThreadActionResolve = "resolve"
	// ThreadActionSend sends the message of a confirmation.
	ThreadActionSend = "send"
	// ThreadActionSkip closes a confirmation without sending.
	ThreadActionSkip = "skip"
	// ThreadActionCancel cancels a scheduled return.
	ThreadActionCancel = "cancel"
	// ThreadActionForget stops using a lesson; ThreadActionRestore uses it again.
	ThreadActionForget  = "forget"
	ThreadActionRestore = "restore"
)

const (
	ackNotLearnt = "Não guardei esta mensagem como orientação. Para responder a um pedido meu, clique com o botão direito no balão do pedido e escolha Responder."
	ackGotIt     = "Entendido."
)

// ThreadAction applies a button under a thread message and returns the message as it is now.
func (m *Manager) ThreadAction(assistantID int, uuid, action string, agentID int, agentName string) (models.ThreadMessage, error) {
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return msg, err
	}
	if msg.AssistantID != assistantID {
		return msg, ErrThreadNotFound
	}
	a, err := m.GetAssistant(assistantID)
	if err != nil {
		return msg, err
	}
	meta := parseThreadMeta(msg.Meta)
	decided := map[string]any{"decided_by": strings.TrimSpace(agentName), "decided_by_id": agentID, "decided_at": nowRFC3339()}
	cas := func(kind, from, to string, patch map[string]any) (models.ThreadMessage, error) {
		if msg.Kind != kind || msg.Status != from {
			return msg, ErrThreadNotPending
		}
		updated, ok := m.updateThread(uuid, from, to, patch)
		if !ok {
			return msg, ErrThreadNotPending
		}
		m.lo.Info("ai thread action", "assistant_id", assistantID, "uuid", uuid, "action", action, "agent_id", agentID)
		return updated, nil
	}

	switch action {
	case ThreadActionAccept:
		if msg.Kind != threadKindRequest || msg.Status != threadPending || len(meta.Suggestion) == 0 || !msg.ConversationID.Valid {
			return msg, ErrThreadNotPending
		}
		conv, err := m.convo.GetConversation(int(msg.ConversationID.Int), "", "")
		if err != nil {
			return msg, err
		}
		if err := m.canActOnSuggestion(conv); err != nil {
			return msg, err
		}
		updated, err := cas(threadKindRequest, threadPending, threadAccepted, decided)
		if err != nil {
			return msg, err
		}
		m.enqueue(conv.ID)
		go m.learn(learnInput{assistant: a, asked: msg.Content, answer: "Aceitou a sugestão do assistente, sem mudanças.", by: agentName, byID: agentID, source: updated})
		return updated, nil

	case ThreadActionReject:
		if len(meta.Suggestion) == 0 {
			return msg, ErrThreadNotPending
		}
		return cas(threadKindRequest, threadPending, threadRejected, decided)

	case ThreadActionResolve:
		return cas(threadKindRequest, threadPending, threadHandled, decided)

	case ThreadActionSend:
		return m.sendConfirmed(a, msg, meta, decided)

	case ThreadActionSkip:
		updated, err := cas(threadKindConfirm, threadPending, threadSkipped, decided)
		if err == nil && meta.ScheduleUUID != "" {
			m.updateThread(meta.ScheduleUUID, "", threadDone, map[string]any{"result": "skipped", "result_text": "a equipe preferiu não enviar"})
		}
		return updated, err

	case ThreadActionCancel:
		if msg.Kind == threadKindSchedule && msg.Status == threadPreparing {
			return cas(threadKindSchedule, threadPreparing, threadCancelled, decided)
		}
		return cas(threadKindSchedule, threadScheduled, threadCancelled, decided)

	case ThreadActionForget, ThreadActionRestore:
		from, to, active := threadActive, threadForgotten, false
		if action == ThreadActionRestore {
			from, to, active = threadForgotten, threadActive, true
		}
		if msg.Kind != threadKindLesson || msg.Status != from || meta.LessonID == 0 {
			return msg, ErrThreadNotPending
		}
		if _, err := m.q.SetLessonActive.Exec(meta.LessonID, assistantID, active); err != nil {
			m.lo.Error("error updating ai lesson", "lesson_id", meta.LessonID, "error", err)
			return msg, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
		}
		patch := map[string]any{"decided_by": strings.TrimSpace(agentName), "decided_by_id": agentID, "decided_at": nowRFC3339(), "result_text": ""}
		return cas(threadKindLesson, from, to, patch)
	}
	return msg, ErrThreadNotPending
}

// sendConfirmed sends the message of a confirmation the team approved. When the conversation moved
// on since the message was written, the assistant writes it again and asks again.
func (m *Manager) sendConfirmed(a models.Assistant, msg models.ThreadMessage, meta threadMeta, decided map[string]any) (models.ThreadMessage, error) {
	if msg.Kind != threadKindConfirm || msg.Status != threadPending || !msg.ConversationID.Valid || len(meta.Parts) == 0 {
		return msg, ErrThreadNotPending
	}
	conv, err := m.convo.GetConversation(int(msg.ConversationID.Int), "", "")
	if err != nil {
		return msg, err
	}
	if meta.PreparedLastID > 0 && m.latestPublicMessageID(conv.UUID) != meta.PreparedLastID {
		if reason := m.cannotPrepare(a.ID, conv.ID); reason != "" {
			updated, _ := m.updateThread(msg.UUID, threadPending, threadExpired, map[string]any{"result": "stale", "result_text": "a conversa mudou e " + reason})
			return updated, ErrThreadStale
		}
		updated, ok := m.updateThread(msg.UUID, threadPending, threadRevising, map[string]any{"result_text": "a conversa mudou desde que a mensagem foi escrita"})
		if !ok {
			return msg, ErrThreadNotPending
		}
		m.enqueue(conv.ID)
		return updated, ErrThreadStale
	}
	if m.windowNote(conv, a) == "closed" {
		return msg, ErrThreadCannotSend
	}
	updated, ok := m.updateThread(msg.UUID, threadPending, threadSending, decided)
	if !ok {
		return msg, ErrThreadNotPending
	}
	m.lo.Info("ai thread confirmation approved, sending", "assistant_id", a.ID, "uuid", msg.UUID, "conversation_uuid", conv.UUID, "agent_id", decided["decided_by_id"])
	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		m.deliverConfirmed(a, conv, updated, meta)
	}()
	return updated, nil
}

// deliverConfirmed sends the parts of an approved confirmation, with typing and pauses, and
// records the outcome on it and on its schedule.
func (m *Manager) deliverConfirmed(a models.Assistant, conv cmodels.Conversation, msg models.ThreadMessage, meta threadMeta) {
	defer func() {
		if r := recover(); r != nil {
			m.lo.Error("recovered from panic sending confirmed ai message", "uuid", msg.UUID, "panic", r, "stack", string(debug.Stack()))
			m.updateThread(msg.UUID, threadSending, threadFailed, map[string]any{"result": "failed", "result_text": "o envio falhou"})
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	last := m.lastInboundMessage(conv.UUID)
	m.typeFor(ctx, conv, last, partPause(meta.Parts[0]))
	sent, err := m.postPacedParts(ctx, conv, a, last, meta.Parts)
	status, patch := threadSent, map[string]any{"sent_at": nowRFC3339(), "result": "sent"}
	switch {
	case err != nil && sent == 0:
		status, patch = threadFailed, map[string]any{"result": "failed", "result_text": "o envio falhou: " + err.Error()}
	case sent < len(meta.Parts):
		patch["result_text"] = fmt.Sprintf("enviadas %d de %d mensagens: a conversa mudou no meio do envio", sent, len(meta.Parts))
	}
	m.updateThread(msg.UUID, threadSending, status, patch)
	if meta.ScheduleUUID != "" {
		text := "mensagem enviada"
		if status == threadFailed {
			text = "o envio falhou"
		}
		m.updateThread(meta.ScheduleUUID, "", threadDone, map[string]any{"result": status, "result_text": text})
	}
}

// closeInterruptedAnswers ends the answers the app was writing when it stopped.
func (m *Manager) closeInterruptedAnswers() {
	var uuids []string
	if err := m.db.Select(&uuids, `SELECT uuid FROM ai_thread_messages WHERE kind = 'note' AND status = 'working'`); err != nil {
		m.lo.Error("error fetching interrupted ai answers", "error", err)
		return
	}
	for _, uuid := range uuids {
		_ = m.FinishThreadAnswer(uuid, m.i18n.T("aiThread.answer.interrupted"), "")
	}
}

// closeInterruptedSends ends the confirmations the app was sending when it stopped. Part of the
// message may have gone out, so it is not sent again.
func (m *Manager) closeInterruptedSends() {
	var uuids []string
	if err := m.db.Select(&uuids, sqlInterruptedSends); err != nil {
		m.lo.Error("error fetching interrupted ai sends", "error", err)
		return
	}
	for _, uuid := range uuids {
		msg, ok := m.updateThread(uuid, threadSending, threadFailed, map[string]any{"result": "failed", "result_text": "o sistema reiniciou durante o envio: confira na conversa o que chegou a sair"})
		if !ok {
			continue
		}
		if schedule := parseThreadMeta(msg.Meta).ScheduleUUID; schedule != "" {
			m.updateThread(schedule, "", threadDone, map[string]any{"result": threadFailed, "result_text": "o envio falhou"})
		}
	}
}

// lastInboundMessage is the contact's latest message, used to show "typing..." on WhatsApp.
func (m *Manager) lastInboundMessage(convUUID string) cmodels.Message {
	private := false
	msgs, _, err := m.convo.GetConversationMessages(convUUID, 1, 30, &private, []string{cmodels.MessageIncoming})
	if err != nil || len(msgs) == 0 {
		return cmodels.Message{}
	}
	return msgs[0]
}

// askToSend asks the team in the thread before sending a message the assistant wrote but will
// not send on its own. lastID is the last message to or from the customer it had read.
func (m *Manager) askToSend(conv cmodels.Conversation, a models.Assistant, parts []string, reason string, lastID int) bool {
	meta := threadMeta{
		Contact:        threadContactOf(conv, ""),
		Parts:          parts,
		Reason:         reason,
		PreparedLastID: lastID,
		WindowNote:     m.windowNote(conv, a),
	}
	_, ok := m.postThread(a, threadPost{Kind: threadKindConfirm, Status: threadPending, ConversationID: conv.ID, Content: strings.Join(parts, "\n"), Meta: meta})
	return ok
}

// PostAgentThreadMessage writes a team message in the assistant's thread. A reply to a request
// that waits for the team answers it (the assistant continues the conversation following the
// answer), a reply to a confirmation corrects the message (the assistant writes it again and asks
// again), and a reply to a scheduled return guides it. The model then reads the message for a
// rule to learn.
func (m *Manager) PostAgentThreadMessage(assistantID int, content, replyToUUID string, agentID int, agentName string) (models.ThreadMessage, error) {
	content = strings.TrimSpace(content)
	if content == "" {
		return models.ThreadMessage{}, ErrThreadEmpty
	}
	content = clip(content, threadMaxText)
	a, err := m.GetAssistant(assistantID)
	if err != nil {
		return models.ThreadMessage{}, err
	}
	post := threadPost{Kind: threadKindMessage, AuthorID: agentID, Content: content}
	var target *models.ThreadMessage
	if replyToUUID != "" {
		t, err := m.GetThreadMessage(replyToUUID)
		if err != nil || t.AssistantID != assistantID {
			return models.ThreadMessage{}, ErrThreadNotFound
		}
		target = &t
		tmeta := parseThreadMeta(t.Meta)
		post.ReplyToID = t.ID
		if t.ConversationID.Valid {
			post.ConversationID = int(t.ConversationID.Int)
		}
		// postThread quotes it.
		post.Meta.Contact = tmeta.Contact
	}
	msg, ok := m.postThread(a, post)
	if !ok {
		return models.ThreadMessage{}, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	acted := false
	asked := ""
	if target != nil {
		acted = m.actOnAnswer(a, *target, msg, content, agentID, agentName)
		asked = target.Content
	}
	ack := ""
	switch {
	case target == nil:
		ack = ackNotLearnt
	case !acted:
		ack = ackGotIt
	}
	go m.learn(learnInput{assistant: a, asked: asked, answer: content, by: agentName, byID: agentID, source: msg, ackIfNothing: ack})
	return msg, nil
}

// quoteTextOf is the text a reply shows of the message it quotes.
func quoteTextOf(t models.ThreadMessage, meta threadMeta) string {
	if meta.Preview != "" {
		return meta.Preview
	}
	return strings.Join(strings.Fields(t.Content), " ")
}

// actOnAnswer applies a team reply to the message it quotes. It reports whether the reply set
// something in motion (or was answered in the thread), so no generic acknowledgement is needed.
func (m *Manager) actOnAnswer(a models.Assistant, target, reply models.ThreadMessage, text string, agentID int, agentName string) bool {
	g := threadGuidance{By: strings.TrimSpace(agentName), Text: text, At: nowRFC3339()}
	convID := 0
	if target.ConversationID.Valid {
		convID = int(target.ConversationID.Int)
	}
	note := func(content string) {
		m.postThread(a, threadPost{Kind: threadKindNote, ConversationID: convID, ReplyToID: reply.ID, Content: content, Meta: threadMeta{Text: content, Contact: parseThreadMeta(target.Meta).Contact}})
	}
	switch {
	case target.Kind == threadKindRequest && target.Status == threadPending:
		patch := map[string]any{"decided_by": g.By, "decided_by_id": agentID, "decided_at": g.At, "answer": text, "answer_uuid": reply.UUID}
		if convID == 0 {
			m.updateThread(target.UUID, threadPending, threadAnswered, patch)
			return false
		}
		conv, err := m.convo.GetConversation(convID, "", "")
		if err == nil {
			err = m.canActOnSuggestion(conv)
		}
		if err == nil {
			if _, ok := m.updateThread(target.UUID, threadPending, threadAnswered, patch); ok {
				m.enqueue(convID)
				return true
			}
			return false
		}
		// The assistant cannot write to the debtor now: keep the answer and say why.
		why := "a conversa não está mais com a IA"
		result := "not_with_ai"
		if errors.Is(err, ErrSuggestionWindowClosed) {
			why, result = "a janela de 24 horas do WhatsApp fechou", suggestionWindowClosed
		}
		patch["applied_at"], patch["result"] = nowRFC3339(), result
		m.updateThread(target.UUID, threadPending, threadAnswered, patch)
		note("Anotei a resposta, mas não posso escrever ao devedor agora: " + why + ". Responda a ele direto na conversa.")
		return true

	case target.Kind == threadKindConfirm && target.Status == threadPending:
		if _, ok := m.updateThread(target.UUID, threadPending, threadRevising, nil); !ok {
			return false
		}
		m.addGuidance(target.UUID, g)
		reason := "a mensagem não está ligada a uma conversa"
		if convID != 0 {
			reason = m.cannotPrepare(a.ID, convID)
		}
		if reason != "" {
			if fresh, err := m.GetThreadMessage(target.UUID); err == nil {
				m.closeUnpreparable(fresh, reason)
			}
			note("Não vou reescrever a mensagem: " + reason + ".")
			return true
		}
		m.enqueue(convID)
		return true

	case target.Kind == threadKindSchedule && (target.Status == threadScheduled || target.Status == threadPreparing):
		m.addGuidance(target.UUID, g)
		when := ""
		if target.DueAt.Valid {
			when = " de " + formatPacedTime(target.DueAt.Time, m.ai.WorkspaceLocation())
		}
		note("Anotado: vou seguir isso no retorno" + when + ".")
		return true
	}
	return false
}
