package aiagent

// Scheduled returns. When the assistant promises the debtor a return ("te retorno amanhã") or the
// debtor asks to be contacted on a date, it schedules the return (agendar_retorno). The schedule
// shows in the assistant's thread. At its time the assistant writes the message with what is new
// in the conversation, and asks the team in the thread before sending it: nothing it scheduled is
// sent without the team's confirmation. A correction (a reply to the confirmation) has it write
// the message again and ask again.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/jmoiron/sqlx/types"
)

const (
	// scheduleSweepEvery is how many pacing sweeps (2 s each) pass between checks for due returns.
	scheduleSweepEvery = 15
	// scheduleMinLead and scheduleMaxAhead bound when a return may be scheduled.
	scheduleMinLead  = 5 * time.Minute
	scheduleMaxAhead = 60 * 24 * time.Hour
	// scheduleRetry is the wait after a failed preparation; after scheduleMaxAttempts the team is told.
	scheduleRetry       = 15 * time.Minute
	scheduleMaxAttempts = 3
	// defaultReturnHour is the local hour a return goes out when only a date is known.
	defaultReturnHour = 10
)

var scheduleParams = types.JSONText(`{
	"type": "object",
	"properties": {
		"quando": {"type": "string", "description": "Data e hora em que você vai escrever ao devedor, no fuso do escritório, no formato AAAA-MM-DD HH:MM (ex.: 2026-12-16 10:00). Para um retorno prometido 'até amanhã', escolha amanhã num horário de expediente, antes do fim do prazo; para uma data pedida pelo devedor, essa data de manhã."},
		"assunto": {"type": "string", "description": "Do que é o retorno, em uma frase, com o que você vai precisar dizer ou conferir (ex.: 'Enviar ao devedor o valor atualizado que a equipe vai calcular', 'Lembrar a parcela de 20/01 que ele pediu para ser lembrado')."},
		"mensagem_prevista": {"type": "string", "description": "O que você pretende escrever, se já souber. Na hora você reescreve com o que houver de novo."}
	},
	"required": ["quando", "assunto"]
}`)

// plannedReturn is a return the assistant scheduled in a run.
type plannedReturn struct {
	due     time.Time
	subject string
	draft   string
}

// promisedReturn is a deadline the assistant promised the debtor in a team note.
type promisedReturn struct {
	deadline string
	subject  string
}

// scheduleReturnTool lets the paced assistant schedule a return to the debtor.
type scheduleReturnTool struct {
	m       *Manager
	a       models.Assistant
	cal     calendar
	now     time.Time
	outcome *runOutcome
	dryRun  bool
}

func (t *scheduleReturnTool) Name() string { return "agendar_retorno" }

func (t *scheduleReturnTool) Description() string {
	return "Agendar um retorno ao devedor: na data e hora indicadas você é chamado de novo para escrever a mensagem de retorno, que só é enviada depois que a equipe confirmar. Use sempre que prometer retorno com prazo ou quando o devedor pedir para ser procurado numa data. Um novo agendamento nesta conversa substitui o anterior. Ao devedor, fale só do prazo, nunca de agendamento."
}

func (t *scheduleReturnTool) Parameters() types.JSONText { return scheduleParams }

