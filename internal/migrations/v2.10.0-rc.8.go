package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC8 adds the conversation between each AI assistant and the team: the assistant's
// requests, send confirmations, scheduled returns and what it learnt live there instead of in
// notes inside the customer's conversation. It also adds the lessons the assistant learns from
// the team's answers, which go into its instructions.
func V2_10_0_RC8(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS ai_thread_messages (
			id BIGSERIAL PRIMARY KEY,
			uuid UUID NOT NULL DEFAULT gen_random_uuid(),
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			assistant_id INTEGER NOT NULL REFERENCES ai_assistants(id) ON DELETE CASCADE,
			author TEXT NOT NULL,
			author_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
			conversation_id BIGINT NULL REFERENCES conversations(id) ON DELETE SET NULL,
			reply_to_id BIGINT NULL REFERENCES ai_thread_messages(id) ON DELETE SET NULL,
			kind TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT '',
			due_at TIMESTAMPTZ NULL,
			content TEXT NOT NULL DEFAULT '',
			meta JSONB NOT NULL DEFAULT '{}'::jsonb,
			CONSTRAINT constraint_ai_thread_messages_on_uuid UNIQUE (uuid),
			CONSTRAINT constraint_ai_thread_messages_on_author CHECK (author IN ('ai', 'agent')),
			CONSTRAINT constraint_ai_thread_messages_on_kind CHECK (kind IN ('note', 'request', 'confirm', 'schedule', 'lesson', 'message'))
		);
		CREATE INDEX IF NOT EXISTS index_ai_thread_messages_on_assistant_id ON ai_thread_messages(assistant_id, id);
		CREATE INDEX IF NOT EXISTS index_ai_thread_messages_on_conversation_id ON ai_thread_messages(conversation_id);
		CREATE INDEX IF NOT EXISTS index_ai_thread_messages_on_due_at ON ai_thread_messages(due_at) WHERE kind = 'schedule' AND status = 'scheduled';

		CREATE TABLE IF NOT EXISTS ai_thread_reads (
			assistant_id INTEGER NOT NULL REFERENCES ai_assistants(id) ON DELETE CASCADE,
			user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			last_read_id BIGINT NOT NULL DEFAULT 0,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			PRIMARY KEY (assistant_id, user_id)
		);

		CREATE TABLE IF NOT EXISTS ai_assistant_lessons (
			id BIGSERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			assistant_id INTEGER NOT NULL REFERENCES ai_assistants(id) ON DELETE CASCADE,
			lesson TEXT NOT NULL,
			source_message_id BIGINT NULL REFERENCES ai_thread_messages(id) ON DELETE SET NULL,
			created_by_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
			active BOOLEAN NOT NULL DEFAULT true
		);
		CREATE INDEX IF NOT EXISTS index_ai_assistant_lessons_on_assistant_id ON ai_assistant_lessons(assistant_id, id);
	`)
	return err
}
