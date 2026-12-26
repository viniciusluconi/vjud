// Package juno keeps the conversation each agent has with Juno, the panel's assistant.
package juno

import (
	"database/sql"
	"embed"
	"errors"
	"strings"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/juno/models"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/knadh/go-i18n"
	"github.com/lib/pq"
	"github.com/zerodha/logf"
)

const (
	defaultPageSize  = 40
	maxPageSize      = 100
	maxSearchResults = 100

	// MaxTextChars is the longest message an agent can send.
	MaxTextChars = 32000
)

//go:embed queries.sql
var efs embed.FS

type Manager struct {
	q    queries
	lo   *logf.Logger
	i18n *i18n.I18n
}

type Opts struct {
	DB   *sqlx.DB
	Lo   *logf.Logger
	I18n *i18n.I18n
}

type queries struct {
	GetMessages     *sqlx.Stmt `query:"get-messages"`
	GetMessagesFrom *sqlx.Stmt `query:"get-messages-from"`
	GetMessage      *sqlx.Stmt `query:"get-message"`
	SearchMessages  *sqlx.Stmt `query:"search-messages"`
	GetNextQueued   *sqlx.Stmt `query:"get-next-queued"`
	InsertMessage   *sqlx.Stmt `query:"insert-message"`
	UpdateAnswer    *sqlx.Stmt `query:"update-answer"`
	MarkMessage     *sqlx.Stmt `query:"mark-message"`
	DeleteMessages  *sqlx.Stmt `query:"delete-messages"`
	StopAnswers     *sqlx.Stmt `query:"stop-answers"`
	GetFiles        *sqlx.Stmt `query:"get-files"`
}

func New(opts Opts) (*Manager, error) {
	var q queries
	if err := dbutil.ScanSQLFile("queries.sql", &q, opts.DB, efs); err != nil {
		return nil, err
	}
	return &Manager{q: q, lo: opts.Lo, i18n: opts.I18n}, nil
}

// Page selects messages of a conversation.
type Page struct {
	BeforeID int
	Limit    int
	Starred  bool
}

// GetMessages returns a page of an agent's conversation, oldest first, and whether there are older messages.
func (m *Manager) GetMessages(userID int, page Page) ([]models.Message, bool, error) {
	limit := page.Limit
	if limit < 1 {
		limit = defaultPageSize
	}
	limit = min(limit, maxPageSize)
	msgs := []models.Message{}
	if err := m.q.GetMessages.Select(&msgs, userID, max(page.BeforeID, 0), limit+1, page.Starred); err != nil {
		return nil, false, m.fail("fetching juno messages", err)
	}
	more := len(msgs) > limit
	if more {
		msgs = msgs[:limit]
	}
	return oldestFirst(msgs), more, nil
}

// GetMessagesFrom returns the conversation from a message on, oldest first.
func (m *Manager) GetMessagesFrom(userID, id int) ([]models.Message, error) {
	msgs := []models.Message{}
	if err := m.q.GetMessagesFrom.Select(&msgs, userID, id); err != nil {
		return nil, m.fail("fetching juno messages", err)
	}
	return oldestFirst(msgs), nil
}

func (m *Manager) GetMessage(userID int, id string) (models.Message, error) {
	var msg models.Message
	if _, err := uuid.Parse(id); err != nil {
		return msg, m.notFound()
	}
	if err := m.q.GetMessage.Get(&msg, userID, id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return msg, m.notFound()
		}
		return msg, m.fail("fetching juno message", err)
	}
	return withQuote(msg), nil
}

// Search returns the agent's messages that contain a text, whatever its accents, newest first.
func (m *Manager) Search(userID int, term string) ([]models.Message, error) {
	msgs := []models.Message{}
	term = strings.TrimSpace(term)
	if term == "" {
		return msgs, nil
	}
	if err := m.q.SearchMessages.Select(&msgs, userID, dbutil.ContainsPattern(term), maxSearchResults); err != nil {
		return nil, m.fail("searching juno messages", err)
	}
	return msgs, nil
}

// NextQueued returns the oldest answer waiting for its turn. ok is false when there is none.
func (m *Manager) NextQueued(userID int) (msg models.Message, ok bool, err error) {
	if err := m.q.GetNextQueued.Get(&msg, userID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return msg, false, nil
		}
		return msg, false, m.fail("fetching queued juno answer", err)
	}
	return msg, true, nil
}

