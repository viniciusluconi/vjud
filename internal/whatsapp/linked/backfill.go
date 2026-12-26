package linked

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// The files the history sync only names are fetched from the phone little by little. What was asked is kept in the
// database, so a restart neither asks again nor forgets the day's limits.

const backfillSchema = `
CREATE TABLE IF NOT EXISTS whatsapp_media_backfills (
	inbox_id INT PRIMARY KEY REFERENCES inboxes(id) ON DELETE CASCADE,
	-- Set to fetch the files of a single conversation.
	conversation_id BIGINT,
	enabled BOOLEAN NOT NULL DEFAULT TRUE,
	paused_until TIMESTAMPTZ,
	pause_reason TEXT NOT NULL DEFAULT '',
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS whatsapp_media_backfill_requests (
	id BIGSERIAL PRIMARY KEY,
	inbox_id INT NOT NULL,
	conversation_id BIGINT NOT NULL,
	by_lid BOOLEAN NOT NULL,
	answered BOOLEAN NOT NULL DEFAULT FALSE,
	-- Messages of the conversation the phone handed over.
	found INT NOT NULL DEFAULT 0,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS index_whatsapp_media_backfill_requests_on_conversation_id ON whatsapp_media_backfill_requests(conversation_id, id);
CREATE TABLE IF NOT EXISTS whatsapp_media_backfill_files (
	message_id BIGINT PRIMARY KEY,
	inbox_id INT NOT NULL,
	outcome TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`

// What became of a file.
const (
	FileAttached = "attached"
	FileTooLarge = "too_large"
	FileGone     = "gone"   // the phone no longer has it
	FileAbsent   = "absent" // the phone did not hand over its message, or the message has no file
	FileFailed   = "failed"
)

// A conversation the phone says nothing about is asked for again after backfillRetryAfter, backfillMaxFruitless times in all.
const (
	backfillMaxFruitless = 3
	backfillRetryAfter   = "1 hour"
)

// Backfill is an inbox whose missing files are to be fetched.
type Backfill struct {
	InboxID        int           `db:"inbox_id"`
	ConversationID sql.NullInt64 `db:"conversation_id"`
}

// BackfillPage is one request to the phone: the messages right before the anchor.
type BackfillPage struct {
	ConversationID int64     `db:"conversation_id"`
	TargetID       int64     `db:"target_id"`
	Phone          string    `db:"phone"`
	AnchorSourceID string    `db:"anchor_source_id"`
	AnchorFromMe   bool      `db:"anchor_from_me"`
	AnchorAt       time.Time `db:"anchor_at"`
	ByLID          bool      `db:"by_lid"`
}

// BackfillMessage is a stored message of the conversation a page is from.
type BackfillMessage struct {
	ID       int64     `db:"id"`
	SourceID string    `db:"source_id"`
	At       time.Time `db:"created_at"`
	// Waiting means its file is missing and was not asked for yet.
	Waiting bool `db:"waiting"`
}

// BackfillUsage is what was asked of the phone since a moment.
type BackfillUsage struct {
	Requests int `db:"requests"`
	Files    int `db:"files"`
	// Silent counts the latest requests in a row the phone did not answer.
	Silent int `db:"silent"`
}

// Backfills lists the inboxes to work on.
func (m *Manager) Backfills(ctx context.Context) ([]Backfill, error) {
	var out []Backfill
	err := m.db.SelectContext(ctx, &out, `SELECT b.inbox_id, b.conversation_id FROM whatsapp_media_backfills b JOIN inboxes i ON i.id = b.inbox_id
		WHERE b.enabled AND i.enabled AND i.deleted_at IS NULL AND (b.paused_until IS NULL OR b.paused_until <= NOW()) ORDER BY b.inbox_id`)
	return out, err
}

const backfillWaiting = `m.meta->'wa_media_missing'->>'type' = 'file' AND m.meta->>'deleted_at' IS NULL AND m.source_id LIKE 'wamid.%'
	AND NOT EXISTS (SELECT 1 FROM whatsapp_media_backfill_files f WHERE f.message_id = m.id)`