func (t *scheduleReturnTool) Execute(_ context.Context, args string) (string, error) {
	var in struct {
		Quando   string `json:"quando"`
		Assunto  string `json:"assunto"`
		Mensagem string `json:"mensagem_prevista"`
	}
	if err := json.Unmarshal([]byte(args), &in); err != nil {
		return "", fmt.Errorf("invalid arguments: %w", err)
	}
	due, ok := parseReturnTime(in.Quando, t.cal.loc)
	if !ok {
		return "Data e hora inválidas: use o formato AAAA-MM-DD HH:MM. Nada foi agendado.", nil
	}
	if due.Before(t.now.Add(scheduleMinLead)) {
		return "Esse horário já passou ou está perto demais. Escolha um horário futuro. Nada foi agendado.", nil
	}
	if due.After(t.now.Add(scheduleMaxAhead)) {
		return "Esse horário está a mais de 60 dias. Escolha uma data mais próxima. Nada foi agendado.", nil
	}
	due = t.cal.nextOpen(due)
	subject := strings.TrimSpace(in.Assunto)
	if subject == "" {
		subject = "retorno ao devedor"
	}
	pr := plannedReturn{due: due, subject: readableNumbers(subject), draft: strings.TrimSpace(in.Mensagem)}
	// A new schedule in the same run replaces the previous one.
	t.outcome.schedules = []plannedReturn{pr}
	when := formatPacedTime(due, t.cal.loc)
	t.outcome.trace = append(t.outcome.trace, "agendar_retorno: "+when+" — "+pr.subject)
	if t.dryRun {
		t.outcome.previewNotes = append(t.outcome.previewNotes, "retorno agendado para "+when+": "+pr.subject)
	}
	return "Retorno agendado para " + when + ". Nessa hora você será chamado para escrever a mensagem, que só sai depois que a equipe confirmar. Ao devedor, diga só o prazo, sem falar de agendamento.", nil
}

var returnTimeLayouts = []string{"2006-01-02 15:04", "2006-01-02T15:04", "2006-01-02 15:04:05", "2006-01-02T15:04:05", "02/01/2006 15:04", "2006-01-02", "02/01/2006"}

// parseReturnTime reads the date and time the model gave, in the workspace time zone; a date alone
// means the morning of that day.
func parseReturnTime(s string, loc *time.Location) (time.Time, bool) {
	s = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(s), "h"))
	for _, layout := range returnTimeLayouts {
		t, err := time.ParseInLocation(layout, s, loc)
		if err != nil {
			continue
		}
		if !strings.Contains(layout, "15") {
			t = t.Add(defaultReturnHour * time.Hour)
		}
		return t, true
	}
	return time.Time{}, false
}

var (
	deadlineDateRe = regexp.MustCompile(`\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b`)
	weekdayNames   = map[string]time.Weekday{"domingo": time.Sunday, "segunda": time.Monday, "terça": time.Tuesday, "terca": time.Tuesday, "quarta": time.Wednesday, "quinta": time.Thursday, "sexta": time.Friday, "sábado": time.Saturday, "sabado": time.Saturday}
)

// returnFromDeadline picks when to return for a deadline promised in words ("até amanhã, 16/12",
// "até sexta"): the morning of the promised day, or of the next business day when the text names
// no day. It is the fallback for runs that promised a return without scheduling it.
func returnFromDeadline(deadline string, now time.Time, cal calendar) time.Time {
	l := now.In(cal.loc)
	low := strings.ToLower(deadline)
	var day time.Time
	if mm := deadlineDateRe.FindStringSubmatch(low); mm != nil {
		d, _ := strconv.Atoi(mm[1])
		mo, _ := strconv.Atoi(mm[2])
		y := l.Year()
		if mm[3] != "" {
			y, _ = strconv.Atoi(mm[3])
			if y < 100 {
				y += 2000
			}
		}
		if d >= 1 && d <= 31 && mo >= 1 && mo <= 12 {
			day = time.Date(y, time.Month(mo), d, 0, 0, 0, 0, cal.loc)
			if mm[3] == "" && day.Before(dayStart(l, cal.loc)) {
				day = day.AddDate(1, 0, 0)
			}
		}
	}
	if day.IsZero() {
		switch {
		case strings.Contains(low, "hoje"):
			day = dayStart(l, cal.loc)
		case strings.Contains(low, "amanhã") || strings.Contains(low, "amanha"):
			day = dayStart(l, cal.loc).AddDate(0, 0, 1)
		default:
			for name, wd := range weekdayNames {
				if strings.Contains(low, name) {
					day = dayStart(l, cal.loc)
					for i := 1; i <= 7; i++ {
						if d := day.AddDate(0, 0, i); d.Weekday() == wd {
							day = d
							break
						}
					}
					break
				}
			}
		}
	}
	if day.IsZero() {
		day = dayStart(cal.nextBusinessDayOpening(l), cal.loc)
	}
	due := day.Add(defaultReturnHour * time.Hour)
	if dayStart(day, cal.loc).Equal(dayStart(l, cal.loc)) {
		// Today: a couple of hours from now, still before the day ends.
		due = l.Add(2 * time.Hour)
	}
	if due.Before(now.Add(scheduleMinLead)) {
		due = now.Add(2 * time.Hour)
	}
	return cal.nextOpen(due)
}

