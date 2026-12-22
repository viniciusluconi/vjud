package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC10 adds what the mobile app needs: its own sessions and the phones that receive notifications.
func V2_10_0_RC10(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS app_sessions (
			id BIGSERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ DEFAULT NOW(),
			updated_at TIMESTAMPTZ DEFAULT NOW(),
			user_id BIGINT REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE NOT NULL,
			token_hash TEXT NOT NULL UNIQUE,
			platform TEXT NOT NULL,
			device_name TEXT NOT NULL,
			device_model TEXT NOT NULL DEFAULT '',
			app_version TEXT NOT NULL DEFAULT '',
			last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			expires_at TIMESTAMPTZ NOT NULL
		);
		CREATE INDEX IF NOT EXISTS index_app_sessions_on_user_id ON app_sessions(user_id);
		CREATE INDEX IF NOT EXISTS index_app_sessions_on_expires_at ON app_sessions(expires_at);

		CREATE TABLE IF NOT EXISTS notification_devices (
			id BIGSERIAL PRIMARY KEY,
			created_at TIMESTAMPTZ DEFAULT NOW(),
			updated_at TIMESTAMPTZ DEFAULT NOW(),
			app_session_id BIGINT REFERENCES app_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE NOT NULL UNIQUE,
			token TEXT NOT NULL UNIQUE,
			environment TEXT NOT NULL,
			CONSTRAINT constraint_notification_devices_on_token CHECK (length(token) <= 200),
			CONSTRAINT constraint_notification_devices_on_environment CHECK (environment IN ('production', 'sandbox'))
		);
	`)
	return err
}
