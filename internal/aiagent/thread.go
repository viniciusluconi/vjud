package aiagent

// The conversation between an assistant and the team ("conversa com a IA"). What the assistant
// needs from the team, or wants the team to know, is a message here instead of a note inside the
// customer's conversation: requests (a decision, something only the team does, a question about
// how to answer), the confirmation it asks before sending a message it scheduled, the returns it
// scheduled, and what it learnt. The team acts with the buttons under each message, or answers by
// replying to it (quoting it); answers and accepted suggestions become lessons the assistant
// applies to later conversations (lessons.go).

import (
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/volatiletech/null/v9"
)

const (
	threadAuthorAI    = "ai"
	threadAuthorAgent = "agent"

	threadKindNote     = "note"
	threadKindRequest  = "request"
	threadKindConfirm  = "confirm"
	threadKindSchedule = "schedule"
	threadKindLesson   = "lesson"
	threadKindMessage  = "message"

	// Request statuses: pending until the team accepts or rejects the suggestion, marks it as
	// handled, or answers it with a reply.
	threadPending  = "pending"
	threadAccepted = "accepted"
	threadRejected = "rejected"
	threadHandled  = "handled"
	threadAnswered = "answered"
	threadExpired  = "expired"

	// Schedule statuses: scheduled until its time, preparing while the assistant writes the
	// message, asked once a confirmation is waiting, done when it was sent, skipped or not needed.
	threadScheduled = "scheduled"
	threadPreparing = "preparing"
	threadAsked     = "asked"
	threadDone      = "done"
	threadCancelled = "cancelled"

	// Confirmation statuses (pending too): revising after a correction or when the conversation
	// moved on, revised once rewritten, sending, sent, skipped or failed.
	threadRevising = "revising"
	threadRevised  = "revised"
	threadSending  = "sending"
	threadSent     = "sent"
	threadSkipped  = "skipped"
	threadFailed   = "failed"

	// Lesson statuses.
	threadActive    = "active"
	threadForgotten = "forgotten"

	// WebSocket message types.
	wsThreadMessage = "ai_thread_message"
	wsThreadUpdate  = "ai_thread_message_update"

	// ThreadPermission is what an agent needs to see the threads: they cover every conversation
	// the assistants handle.
	ThreadPermission = "conversations:read_all"

	threadPageSize    = 40
	threadMaxText     = 4000
	threadQuoteChars  = 300
	threadPreviewChar = 160
)

var (
	// ErrThreadNotFound means there is no such message in the assistant's thread.
	ErrThreadNotFound = errors.New("thread message not found")
	// ErrThreadNotPending means the message has nothing waiting for this action (already decided,
	// sent, cancelled, or the action does not apply to it).
	ErrThreadNotPending = errors.New("thread message not pending")
	// ErrThreadStale means the customer's conversation changed since the message was written; the
	// assistant writes it again.
	ErrThreadStale = errors.New("conversation changed since the message was written")
	// ErrThreadCannotSend means WhatsApp would not take the message now (window closed and no
	// linked device).
	ErrThreadCannotSend = errors.New("whatsapp would not take the message")
	// ErrThreadEmpty means the team's message has no text.
	ErrThreadEmpty = errors.New("empty message")
)

// threadContact identifies the customer a thread message is about.
type threadContact struct {
	Name  string `json:"name,omitempty"`
	Phone string `json:"phone,omitempty"`
}

// threadQuote is the thread message a team reply quotes, as it looked when quoted.
type threadQuote struct {
	UUID   string `json:"uuid"`
	From   string `json:"from"`
	Author string `json:"author"`
	// UserID is the agent who wrote the quoted message; zero for the assistant.
	UserID int    `json:"user_id,omitempty"`
	Text   string `json:"text"`
}

// threadGuidance is something the team said about a scheduled return or a confirmation, used when
// the assistant writes the message.
type threadGuidance struct {
	By   string `json:"by"`
	Text string `json:"text"`
	At   string `json:"at"`
}