// saveRunSchedules saves the returns a run scheduled, or schedules the deadline a team note
// promised when the assistant did not schedule it itself. Called once the run's reply went out
// (or its silence was decided), so a dropped reply leaves no schedule behind.
func (m *Manager) saveRunSchedules(conv cmodels.Conversation, a models.Assistant, outcome *runOutcome, cal calendar) {
	plans := outcome.schedules
	if len(plans) == 0 && len(outcome.promisedReturn) > 0 {
		p := outcome.promisedReturn[len(outcome.promisedReturn)-1]
		subject := "Retorno prometido ao devedor (" + p.deadline + ")"
		if p.subject != "" {
			subject += ": " + p.subject
		}
		plans = []plannedReturn{{due: returnFromDeadline(p.deadline, time.Now(), cal), subject: readableNumbers(subject)}}
	}
	for _, p := range plans {
		m.scheduleReturn(conv, a, p)
	}
}

// scheduleReturn posts a schedule in the thread, replacing the conversation's open one.
func (m *Manager) scheduleReturn(conv cmodels.Conversation, a models.Assistant, p plannedReturn) {
	var open []string
	if err := m.q.GetOpenConvSchedules.Select(&open, conv.ID); err != nil {
		m.lo.Error("error fetching open ai schedules", "conversation_id", conv.ID, "error", err)
	}
	for _, uuid := range open {
		m.updateThread(uuid, threadScheduled, threadCancelled, map[string]any{"result": "replaced", "result_text": "substituído por um novo agendamento"})
	}
	meta := threadMeta{Contact: threadContactOf(conv, ""), Subject: p.subject, Draft: p.draft}
	content := "Retorno agendado para " + formatPacedTime(p.due, m.ai.WorkspaceLocation()) + ": " + p.subject
	m.postThread(a, threadPost{Kind: threadKindSchedule, Status: threadScheduled, ConversationID: conv.ID, DueAt: p.due, Content: content, Meta: meta})
}

// sweepSchedules moves due schedules to preparation and queues the conversations whose returns
// or corrected confirmations wait to be written, and those with a decision of the team to act on.
func (m *Manager) sweepSchedules() {
	var decided []int
	if err := m.db.Select(&decided, sqlDecisionsToApply); err != nil {
		m.lo.Error("error fetching ai decisions to apply", "error", err)
	}
	for _, convID := range decided {
		m.resumeDecision(convID)
	}
	var due []string
	if err := m.q.GetDueThreadSchedules.Select(&due); err != nil {
		m.lo.Error("error fetching due ai schedules", "error", err)
		return
	}
	for _, uuid := range due {
		m.updateThread(uuid, threadScheduled, threadPreparing, nil)
	}
	var waiting []string
	if err := m.db.Select(&waiting, sqlThreadsToPrepare); err != nil {
		m.lo.Error("error fetching ai thread messages to prepare", "error", err)
		return
	}
	for _, uuid := range waiting {
		msg, err := m.GetThreadMessage(uuid)
		if err != nil || !msg.ConversationID.Valid {
			continue
		}
		convID := int(msg.ConversationID.Int)
		if reason := m.cannotPrepare(msg.AssistantID, convID); reason != "" {
			m.closeUnpreparable(msg, reason)
			continue
		}
		m.enqueueIdle(convID)
	}
}

