package aiagent

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// Only a person at the office pauses the assistant: not its own replies, nor the invitation the customer is answering.
func TestOnlyPeopleAtTheOfficePauseTheAssistant(t *testing.T) {
	db := testutil.NewDB(t, "paced_office")
	var q queries
	require.NoError(t, dbutil.ScanSQLFile("queries.sql", &q, db, efs))
	user := func(kind string) (id int) {
		require.NoError(t, db.Get(&id, `INSERT INTO users (type, first_name, last_name, email) VALUES ($1::user_type, 'X', '', CASE WHEN $2 THEN gen_random_uuid() || '@example.com' END) RETURNING id`, kind, kind == "agent"))
		return id
	}
	system, assistant, person, contact := user("agent"), user("ai_assistant"), user("agent"), user("contact")
	var inbox, record int
	require.NoError(t, db.Get(&record, `INSERT INTO ai_assistants (user_id) VALUES ($1) RETURNING id`, assistant))
	require.NoError(t, db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Chat', 'livechat') RETURNING id`))
	for name, test := range map[string]struct {
		sender int
		meta   string
		pauses bool
		// order is when the team gave the assistant an order in the conversation.
		order string
	}{
		"invitation":                     {assistant, `{"proactive_sender": "Débora", "campaign_id": "c"}`, false, ""},
		"own reply":                      {assistant, `{"ai_assistant_id": 1}`, false, ""},
		"a colleague":                    {person, `{}`, true, ""},
		"a colleague, and then an order": {person, `{}`, false, "30 seconds"},
		"an order, and then a colleague": {person, `{}`, true, "2 minutes"},
	} {
		var conversation int
		require.NoError(t, db.Get(&conversation, `INSERT INTO conversations (contact_id, inbox_id, assigned_user_id, status_id, last_interaction_at)
			VALUES ($1, $2, $3, (SELECT id FROM conversation_statuses WHERE category = 'open' LIMIT 1), now()) RETURNING id`, contact, inbox, assistant))
		db.MustExec(`INSERT INTO conversation_messages (type, status, conversation_id, sender_id, sender_type, content, meta, created_at) VALUES ('outgoing', 'sent', $1, $2, 'agent', 'Oi', $3, now() - interval '1 minute')`, conversation, test.sender, test.meta)
		db.MustExec(`INSERT INTO conversation_messages (type, status, conversation_id, sender_id, sender_type, content) VALUES ('incoming', 'received', $1, $2, 'contact', 'Tem app?')`, conversation, contact)
		if test.order != "" {
			db.MustExec(`INSERT INTO ai_thread_messages (assistant_id, author, conversation_id, kind, status, meta, created_at) VALUES ($1, 'ai', $2, 'request', 'answered', '{"order": true}', now() - $3::interval)`, record, conversation, test.order)
		}
		var rows []pacedCandidate
		require.NoError(t, q.GetPacedCandidates.Select(&rows, pq.Array([]int{assistant}), system))
		require.Len(t, rows, 1, name)
		require.Equal(t, test.pauses, rows[0].LastOfficeAt.Valid, name)
		db.MustExec(`DELETE FROM conversations WHERE id = $1`, conversation)
	}
}