// threadMeta is the structured part of a thread message, stored as JSONB. Updates patch it with
// jsonb concatenation, so fields not listed here survive.
type threadMeta struct {
	Preview string `json:"preview,omitempty"`
	// Note and request: the team note's kind and content.
	NoteKind   string           `json:"note_kind,omitempty"`
	Contact    *threadContact   `json:"contact,omitempty"`
	Lines      []noteLine       `json:"lines,omitempty"`
	Quote      string           `json:"quote,omitempty"`
	Text       string           `json:"text,omitempty"`
	Todo       []string         `json:"todo,omitempty"`
	Suggestion []suggestionItem `json:"suggestion,omitempty"`

	// Schedule and confirmation.
	Subject        string           `json:"subject,omitempty"`
	Draft          string           `json:"draft,omitempty"`
	Parts          []string         `json:"parts,omitempty"`
	Reason         string           `json:"reason,omitempty"`
	ScheduleUUID   string           `json:"schedule_uuid,omitempty"`
	PreparedLastID int              `json:"prepared_last_id,omitempty"`
	Guidance       []threadGuidance `json:"guidance,omitempty"`
	Attempts       int              `json:"attempts,omitempty"`
	WindowNote     string           `json:"window_note,omitempty"`

	// Lesson.
	LessonID int `json:"lesson_id,omitempty"`

	// Team message.
	ReplyTo  *threadQuote    `json:"reply_to,omitempty"`
	Mentions []ThreadMention `json:"mentions,omitempty"`

	// HTML is the answer to a question the team asked (thread_ask.go), with its links and tables.
	HTML string `json:"html,omitempty"`

	// Decision and outcome.
	DecidedBy   string `json:"decided_by,omitempty"`
	DecidedByID int    `json:"decided_by_id,omitempty"`
	DecidedAt   string `json:"decided_at,omitempty"`
	Answer      string `json:"answer,omitempty"`
	AppliedAt   string `json:"applied_at,omitempty"`
	Result      string `json:"result,omitempty"`
	ResultText  string `json:"result_text,omitempty"`
	// Order marks a request the team made itself (thread_order.go): Answer is what it told the assistant to do.
	Order bool `json:"order,omitempty"`
}

func parseThreadMeta(raw json.RawMessage) threadMeta {
	var meta threadMeta
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &meta)
	}
	return meta
}

// threadPost is a new thread message.
type threadPost struct {
	Kind           string
	Status         string
	ConversationID int
	ReplyToID      int
	DueAt          time.Time
	Content        string
	Meta           threadMeta
	// AuthorID is the agent who wrote it; zero for the assistant.
	AuthorID int
}

const (
	sqlUpdateThreadMessage = `
UPDATE ai_thread_messages
SET status = CASE WHEN $2 = '' THEN status ELSE $2 END, meta = meta || $3::jsonb, updated_at = now()
WHERE uuid = $1::uuid AND ($4 = '' OR status = $4)
RETURNING uuid`

	sqlRescheduleThreadMessage = `
UPDATE ai_thread_messages
SET status = $2, due_at = $3, meta = meta || $4::jsonb, updated_at = now()
WHERE uuid = $1::uuid AND ($5 = '' OR status = $5)
RETURNING uuid`

	sqlThreadQuote = `
SELECT t.uuid, t.author, t.author_id, TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author_name, t.content, t.meta
FROM ai_thread_messages t
LEFT JOIN users u ON u.id = t.author_id
WHERE t.id = $1 AND t.assistant_id = $2`

	sqlAppendThreadGuidance = `
UPDATE ai_thread_messages
SET meta = jsonb_set(meta, '{guidance}', COALESCE(meta->'guidance', '[]'::jsonb) || $2::jsonb), updated_at = now()
WHERE uuid = $1::uuid
RETURNING uuid`

	sqlPendingThreadDecision = `
SELECT uuid FROM ai_thread_messages
WHERE conversation_id = $1 AND kind = 'request' AND status IN ('accepted', 'answered')
  AND NOT (meta ? 'applied_at')
ORDER BY id DESC
LIMIT 1`

	sqlThreadToPrepare = `
SELECT uuid FROM ai_thread_messages
WHERE conversation_id = $1 AND ((kind = 'schedule' AND status = 'preparing') OR (kind = 'confirm' AND status = 'revising'))
ORDER BY id
LIMIT 1`

	sqlInterruptedSends = `
SELECT uuid FROM ai_thread_messages WHERE kind = 'confirm' AND status = 'sending'`

	sqlThreadsToPrepare = `
SELECT uuid FROM ai_thread_messages
WHERE (kind = 'schedule' AND status = 'preparing') OR (kind = 'confirm' AND status = 'revising')
ORDER BY id
LIMIT 50`
)