// cannotPrepare says why the assistant cannot write a return in the conversation now, if it can't.
func (m *Manager) cannotPrepare(assistantID, convID int) string {
	conv, err := m.convo.GetConversation(convID, "", "")
	if err != nil {
		return "a conversa não foi encontrada"
	}
	a, err := m.GetAssistant(assistantID)
	if err != nil || !a.Enabled || !a.HumanPaced {
		return "o assistente está desligado"
	}
	if !conv.AssignedUserID.Valid || int(conv.AssignedUserID.Int) != a.UserID {
		return "a conversa não está mais com a IA"
	}
	if nonActionableCategories[conv.StatusCategory.String] {
		return "a conversa não está aberta"
	}
	return ""
}

// closeUnpreparable ends a schedule or correction the assistant can no longer act on.
func (m *Manager) closeUnpreparable(msg models.ThreadMessage, reason string) {
	patch := map[string]any{"result": "not_with_ai", "result_text": reason}
	switch msg.Kind {
	case threadKindSchedule:
		m.updateThread(msg.UUID, msg.Status, threadCancelled, patch)
	case threadKindConfirm:
		m.updateThread(msg.UUID, msg.Status, threadExpired, patch)
	}
}

// returnToPrepare is the schedule or corrected confirmation of the conversation waiting to be
// written, if any.
func (m *Manager) returnToPrepare(convID int) (models.ThreadMessage, bool) {
	var uuid string
	if err := m.db.Get(&uuid, sqlThreadToPrepare, convID); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error fetching ai return to prepare", "conversation_id", convID, "error", err)
		}
		return models.ThreadMessage{}, false
	}
	msg, err := m.GetThreadMessage(uuid)
	return msg, err == nil
}

// returnTurn is the last history entry of a run that writes a scheduled return or rewrites a
// confirmation: what the return is about and what the team said.
func returnTurn(src models.ThreadMessage, meta threadMeta, schedMeta threadMeta, now time.Time, loc *time.Location) aimodels.ChatMessage {
	var b strings.Builder
	subject := strings.TrimSpace(meta.Subject)
	if subject == "" {
		subject = strings.TrimSpace(schedMeta.Subject)
	}
	if src.Kind == threadKindSchedule {
		b.WriteString("Chegou a hora do retorno ao devedor que você agendou em " + formatPacedTime(src.CreatedAt, loc) + ": " + subject + ".\n")
		if d := strings.TrimSpace(meta.Draft); d != "" {
			b.WriteString("Mensagem que você previu na época: " + d + "\n")
		}
	} else {
		b.WriteString("A equipe pediu para você reescrever a mensagem que ia enviar ao devedor")
		if subject != "" {
			b.WriteString(" (" + subject + ")")
		}
		b.WriteString(".\nMensagem que você tinha escrito: " + strings.Join(meta.Parts, " ") + "\n")
	}
	guidance := meta.Guidance
	if src.Kind == threadKindConfirm {
		guidance = append(slices.Clone(schedMeta.Guidance), meta.Guidance...)
	}
	if len(guidance) > 0 {
		b.WriteString("Orientações da equipe (siga-as):\n")
		for _, g := range guidance {
			b.WriteString("- " + g.By + ": " + g.Text + "\n")
		}
	}
	b.WriteString("Escreva agora a mensagem ao devedor, entre <mensagem> e </mensagem>, com o que houver de novo na conversa e nas notas. Ela não será enviada agora: a equipe vai ler e confirmar antes. " +
		"Se o assunto já foi resolvido na conversa, se a equipe já falou com o devedor sobre isso ou se não há mais o que dizer, use nao_responder. " +
		"Se ainda falta algo da equipe (por exemplo, o valor ainda não foi informado), escreva a melhor mensagem possível sem inventar nada (por exemplo, avisando que ainda está em andamento e até quando retorna) e use acionar_equipe. " +
		"Se a equipe pediu para adiar, use agendar_retorno com a nova data e depois nao_responder.")
	return aimodels.ChatMessage{Role: aimodels.RoleUser, Content: "[" + formatPacedTime(now, loc) + " · AVISO DO SISTEMA — não é mensagem do devedor]\n" + b.String()}
}