// NextBackfillPage picks the latest message without its file. The phone hands over what comes before a message it is
// told, so the last message of a conversation waits for another one. ok is false when there is nothing to ask for now.
func (m *Manager) NextBackfillPage(ctx context.Context, b Backfill) (page BackfillPage, ok bool, err error) {
	err = m.db.GetContext(ctx, &page, `
		SELECT m.conversation_id, m.id AS target_id, i.identifier AS phone, a.source_id AS anchor_source_id,
			a.type = 'outgoing' AS anchor_from_me, a.created_at AS anchor_at,
			-- The way that last worked; until one does, each in turn.
			COALESCE((SELECT by_lid FROM whatsapp_media_backfill_requests r WHERE r.inbox_id = $1 AND r.found > 0 ORDER BY id DESC LIMIT 1), false)
				!= (fruitless.n % 2 = 1) AS by_lid
		FROM conversation_messages m
		JOIN conversations c ON c.id = m.conversation_id
		JOIN LATERAL (SELECT identifier FROM contact_channel_identities i
			WHERE i.contact_id = c.contact_id AND i.channel = 'whatsapp' AND i.identifier ~ '^[0-9]{8,15}$' ORDER BY id LIMIT 1) i ON true
		JOIN LATERAL (SELECT source_id, type, created_at FROM conversation_messages a
			WHERE a.conversation_id = m.conversation_id AND (a.created_at, a.id) > (m.created_at, m.id) AND a.source_id LIKE 'wamid.%'
				AND a.private = false
			ORDER BY a.created_at, a.id LIMIT 1) a ON true
		JOIN LATERAL (SELECT COUNT(*) AS n, MAX(r.created_at) AS last FROM whatsapp_media_backfill_requests r
			WHERE r.conversation_id = m.conversation_id AND r.found = 0
				AND r.id > COALESCE((SELECT MAX(id) FROM whatsapp_media_backfill_requests g WHERE g.conversation_id = m.conversation_id AND g.found > 0), 0)
			) fruitless ON true
		WHERE c.inbox_id = $1 AND ($2::bigint IS NULL OR c.id = $2) AND `+backfillWaiting+`
			AND fruitless.n < $3 AND (fruitless.last IS NULL OR fruitless.last < NOW() - $4::interval)
		ORDER BY m.created_at DESC, m.id DESC LIMIT 1`, b.InboxID, b.ConversationID, backfillMaxFruitless, backfillRetryAfter)
	if errors.Is(err, sql.ErrNoRows) {
		return page, false, nil
	}
	if err != nil {
		return page, false, fmt.Errorf("choosing the next files to fetch: %w", err)
	}
	return page, true, nil
}

// BackfillMessages lists the stored WhatsApp messages of a conversation, the latest first.
func (m *Manager) BackfillMessages(ctx context.Context, conversationID int64) ([]BackfillMessage, error) {
	var out []BackfillMessage
	err := m.db.SelectContext(ctx, &out, `SELECT m.id, m.source_id, m.created_at, COALESCE(`+backfillWaiting+`, false) AS waiting
		FROM conversation_messages m WHERE m.conversation_id = $1 AND m.source_id LIKE 'wamid.%' ORDER BY m.created_at DESC, m.id DESC`, conversationID)
	return out, err
}

// BackfillUsage counts what was asked of the phone since a moment.
func (m *Manager) BackfillUsage(ctx context.Context, inboxID int, since time.Time) (BackfillUsage, error) {
	var u BackfillUsage
	err := m.db.GetContext(ctx, &u, `SELECT
		(SELECT COUNT(*) FROM whatsapp_media_backfill_requests WHERE inbox_id = $1 AND created_at >= $2) AS requests,
		(SELECT COUNT(*) FROM whatsapp_media_backfill_files WHERE inbox_id = $1 AND created_at >= $2 AND outcome != 'absent') AS files,
		(SELECT COUNT(*) FROM whatsapp_media_backfill_requests WHERE inbox_id = $1 AND created_at >= $2 AND id > COALESCE(
			(SELECT MAX(id) FROM whatsapp_media_backfill_requests WHERE inbox_id = $1 AND answered), 0)) AS silent`, inboxID, since)
	return u, err
}

// RecordBackfillRequest notes a request before it leaves, so a crash cannot repeat it unseen.
func (m *Manager) RecordBackfillRequest(ctx context.Context, inboxID int, p BackfillPage) (int64, error) {
	var id int64
	err := m.db.GetContext(ctx, &id, `INSERT INTO whatsapp_media_backfill_requests (inbox_id, conversation_id, by_lid) VALUES ($1, $2, $3) RETURNING id`,
		inboxID, p.ConversationID, p.ByLID)
	return id, err
}

// AnswerBackfillRequest notes how many messages of the conversation the phone answered with.
func (m *Manager) AnswerBackfillRequest(requestID int64, found int) error {
	_, err := m.db.ExecContext(m.ctx, `UPDATE whatsapp_media_backfill_requests SET answered = true, found = $2 WHERE id = $1`, requestID, found)
	return err
}

// RecordBackfillFile notes what became of a message's file, which is not asked for again.
func (m *Manager) RecordBackfillFile(inboxID int, messageID int64, outcome string) error {
	_, err := m.db.ExecContext(m.ctx, `INSERT INTO whatsapp_media_backfill_files (message_id, inbox_id, outcome) VALUES ($1, $2, $3)
		ON CONFLICT (message_id) DO UPDATE SET outcome = EXCLUDED.outcome`, messageID, inboxID, outcome)
	return err
}

// PauseBackfill leaves the phone alone until a moment.
func (m *Manager) PauseBackfill(inboxID int, until time.Time, reason string) error {
	_, err := m.db.ExecContext(m.ctx, `UPDATE whatsapp_media_backfills SET paused_until = $2, pause_reason = $3 WHERE inbox_id = $1`, inboxID, until, reason)
	return err
}