// GetThreadMessage returns one message of a thread by its UUID.
func (m *Manager) GetThreadMessage(uuid string) (models.ThreadMessage, error) {
	var msg models.ThreadMessage
	if err := m.q.GetThreadMessage.Get(&msg, uuid); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return msg, ErrThreadNotFound
		}
		m.lo.Error("error fetching ai thread message", "uuid", uuid, "error", err)
		return msg, err
	}
	return msg, nil
}

// GetThreads returns the threads of the enabled WhatsApp-mode assistants, with the user's unread
// count, the requests waiting for the team and the newest message of each.
func (m *Manager) GetThreads(userID int) ([]models.Thread, error) {
	threads := []models.Thread{}
	if err := m.q.GetThreads.Select(&threads, userID); err != nil {
		m.lo.Error("error fetching ai threads", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	for i := range threads {
		var last []models.ThreadMessage
		if err := m.q.GetThreadMessages.Select(&last, threads[i].AssistantID, 0, 1); err != nil {
			m.lo.Error("error fetching last ai thread message", "assistant_id", threads[i].AssistantID, "error", err)
			continue
		}
		if len(last) > 0 {
			threads[i].Last = &last[0]
		}
	}
	return threads, nil
}

// GetThreadMessages returns a page of an assistant's thread, oldest first. beforeID pages back
// from the oldest message already loaded; zero loads the newest page.
func (m *Manager) GetThreadMessages(assistantID, beforeID, limit int) ([]models.ThreadMessage, error) {
	if limit <= 0 || limit > 100 {
		limit = threadPageSize
	}
	if _, err := m.getAssistantRow(assistantID); err != nil {
		return nil, err
	}
	msgs := []models.ThreadMessage{}
	if err := m.q.GetThreadMessages.Select(&msgs, assistantID, beforeID, limit); err != nil {
		m.lo.Error("error fetching ai thread messages", "assistant_id", assistantID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	slices.Reverse(msgs)
	return msgs, nil
}

// GetOpenThreadMessages returns what waits in an assistant's thread: requests and confirmations the
// team has not decided yet, and the returns still scheduled, soonest first.
func (m *Manager) GetOpenThreadMessages(assistantID int) ([]models.ThreadMessage, error) {
	if _, err := m.getAssistantRow(assistantID); err != nil {
		return nil, err
	}
	msgs := []models.ThreadMessage{}
	if err := m.q.GetOpenThreadMessages.Select(&msgs, assistantID); err != nil {
		m.lo.Error("error fetching open ai thread messages", "assistant_id", assistantID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return msgs, nil
}

// MarkThreadRead records that the user has seen the thread up to lastID.
func (m *Manager) MarkThreadRead(assistantID, userID, lastID int) error {
	if _, err := m.q.UpsertThreadRead.Exec(assistantID, userID, lastID); err != nil {
		m.lo.Error("error marking ai thread read", "assistant_id", assistantID, "user_id", userID, "error", err)
		return dbutil.WriteError(m.i18n, err)
	}
	return nil
}

// postThread writes a message in the assistant's thread and pushes it to the team.
func (m *Manager) postThread(a models.Assistant, p threadPost) (models.ThreadMessage, bool) {
	author := threadAuthorAI
	var authorID null.Int
	if p.AuthorID > 0 {
		author = threadAuthorAgent
		authorID = null.IntFrom(p.AuthorID)
	}
	if p.Meta.Preview == "" {
		p.Meta.Preview = threadPreview(p.Kind, p.Meta, p.Content, p.DueAt, m.ai.WorkspaceLocation())
	}
	// A message answering another shows it quoted, as WhatsApp does with replies.
	if p.ReplyToID > 0 && p.Meta.ReplyTo == nil {
		p.Meta.ReplyTo = m.threadQuoteOf(a, p.ReplyToID)
	}
	meta, _ := json.Marshal(p.Meta)
	var convID, replyID null.Int
	if p.ConversationID > 0 {
		convID = null.IntFrom(p.ConversationID)
	}
	if p.ReplyToID > 0 {
		replyID = null.IntFrom(p.ReplyToID)
	}
	var due null.Time
	if !p.DueAt.IsZero() {
		due = null.TimeFrom(p.DueAt)
	}
	var uuid string
	if err := m.q.InsertThreadMessage.Get(&uuid, a.ID, author, authorID, convID, replyID, p.Kind, p.Status, due, p.Content, meta); err != nil {
		m.lo.Error("error posting ai thread message", "assistant_id", a.ID, "kind", p.Kind, "conversation_id", p.ConversationID, "error", err)
		return models.ThreadMessage{}, false
	}
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return models.ThreadMessage{}, false
	}
	m.lo.Info("ai thread message posted", "assistant_id", a.ID, "kind", p.Kind, "status", p.Status, "conversation_id", p.ConversationID, "uuid", uuid)
	m.broadcastThread(wsThreadMessage, msg)
	return msg, true
}

// threadQuoteOf is how a reply shows the thread message it answers; nil when it is gone.
func (m *Manager) threadQuoteOf(a models.Assistant, id int) *threadQuote {
	var t struct {
		UUID       string          `db:"uuid"`
		Author     string          `db:"author"`
		AuthorID   null.Int        `db:"author_id"`
		AuthorName string          `db:"author_name"`
		Content    string          `db:"content"`
		Meta       json.RawMessage `db:"meta"`
	}
	if err := m.db.Get(&t, sqlThreadQuote, id, a.ID); err != nil {
		return nil
	}
	author := a.Name
	if t.Author == threadAuthorAgent {
		author = t.AuthorName
	}
	text := quoteTextOf(models.ThreadMessage{Content: t.Content}, parseThreadMeta(t.Meta))
	return &threadQuote{UUID: t.UUID, From: t.Author, Author: author, UserID: t.AuthorID.Int, Text: clip(text, threadQuoteChars)}
}

// updateThread sets a message's status (empty keeps it) and patches its meta. With from set, the
// update happens only if the message is still in that status, so two people deciding at once
// cannot both win. It reports whether the message was updated.
func (m *Manager) updateThread(uuid, from, to string, patch map[string]any) (models.ThreadMessage, bool) {
	if patch == nil {
		patch = map[string]any{}
	}
	raw, _ := json.Marshal(patch)
	var got string
	if err := m.db.Get(&got, sqlUpdateThreadMessage, uuid, to, raw, from); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error updating ai thread message", "uuid", uuid, "error", err)
		}
		return models.ThreadMessage{}, false
	}
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return models.ThreadMessage{}, false
	}
	m.broadcastThread(wsThreadUpdate, msg)
	return msg, true
}

// reschedule moves a schedule (back) to status at due, patching its meta.
func (m *Manager) reschedule(uuid, from, status string, due time.Time, patch map[string]any) bool {
	if patch == nil {
		patch = map[string]any{}
	}
	raw, _ := json.Marshal(patch)
	var got string
	if err := m.db.Get(&got, sqlRescheduleThreadMessage, uuid, status, due, raw, from); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error rescheduling ai thread message", "uuid", uuid, "error", err)
		}
		return false
	}
	if msg, err := m.GetThreadMessage(uuid); err == nil {
		m.broadcastThread(wsThreadUpdate, msg)
	}
	return true
}

