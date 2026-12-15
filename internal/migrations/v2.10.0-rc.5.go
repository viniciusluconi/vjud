package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC5 adds the transcription provider (speech to text for voice messages), seeded with
// Groq's Whisper and no API key, so it stays off until an admin saves a key.
func V2_10_0_RC5(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		ALTER TABLE ai_providers DROP CONSTRAINT IF EXISTS constraint_ai_providers_on_type;
		ALTER TABLE ai_providers ADD CONSTRAINT constraint_ai_providers_on_type CHECK (type IN ('completion', 'embedding', 'transcription'));

		INSERT INTO ai_providers ("name", provider, type, config, is_default)
		VALUES ('transcription', 'openai', 'transcription',
			'{"api_key": "", "base_url": "https://api.groq.com/openai/v1", "model": "whisper-large-v3-turbo", "language": "pt"}'::jsonb, false)
		ON CONFLICT DO NOTHING;
	`)
	return err
}