// Insert adds a message to the end of the agent's conversation.
func (m *Manager) Insert(userID int, role, status, content, replyTo string, mentions ...models.Mention) (models.Message, error) {
	if replyTo != "" {
		if _, err := uuid.Parse(replyTo); err != nil {
			return models.Message{}, m.notFound()
		}
	}
	var id string
	if err := m.q.InsertMessage.Get(&id, userID, role, status, content, replyTo, models.Mentions(mentions)); err != nil {
		return models.Message{}, m.fail("inserting juno message", err)
	}
	return m.GetMessage(userID, id)
}

// UpdateAnswer stores how far an answer got, and when in msg.UpdatedAt. It fails when the answer was stopped or deleted meanwhile.
func (m *Manager) UpdateAnswer(msg *models.Message) error {
	err := m.q.UpdateAnswer.Get(&msg.UpdatedAt, msg.ID, msg.Status, msg.Content, msg.Error, msg.Steps, msg.Approval)
	if errors.Is(err, sql.ErrNoRows) {
		return m.notFound()
	}
	if err != nil {
		return m.fail("updating juno answer", err)
	}
	return nil
}

// Marks are the agent's marks on a message; nil leaves one as it is.
type Marks struct {
	Reaction *string
	Feedback *string
	Starred  *bool
}

func (m *Manager) Mark(userID int, id string, marks Marks) error {
	if _, err := uuid.Parse(id); err != nil {
		return m.notFound()
	}
	res, err := m.q.MarkMessage.Exec(userID, id, marks.Reaction, marks.Feedback, marks.Starred)
	if err != nil {
		return m.fail("marking juno message", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return m.notFound()
	}
	return nil
}

// Delete removes messages and returns the IDs removed, whose files the caller deletes.
func (m *Manager) Delete(userID int, ids []string) ([]int, error) {
	for _, id := range ids {
		if _, err := uuid.Parse(id); err != nil {
			return nil, m.notFound()
		}
	}
	return m.delete(userID, ids, false, false)
}

// Clear empties the agent's conversation, answers still being worked on included, and keeps its starred messages when asked.
func (m *Manager) Clear(userID int, keepStarred bool) ([]int, error) {
	return m.delete(userID, nil, true, keepStarred)
}

func (m *Manager) delete(userID int, ids []string, all, keepStarred bool) ([]int, error) {
	removed := []int{}
	if err := m.q.DeleteMessages.Select(&removed, userID, pq.Array(ids), all, keepStarred); err != nil {
		return nil, m.fail("deleting juno messages", err)
	}
	return removed, nil
}

// Stop ends the answers an agent still waits for, in the given statuses, and returns their UUIDs. userID 0
// covers every agent.
func (m *Manager) Stop(userID int, statuses ...string) ([]string, error) {
	stopped := []string{}
	if err := m.q.StopAnswers.Select(&stopped, userID, pq.Array(statuses)); err != nil {
		return nil, m.fail("stopping juno answers", err)
	}
	return stopped, nil
}

// GetFiles returns the files the agent sent to Juno, of the given messages or, with none, of the whole conversation.
func (m *Manager) GetFiles(userID int, messageIDs ...int) ([]models.SentFile, error) {
	files := []models.SentFile{}
	var ids any
	if len(messageIDs) > 0 {
		ids = pq.Array(messageIDs)
	}
	if err := m.q.GetFiles.Select(&files, userID, ids); err != nil {
		return nil, m.fail("fetching juno files", err)
	}
	return files, nil
}

func (m *Manager) fail(what string, err error) error {
	m.lo.Error("error "+what, "error", err)
	return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
}

func (m *Manager) notFound() error {
	return envelope.NewError(envelope.NotFoundError, m.i18n.T("globals.messages.notFound"), nil)
}

func oldestFirst(msgs []models.Message) []models.Message {
	out := make([]models.Message, len(msgs))
	for i, msg := range msgs {
		out[len(msgs)-1-i] = withQuote(msg)
	}
	return out
}

func withQuote(msg models.Message) models.Message {
	if msg.QuoteUUID.Valid {
		msg.ReplyTo = &models.Quote{UUID: msg.QuoteUUID.String, Role: msg.QuoteRole.String, Text: msg.QuoteText.String}
	}
	return msg
}