// prepareReturn writes the message of a due schedule, or rewrites a corrected confirmation, and
// asks the team in the thread before sending it. msgs is the conversation's history, oldest first.
func (m *Manager) prepareReturn(ctx context.Context, conv cmodels.Conversation, a models.Assistant, msgs []cmodels.Message, src models.ThreadMessage) {
	meta := parseThreadMeta(src.Meta)
	sched, schedMeta := src, meta
	if src.Kind == threadKindConfirm && meta.ScheduleUUID != "" {
		if s, err := m.GetThreadMessage(meta.ScheduleUUID); err == nil {
			sched, schedMeta = s, parseThreadMeta(s.Meta)
		}
	}
	sysUser, _ := m.user.GetSystemUser()
	loc := m.ai.WorkspaceLocation()
	cal := m.loadCalendar(a.Pacing.BusinessHoursID)
	now := time.Now()
	history := m.buildPacedHistory(msgs, conv.ContactID, sysUser.ID, loc)
	if block := customerContextBlock(conv, contactFieldLines(conv.Contact), loc); block != "" {
		history = append([]aimodels.ChatMessage{{Role: aimodels.RoleUser, Content: block}}, history...)
	}
	history = append(history, returnTurn(src, meta, schedMeta, now, loc))

	outcome := &runOutcome{}
	tools := []ai.Tool{
		&silenceTool{outcome: outcome},
		&notifyTeamTool{m: m, conv: conv, assistant: a, outcome: outcome},
		&scheduleReturnTool{m: m, a: a, cal: cal, now: now, outcome: outcome},
	}
	// Writing is not sending: nothing is recorded on the agreement until the team confirms.
	for _, t := range m.orvyaTools(a, conv.ID, conv.Contact.PhoneNumber.String, outcome, m.pacedOrvyaHooks(conv, a)) {
		if t.Name() != "registrar_no_acordo" {
			tools = append(tools, t)
		}
	}
	tools = append(tools, m.pacedKnowledgeTools(a)...)
	tctx := pacedToolContext(conv, msgs, outcome)
	runCtx, cancel := context.WithTimeout(ctx, emailRunTimeout)
	defer cancel()
	m.lo.Info("ai paced: preparing return", "conversation_uuid", conv.UUID, "thread_uuid", src.UUID, "kind", src.Kind)
	answer, err := m.ai.RunAgentWithTools(runCtx, m.pacedSystemPrompt(a, now, cal), history, m.maxSteps, tctx, a.ToolIDs, false, false, tools)
	if ctx.Err() != nil {
		// The app is stopping: the sweeper prepares it after the restart.
		return
	}
	if fresh, ferr := m.GetThreadMessage(src.UUID); ferr == nil && fresh.Status != src.Status {
		m.lo.Info("ai paced: return cancelled while it was written", "conversation_uuid", conv.UUID, "thread_uuid", src.UUID, "status", fresh.Status)
		return
	}
	if err != nil {
		m.lo.Error("error preparing ai return", "conversation_uuid", conv.UUID, "thread_uuid", src.UUID, "error", err)
		m.prepareFailed(conv, a, src, meta)
		return
	}
	// A new schedule (the team asked to postpone) replaces this one.
	if len(outcome.schedules) > 0 {
		for _, p := range outcome.schedules {
			m.scheduleReturn(conv, a, p)
		}
	}
	closeSchedule := func(result, text string) {
		if sched.Kind == threadKindSchedule {
			m.updateThread(sched.UUID, "", threadDone, map[string]any{"result": result, "result_text": text})
		}
	}
	if outcome.silent {
		if draft, _, blocked := extractPacedMessage(answer); blocked == "" {
			outcome.silent = false
			answer = "<mensagem>" + draft + "</mensagem>"
		} else {
			reason := strings.TrimSpace(outcome.silenceReason)
			if src.Kind == threadKindConfirm {
				m.updateThread(src.UUID, threadRevising, threadRevised, map[string]any{"result": "not_needed", "result_text": "não precisa mais enviar: " + reason})
			}
			if len(outcome.schedules) > 0 {
				closeSchedule("postponed", "adiado")
			} else {
				closeSchedule("not_needed", "não foi preciso enviar: "+reason)
			}
			m.lo.Info("ai paced: return not needed", "conversation_uuid", conv.UUID, "reason", reason)
			return
		}
	}
	msg, _, blocked := extractPacedMessage(answer)
	if blocked != "" {
		m.lo.Warn("ai paced: return blocked", "conversation_uuid", conv.UUID, "reason", blocked)
		m.prepareFailed(conv, a, src, meta)
		return
	}
	parts := []string{msg}
	if a.Pacing.QuickReplies() {
		parts = splitPacedMessage(msg)
	}
	subject := meta.Subject
	if subject == "" {
		subject = schedMeta.Subject
	}
	confirm := threadMeta{
		Contact:    threadContactOf(conv, ""),
		Subject:    subject,
		Parts:      parts,
		WindowNote: m.windowNote(conv, a),
	}
	// What was said while the message was written is not in it.
	if last := lastPublic(msgs); last != nil {
		confirm.PreparedLastID = last.ID
	}
	if sched.Kind == threadKindSchedule {
		confirm.ScheduleUUID = sched.UUID
		confirm.Reason = "Retorno agendado"
	} else {
		confirm.Reason = meta.Reason
	}
	replyTo := sched.ID
	if src.Kind == threadKindConfirm {
		replyTo = src.ID
	}
	if _, ok := m.postThread(a, threadPost{Kind: threadKindConfirm, Status: threadPending, ConversationID: conv.ID, ReplyToID: replyTo, Content: strings.Join(parts, "\n"), Meta: confirm}); !ok {
		m.prepareFailed(conv, a, src, meta)
		return
	}
	if src.Kind == threadKindConfirm {
		m.updateThread(src.UUID, threadRevising, threadRevised, map[string]any{"result": "revised"})
	}
	if sched.Kind == threadKindSchedule && len(outcome.schedules) == 0 {
		m.updateThread(sched.UUID, "", threadAsked, nil)
	}
	if len(outcome.schedules) > 0 {
		closeSchedule("postponed", "adiado")
	}
}