// addGuidance appends what the team said to a schedule or confirmation.
func (m *Manager) addGuidance(uuid string, g threadGuidance) {
	raw, _ := json.Marshal([]threadGuidance{g})
	var got string
	if err := m.db.Get(&got, sqlAppendThreadGuidance, uuid, raw); err != nil {
		m.lo.Error("error saving guidance on ai thread message", "uuid", uuid, "error", err)
		return
	}
	if msg, err := m.GetThreadMessage(uuid); err == nil {
		m.broadcastThread(wsThreadUpdate, msg)
	}
}

// broadcastThread pushes a new or changed thread message to the agents who can see the threads.
func (m *Manager) broadcastThread(typ string, msg models.ThreadMessage) {
	if m.convo == nil {
		return
	}
	m.convo.BroadcastToPermittedAgents(ThreadPermission, typ, msg)
}

// threadContactOf names the customer of a conversation for the thread: the name the assistant
// confirmed (from its note) or the contact's, and the WhatsApp number.
func threadContactOf(conv cmodels.Conversation, confirmedName string) *threadContact {
	name := strings.TrimSpace(confirmedName)
	if name == "" {
		name = strings.TrimSpace(strings.Join(strings.Fields(conv.Contact.FirstName+" "+conv.Contact.LastName), " "))
	}
	phone := ""
	if p := strings.TrimSpace(conv.Contact.PhoneNumber.String); p != "" {
		phone = formatPhoneBR(p)
	}
	if name == "" && phone == "" {
		return nil
	}
	return &threadContact{Name: name, Phone: phone}
}

