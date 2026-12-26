package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC16 indexes the messages as the search reads them now: without case or accents.
func V2_10_0_RC16(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		CREATE INDEX IF NOT EXISTS index_trgm_conversation_messages_on_plain_text ON conversation_messages
			USING GIN (translate(lower(text_content), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') gin_trgm_ops);
		DROP INDEX IF EXISTS index_trgm_conversation_messages_on_text_content;
	`)
	return err
}