// prepareFailed retries a return later, and tells the team after a few failures.
func (m *Manager) prepareFailed(conv cmodels.Conversation, a models.Assistant, src models.ThreadMessage, meta threadMeta) {
	attempts := meta.Attempts + 1
	if attempts < scheduleMaxAttempts {
		if src.Kind == threadKindSchedule {
			// Back to the queue, a little later.
			m.reschedule(src.UUID, threadPreparing, threadScheduled, time.Now().Add(scheduleRetry), map[string]any{"attempts": attempts})
		} else {
			// A correction stays waiting; the next sweep tries again.
			m.updateThread(src.UUID, threadRevising, "", map[string]any{"attempts": attempts})
		}
		return
	}
	m.updateThread(src.UUID, "", threadFailed, map[string]any{"attempts": attempts, "result": "failed", "result_text": "a IA não conseguiu escrever a mensagem"})
	m.teamNote(conv, a, noteUrgencyExecute, "Chegou a hora de um retorno ao devedor, mas a IA não conseguiu escrever a mensagem depois de "+strconv.Itoa(attempts)+" tentativas. Assunto: "+meta.Subject+". Responda manualmente.", nil)
}

// windowNote says how WhatsApp would take a message now: empty inside the 24-hour window.
func (m *Manager) windowNote(conv cmodels.Conversation, a models.Assistant) string {
	if conv.InboxChannel != channelWhatsApp || a.Pacing.WindowGuardDisabled {
		return ""
	}
	if last, ok := m.lastInboundAt(conv.UUID); ok && time.Since(last) < whatsAppWindow-whatsAppWindowMargin {
		return ""
	}
	if m.convo.WhatsAppLinkedReady(conv.InboxID) {
		return "linked"
	}
	return "closed"
}

// sweepSchedulesSafe runs sweepSchedules, recovering from panics so the pacing sweeper survives.
func (m *Manager) sweepSchedulesSafe() {
	defer func() {
		if r := recover(); r != nil {
			m.lo.Error("recovered from panic in ai schedule sweep", "panic", r)
		}
	}()
	m.sweepSchedules()
}
