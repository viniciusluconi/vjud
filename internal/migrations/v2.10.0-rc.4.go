package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC4 adds the human-paced reply mode for AI assistants (WhatsApp-style pacing,
// business hours, office-message pause) and the notify/silence agent events.
func V2_10_0_RC4(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		ALTER TABLE ai_assistants ADD COLUMN IF NOT EXISTS human_paced BOOLEAN NOT NULL DEFAULT false;
		ALTER TABLE ai_assistants ADD COLUMN IF NOT EXISTS pacing JSONB NOT NULL DEFAULT '{}'::jsonb;

		ALTER TABLE ai_agent_events DROP CONSTRAINT IF EXISTS constraint_ai_agent_events_on_type;
		ALTER TABLE ai_agent_events ADD CONSTRAINT constraint_ai_agent_events_on_type CHECK (type IN ('handoff', 'resolve', 'notify', 'silence'));
	`)
	return err
}
