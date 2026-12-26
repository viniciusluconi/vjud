package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC17(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc17")
	db.MustExec(`INSERT INTO users (id, type, first_name, last_name) VALUES (901, 'contact', 'Ana', ''), (902, 'agent', 'Bruno', '');
		INSERT INTO inboxes (id, channel, config, name) VALUES (901, 'whatsapp', '{}', 'Escritório')`)
	for _, tc := range []struct{ id, messages, want string }{
		// The minutes of the messages: customer, phone and assistant. All wait since minute 10.
		{"901", "c10 p15", "-"},
		{"902", "c10 p15 c17 c19", "17"},
		{"903", "p5 c10", "10"},
		{"904", "c10 a15", "10"},
	} {
		db.MustExec(`INSERT INTO conversations (id, reference_number, contact_id, inbox_id, status_id, waiting_since)
			VALUES ($1::bigint, $1::text, 901, 901, (SELECT id FROM conversation_statuses WHERE name = 'Open'), '2026-12-20 10:10Z')`, tc.id)
		db.MustExec(`INSERT INTO conversation_messages (conversation_id, type, status, content, sender_id, sender_type, meta, created_at)
			SELECT $1::bigint, CASE LEFT(m, 1) WHEN 'c' THEN 'incoming' ELSE 'outgoing' END::message_type, 'sent', m,
				CASE LEFT(m, 1) WHEN 'c' THEN 901 ELSE 902 END, CASE LEFT(m, 1) WHEN 'c' THEN 'contact' ELSE 'agent' END::message_sender_type,
				CASE LEFT(m, 1) WHEN 'p' THEN '{"wa_business_app": true}' ELSE '{}' END::jsonb, '2026-12-20 10:00Z'::timestamptz + SUBSTR(m, 2)::int * interval '1 minute'
			FROM regexp_split_to_table($2, ' ') m`, tc.id, tc.messages)
		// Twice, because an interrupted upgrade runs again.
		require.NoError(t, V2_10_0_RC17(db, nil, nil))
		require.NoError(t, V2_10_0_RC17(db, nil, nil))
		var got string
		require.NoError(t, db.Get(&got, `SELECT COALESCE(EXTRACT(minute FROM waiting_since)::int::text, '-') FROM conversations WHERE id = $1`, tc.id))
		require.Equal(t, tc.want, got, tc.messages)
	}
}
