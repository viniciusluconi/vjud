package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

// An upgraded database ends up with the tables a new one starts with, and Juno's messages stay as they were.
func TestV2_10_0_RC19(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc19")
	wantMemories, wantMessages := describeTable(t, db, "ai_memories"), describeTable(t, db, "juno_messages")
	db.MustExec(`DROP TABLE ai_memories; ALTER TABLE juno_messages DROP COLUMN mentions`)
	db.MustExec(`INSERT INTO users (id, type, email, first_name) VALUES (900, 'agent', 'ana@example.com', 'Ana')`)
	db.MustExec(`INSERT INTO juno_messages (user_id, role, content) VALUES (900, 'user', 'Oi')`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC19(db, nil, nil))
	require.NoError(t, V2_10_0_RC19(db, nil, nil))
	require.Equal(t, wantMemories, describeTable(t, db, "ai_memories"))
	require.Equal(t, wantMessages, describeTable(t, db, "juno_messages"))
	var kept string
	require.NoError(t, db.Get(&kept, `SELECT content || '|' || mentions::text FROM juno_messages`))
	require.Equal(t, "Oi|[]", kept)
}
