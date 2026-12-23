package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC13 lets an assistant answer without the shared knowledge base.
func V2_10_0_RC13(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`ALTER TABLE ai_assistants ADD COLUMN IF NOT EXISTS knowledge_disabled BOOLEAN NOT NULL DEFAULT false`)
	return err
}
