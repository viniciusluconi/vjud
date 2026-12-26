package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC17 ends the wait of the customers the office answered on the phone, which used to count as unanswered.
// Those who wrote again wait from their first message after the answer.
func V2_10_0_RC17(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		UPDATE conversations c
		SET waiting_since = (
			SELECT MIN(m.created_at) FROM conversation_messages m
			WHERE m.conversation_id = c.id AND m.type = 'incoming' AND m.created_at > answered.at
		)
		FROM (
			SELECT conversation_id, MAX(created_at) AS at FROM conversation_messages
			WHERE type = 'outgoing' AND NOT private AND meta->>'wa_business_app' = 'true'
			GROUP BY conversation_id
		) answered
		WHERE answered.conversation_id = c.id AND c.waiting_since < answered.at;
	`)
	return err
}
