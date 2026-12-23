package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC14 gives assistants without a photo the picture of a fictitious user, as models.AssistantAvatar does for new ones.
func V2_10_0_RC14(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		UPDATE users
		SET avatar_url = CASE WHEN id % 2 = 1 THEN '/static/public/avatars/priscila.jpg' ELSE '/static/public/avatars/leandro.jpg' END
		WHERE type = 'ai_assistant' AND deleted_at IS NULL AND COALESCE(avatar_url, '') = '';
	`)
	return err
}