// threadKindOfNote is how a team note shows in the thread: what asks the team to do or decide
// something is a request, waiting for the team; records are plain notes.
func threadKindOfNote(kind string) string {
	switch kind {
	case noteUrgencyExecute, noteUrgencyDecide, noteUrgencyUrgent:
		return threadKindRequest
	}
	return threadKindNote
}

// noteToThread posts a team note about a conversation in the assistant's thread.
func (m *Manager) noteToThread(conv cmodels.Conversation, a models.Assistant, n teamNoteContent) (models.ThreadMessage, bool) {
	kind := threadKindOfNote(n.Kind)
	status := ""
	if kind == threadKindRequest {
		status = threadPending
	}
	meta := threadMeta{
		NoteKind:   n.Kind,
		Contact:    threadContactOf(conv, n.ContactName),
		Lines:      n.Lines,
		Quote:      strings.TrimSpace(n.Quote),
		Text:       strings.TrimSpace(n.Text),
		Todo:       n.Todo,
		Suggestion: n.Suggestion,
	}
	return m.postThread(a, threadPost{Kind: kind, Status: status, ConversationID: conv.ID, Content: n.text(), Meta: meta})
}

// threadPreview is the one-line summary the conversation list shows for a thread message.
func threadPreview(kind string, meta threadMeta, content string, due time.Time, loc *time.Location) string {
	who := ""
	if meta.Contact != nil {
		who = meta.Contact.Name
		if who == "" {
			who = meta.Contact.Phone
		}
	}
	with := func(label, text string) string {
		parts := []string{}
		if who != "" {
			parts = append(parts, who)
		}
		if t := strings.TrimSpace(text); t != "" {
			parts = append(parts, t)
		}
		if len(parts) == 0 {
			return label
		}
		return label + ": " + strings.Join(parts, " — ")
	}
	var out string
	switch kind {
	case threadKindNote, threadKindRequest:
		if meta.NoteKind == "" {
			// The assistant's own notes (reports, acknowledgements) show as written.
			out = content
			if meta.Text != "" {
				out = meta.Text
			}
			break
		}
		detail := meta.Text
		for _, l := range meta.Lines {
			if l.Label == "Pedido" || l.Label == "Registrado no Orvya" {
				detail = l.Text
				break
			}
		}
		if detail == "" && len(meta.Todo) > 0 {
			detail = meta.Todo[0]
		}
		out = with(capitalize(noteKindLabel(meta.NoteKind)), detail)
	case threadKindConfirm:
		out = with("Posso enviar?", strings.Join(meta.Parts, " "))
	case threadKindSchedule:
		when := ""
		if !due.IsZero() && loc != nil {
			when = formatPacedTime(due, loc)
		}
		out = with("Retorno agendado", strings.TrimSpace(when+" "+meta.Subject))
	case threadKindLesson:
		out = "Aprendi: " + content
	default:
		out = content
	}
	return clip(strings.Join(strings.Fields(out), " "), threadPreviewChar)
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	r, size := utf8.DecodeRuneInString(s)
	return strings.ToUpper(string(r)) + s[size:]
}

// clip cuts s to n characters, ending in an ellipsis when cut.
func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	rs := []rune(s)
	return strings.TrimSpace(string(rs[:n-1])) + "…"
}

