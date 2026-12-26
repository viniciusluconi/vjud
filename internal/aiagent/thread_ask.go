package aiagent

// What the team asks in an assistant's thread with a command ("/resumir @Ana") or about a conversation ("@Ana, ...").
// Whoever answers works outside this package (cmd/juno_thread.go), with the permissions of who asked; here are the
// messages: the question, and an answer that shows what is being done until it is ready. Neither belongs to a
// customer's conversation, so the assistant does not read them when it answers the customer.

import (
	"encoding/json"
	"strings"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
)

// threadWorking is an answer being written.
const threadWorking = "working"

const sqlSetThreadAnswer = `
UPDATE ai_thread_messages
SET status = $2, content = $3, meta = meta || $4::jsonb, updated_at = now()
WHERE uuid = $1::uuid AND kind = 'note' AND status = 'working'
RETURNING uuid`

// ThreadMention is a customer conversation named in a team message, where the text says "@" and Name.
type ThreadMention struct {
	Name   string `json:"name"`
	UUID   string `json:"uuid"`
	Number string `json:"number"`
}

// ThreadTurn is a message of the thread as whoever answers in it reads it.
type ThreadTurn struct {
	models.ThreadMessage
	Mentions []ThreadMention
	// Answered tells an answer written for the team from the assistant's other messages.
	Answered bool
	// Waits reports whether a reply to it already has a meaning: it decides a request, corrects a message or guides a return.
	Waits bool
}

// ThreadTurn returns a message of an assistant's thread.
func (m *Manager) ThreadTurn(assistantID int, uuid string) (ThreadTurn, error) {
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return ThreadTurn{}, err
	}
	if msg.AssistantID != assistantID {
		return ThreadTurn{}, ErrThreadNotFound
	}
	meta := parseThreadMeta(msg.Meta)
	return ThreadTurn{
		ThreadMessage: msg,
		Mentions:      meta.Mentions,
		// Only an answer has a status among the notes, also when it failed.
		Answered: msg.Kind == threadKindNote && msg.Status != "",
		Waits: (msg.Kind == threadKindRequest || msg.Kind == threadKindConfirm) && msg.Status == threadPending ||
			msg.Kind == threadKindSchedule && (msg.Status == threadScheduled || msg.Status == threadPreparing),
	}, nil
}

// ThreadTalk returns the messages that led to one, following the replies back, oldest first and it included.
func (m *Manager) ThreadTalk(assistantID int, uuid string, limit int) ([]ThreadTurn, error) {
	var out []ThreadTurn
	for len(out) < limit && uuid != "" {
		turn, err := m.ThreadTurn(assistantID, uuid)
		if err != nil {
			if len(out) > 0 {
				break
			}
			return nil, err
		}
		out = append([]ThreadTurn{turn}, out...)
		uuid = ""
		if quote := parseThreadMeta(turn.Meta).ReplyTo; quote != nil {
			uuid = quote.UUID
		}
	}
	return out, nil
}

// AskInThread writes a question of the team in the thread, and under it the answer that is on its way.
func (m *Manager) AskInThread(assistantID int, content, replyToUUID string, mentions []ThreadMention, agentID int) (question, answer models.ThreadMessage, err error) {
	if content = strings.TrimSpace(content); content == "" {
		return question, answer, ErrThreadEmpty
	}
	a, err := m.GetAssistant(assistantID)
	if err != nil {
		return question, answer, err
	}
	post := threadPost{Kind: threadKindMessage, AuthorID: agentID, Content: clip(content, threadMaxText), Meta: threadMeta{Mentions: mentions}}
	if replyToUUID != "" {
		target, err := m.ThreadTurn(assistantID, replyToUUID)
		if err != nil {
			return question, answer, ErrThreadNotFound
		}
		post.ReplyToID = target.ID
	}
	failed := envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	question, ok := m.postThread(a, post)
	if !ok {
		return question, answer, failed
	}
	wait := m.i18n.T("aiThread.answer.working")
	if answer, ok = m.postThread(a, threadPost{Kind: threadKindNote, Status: threadWorking, ReplyToID: question.ID, Content: wait, Meta: threadMeta{Text: wait}}); !ok {
		return question, answer, failed
	}
	return question, answer, nil
}

// ShowThreadProgress says what is being done for an answer.
func (m *Manager) ShowThreadProgress(uuid, doing string) {
	_ = m.setThreadAnswer(uuid, threadWorking, doing, "")
}

// FinishThreadAnswer puts the answer in its place: as text and, when it has one, as HTML that is safe to show.
func (m *Manager) FinishThreadAnswer(uuid, text, html string) error {
	return m.setThreadAnswer(uuid, threadDone, text, html)
}

func (m *Manager) setThreadAnswer(uuid, status, text, html string) error {
	meta, _ := json.Marshal(map[string]string{"text": text, "html": html, "preview": clip(strings.Join(strings.Fields(text), " "), threadPreviewChar)})
	var got string
	if err := m.db.Get(&got, sqlSetThreadAnswer, uuid, status, text, meta); err != nil {
		m.lo.Error("error updating ai thread answer", "uuid", uuid, "error", err)
		return err
	}
	msg, err := m.GetThreadMessage(uuid)
	if err != nil {
		return err
	}
	m.broadcastThread(wsThreadUpdate, msg)
	return nil
}

// Lessons returns the rules an assistant follows, oldest first.
func (m *Manager) Lessons(assistantID int) []models.Lesson { return m.activeLessons(assistantID) }

// LessonFits reports whether a rule can be taught: general, and short enough to go into every prompt.
func LessonFits(lesson string) bool {
	return len([]rune(lesson)) <= maxLessonChars && !lessonHasPersonalData(lesson)
}

// TeachLesson gives the assistant a rule the team dictated in its thread. replaces is the rule it takes the place of, or 0.
func (m *Manager) TeachLesson(assistantID int, lesson string, replaces int, questionUUID string, agentID int) error {
	a, err := m.GetAssistant(assistantID)
	if err != nil {
		return err
	}
	question, err := m.GetThreadMessage(questionUUID)
	if err != nil {
		return err
	}
	return m.saveLesson(a, lesson, []int{replaces}, question, agentID)
}

// ForgetLesson has the assistant stop following a rule.
func (m *Manager) ForgetLesson(assistantID, lessonID int) error {
	if _, err := m.q.SetLessonActive.Exec(lessonID, assistantID, false); err != nil {
		m.lo.Error("error updating ai lesson", "lesson_id", lessonID, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	m.closeLessonMessage(assistantID, lessonID, "a pedido da equipe")
	return nil
}
