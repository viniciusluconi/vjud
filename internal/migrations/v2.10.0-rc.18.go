package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC18 gives each tag a color and an icon of its own. Empty keeps the app's.
func V2_10_0_RC18(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		ALTER TABLE tags
			ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '',
			ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT '',
			DROP CONSTRAINT IF EXISTS constraint_tags_on_color,
			DROP CONSTRAINT IF EXISTS constraint_tags_on_icon;
		ALTER TABLE tags
			ADD CONSTRAINT constraint_tags_on_color CHECK (color ~ '^(#[0-9a-fA-F]{6})?$'),
			ADD CONSTRAINT constraint_tags_on_icon CHECK (length(icon) <= 40);
	`)
	return err
}