// threadHistoryText is how a thread message about the conversation appears in the assistant's
// history: its note, followed by what the team decided or answered.
func threadHistoryText(msg models.ThreadMessage, loc *time.Location) string {
	meta := parseThreadMeta(msg.Meta)
	by := strings.TrimSpace(meta.DecidedBy)
	if by == "" {
		by = "equipe"
	}
	text := strings.TrimSpace(msg.Content)
	switch msg.Kind {
	case threadKindRequest:
		if meta.Order {
			return "Ordem da equipe (" + by + ") para esta conversa: " + strings.TrimSpace(meta.Answer)
		}
		switch msg.Status {
		case threadPending:
			text += "\n[Pedido aguardando a equipe.]"
		case threadAccepted:
			text += "\n[A equipe (" + by + ") aceitou esta sugestão.]"
		case threadRejected:
			text += "\n[A equipe (" + by + ") recusou esta sugestão: não a use; a equipe cuida deste assunto.]"
		case threadHandled:
			text += "\n[A equipe (" + by + ") marcou este pedido como resolvido: a equipe cuidou deste assunto.]"
		case threadAnswered:
			text += "\n[A equipe (" + by + ") respondeu: " + strings.TrimSpace(meta.Answer) + "]"
		case threadExpired:
			text += "\n[Pedido encerrado.]"
		}
	case threadKindSchedule:
		when := ""
		if msg.DueAt.Valid {
			when = formatPacedTime(msg.DueAt.Time, loc)
		}
		text = "Retorno ao devedor agendado por você para " + when + ": " + strings.TrimSpace(meta.Subject)
		if meta.Draft != "" {
			text += "\nMensagem prevista: " + strings.TrimSpace(meta.Draft)
		}
		switch msg.Status {
		case threadScheduled, threadPreparing:
			text += "\n[Agendado; ainda não chegou a hora.]"
		case threadAsked:
			text += "\n[Mensagem de retorno escrita; aguardando a equipe confirmar o envio.]"
		case threadDone:
			if meta.ResultText != "" {
				text += "\n[Concluído: " + meta.ResultText + "]"
			} else {
				text += "\n[Concluído.]"
			}
		case threadCancelled:
			text += "\n[Cancelado.]"
		}
		for _, g := range meta.Guidance {
			text += "\n[Orientação da equipe (" + g.By + ") para este retorno: " + g.Text + "]"
		}
	}
	return text
}

// withThreadContext adds the assistant's thread messages about the conversation to its history,
// as its own notes with what the team decided, so it knows what it asked, what it scheduled and
// what the office answered. msgs is oldest first; so is the result.
func (m *Manager) withThreadContext(convID int, a models.Assistant, msgs []cmodels.Message) []cmodels.Message {
	since := time.Now().Add(-90 * 24 * time.Hour)
	if len(msgs) > 0 && msgs[0].CreatedAt.After(since) {
		since = msgs[0].CreatedAt
	}
	var items []models.ThreadMessage
	if err := m.q.GetConvThreadMessages.Select(&items, convID, since); err != nil {
		m.lo.Error("error fetching ai thread context", "conversation_id", convID, "error", err)
		return msgs
	}
	if len(items) == 0 {
		return msgs
	}
	loc := m.ai.WorkspaceLocation()
	metaRaw, _ := json.Marshal(map[string]any{"ai_assistant_id": a.ID, "ai_thread": true})
	out := slices.Clone(msgs)
	for _, it := range items {
		out = append(out, cmodels.Message{
			UUID:        it.UUID,
			CreatedAt:   it.CreatedAt,
			Type:        cmodels.MessageOutgoing,
			Private:     true,
			SenderType:  cmodels.SenderTypeAgent,
			SenderID:    a.UserID,
			ContentType: cmodels.ContentTypeText,
			TextContent: threadHistoryText(it, loc),
			Meta:        metaRaw,
		})
	}
	slices.SortStableFunc(out, func(x, y cmodels.Message) int { return x.CreatedAt.Compare(y.CreatedAt) })
	return out
}

func nowRFC3339() string { return time.Now().UTC().Format(time.RFC3339) }
