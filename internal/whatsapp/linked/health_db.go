package linked

import (
	"context"

	"github.com/jmoiron/sqlx"
)

const healthSchema = `
CREATE TABLE IF NOT EXISTS whatsapp_number_restrictions (
	id BIGSERIAL PRIMARY KEY,
	inbox_id INT NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	severity TEXT NOT NULL,
	detail TEXT NOT NULL DEFAULT '',
	started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	ends_at TIMESTAMPTZ NOT NULL,
	lifted_at TIMESTAMPTZ,
	resolved_at TIMESTAMPTZ,
	resolved_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS index_whatsapp_number_restrictions_on_inbox_id ON whatsapp_number_restrictions(inbox_id, started_at);
ALTER TABLE whatsapp_linked_sends ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS index_whatsapp_linked_sends_on_inbox_id ON whatsapp_linked_sends(inbox_id, created_at);
`

type healthDB struct {
	ctx context.Context
	db  *sqlx.DB
}

func (s healthDB) unresolved() ([]Restriction, error) {
	var rs []Restriction
	err := s.db.SelectContext(s.ctx, &rs, `SELECT id, inbox_id, kind, severity, detail, started_at, ends_at, lifted_at, resolved_at, resolved_by
		FROM whatsapp_number_restrictions WHERE resolved_at IS NULL ORDER BY started_at`)
	return rs, err
}

func (s healthDB) insert(r *Restriction) error {
	return s.db.GetContext(s.ctx, &r.ID, `INSERT INTO whatsapp_number_restrictions (inbox_id, kind, severity, detail, started_at, ends_at)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, r.InboxID, r.Kind, r.Severity, r.Detail, r.StartedAt, r.EndsAt)
}

func (s healthDB) save(r Restriction) error {
	_, err := s.db.ExecContext(s.ctx, `UPDATE whatsapp_number_restrictions
		SET detail = $2, ends_at = $3, lifted_at = $4, resolved_at = $5, resolved_by = $6 WHERE id = $1`,
		r.ID, r.Detail, r.EndsAt, r.LiftedAt, r.ResolvedAt, r.ResolvedBy)
	return err
}

func (s healthDB) recent(inboxID, limit int) ([]Restriction, error) {
	rs := []Restriction{}
	err := s.db.SelectContext(s.ctx, &rs, `SELECT id, inbox_id, kind, severity, detail, started_at, ends_at, lifted_at, resolved_at, resolved_by
		FROM whatsapp_number_restrictions WHERE inbox_id = $1 ORDER BY started_at DESC LIMIT $2`, inboxID, limit)
	return rs, err
}

// recipientCounts reports whether the device messaged the phone in the last day,
// and how many distinct recipients it messaged in the last hour and day.
func recipientCounts(ctx context.Context, db *sqlx.DB, inboxID int, phone string) (sentBefore bool, lastHour, lastDay int, err error) {
	var row struct {
		SentBefore bool `db:"sent_before"`
		LastHour   int  `db:"last_hour"`
		LastDay    int  `db:"last_day"`
	}
	err = db.GetContext(ctx, &row, `SELECT
			COALESCE(bool_or(to_phone = $2), FALSE) AS sent_before,
			COUNT(DISTINCT to_phone) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour') AS last_hour,
			COUNT(DISTINCT to_phone) AS last_day
		FROM whatsapp_linked_sends WHERE inbox_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`, inboxID, phone)
	return row.SentBefore, row.LastHour, row.LastDay, err
}

// deliveryCounts counts the device's sends old enough to have a delivery receipt, and those without one.
func deliveryCounts(ctx context.Context, db *sqlx.DB, inboxID int) (total, undelivered int, err error) {
	var row struct {
		Total       int `db:"total"`
		Undelivered int `db:"undelivered"`
	}
	err = db.GetContext(ctx, &row, `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE delivered_at IS NULL) AS undelivered
		FROM whatsapp_linked_sends
		WHERE inbox_id = $1 AND created_at BETWEEN NOW() - $2::INTERVAL AND NOW() - $3::INTERVAL`,
		inboxID, pgInterval(undeliveredMaxAge), pgInterval(undeliveredMinAge))
	return row.Total, row.Undelivered, err
}
