package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC19 adds what the team tells the AI to remember, and the conversations mentioned in a message to Juno.
func V2_10_0_RC19(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		ALTER TABLE juno_messages ADD COLUMN IF NOT EXISTS mentions JSONB NOT NULL DEFAULT '[]'::jsonb;
		CREATE TABLE IF NOT EXISTS ai_memories (
			id SERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
			scope TEXT NOT NULL,
			title TEXT NOT NULL,
			content TEXT NOT NULL,
			knowledge_base_id INTEGER NULL REFERENCES ai_knowledge_base(id) ON DELETE SET NULL,
			CONSTRAINT constraint_ai_memories_on_scope CHECK (scope IN ('everyone', 'team', 'me'))
		);
		CREATE INDEX IF NOT EXISTS index_ai_memories_on_scope_user_id ON ai_memories(scope, user_id);
	`)
	return err
}
