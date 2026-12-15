package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC7 adds pinned conversations, kept per agent as WhatsApp keeps them per account, and
// the permission to delete a conversation, which only the Admin role gets.
func V2_10_0_RC7(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS conversation_pins (
			user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
			conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE ON UPDATE CASCADE,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			PRIMARY KEY (user_id, conversation_id)
		);
		CREATE INDEX IF NOT EXISTS index_conversation_pins_on_conversation_id ON conversation_pins(conversation_id);
	`); err != nil {
		return err
	}

	if _, err := db.Exec(`
		UPDATE roles
		SET permissions = array_append(permissions, 'conversations:delete')
		WHERE name = 'Admin' AND NOT ('conversations:delete' = ANY(permissions));
	`); err != nil {
		return err
	}

	_, err := db.Exec(`ALTER TYPE activity_log_type ADD VALUE IF NOT EXISTS 'conversation_deleted';`)
	return err
}
