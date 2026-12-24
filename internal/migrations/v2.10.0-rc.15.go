package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC15 creates the conversation each agent has with Juno.
func V2_10_0_RC15(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS juno_messages (
			id BIGSERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			"uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
			user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			"role" TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'done',
			content TEXT NOT NULL DEFAULT '',
			"error" TEXT NOT NULL DEFAULT '',
			reply_to_id BIGINT NULL REFERENCES juno_messages(id) ON DELETE SET NULL,
			steps JSONB NOT NULL DEFAULT '[]'::jsonb,
			approval JSONB NULL,
			reaction TEXT NOT NULL DEFAULT '',
			feedback TEXT NOT NULL DEFAULT '',
			starred BOOLEAN NOT NULL DEFAULT FALSE,
			CONSTRAINT constraint_juno_messages_on_uuid UNIQUE ("uuid"),
			CONSTRAINT constraint_juno_messages_on_role CHECK ("role" IN ('user', 'assistant')),
			CONSTRAINT constraint_juno_messages_on_status CHECK (status IN ('done', 'queued', 'running', 'waiting', 'failed', 'stopped')),
			CONSTRAINT constraint_juno_messages_on_feedback CHECK (feedback IN ('', 'good', 'bad'))
		);
		CREATE INDEX IF NOT EXISTS index_juno_messages_on_user_id ON juno_messages(user_id, id);
	`)
	return err
}
