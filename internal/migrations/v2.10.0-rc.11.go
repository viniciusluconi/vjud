package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC11 adds the fictitious teammates that live chat inboxes can show to their customers.
func V2_10_0_RC11(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS inbox_personas (
			id BIGSERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ DEFAULT NOW(),
			inbox_id INT REFERENCES inboxes(id) ON DELETE CASCADE ON UPDATE CASCADE NOT NULL,
			first_name TEXT NOT NULL,
			last_name TEXT NOT NULL,
			CONSTRAINT constraint_uniq_inbox_personas UNIQUE (inbox_id, first_name)
		);

		CREATE TABLE IF NOT EXISTS conversation_personas (
			conversation_id BIGINT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE ON UPDATE CASCADE,
			persona_id BIGINT REFERENCES inbox_personas(id) ON DELETE CASCADE ON UPDATE CASCADE NOT NULL,
			first_persona_id BIGINT REFERENCES inbox_personas(id) ON DELETE SET NULL ON UPDATE CASCADE,
			assigned_at TIMESTAMPTZ NOT NULL,
			transferred_at TIMESTAMPTZ NULL
		);
	`)
	return err
}
