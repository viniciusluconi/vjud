package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC14(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc14")
	db.MustExec(`INSERT INTO users (type, first_name, last_name, enabled, avatar_url) VALUES
		('ai_assistant', 'One', '', true, NULL), ('ai_assistant', 'Two', '', true, ''), ('ai_assistant', 'Own', '', true, '/uploads/own'), ('agent', 'Real', '', true, NULL)`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC14(db, nil, nil))
	require.NoError(t, V2_10_0_RC14(db, nil, nil))
	var got []struct {
		ID     int    `db:"id"`
		Name   string `db:"first_name"`
		Avatar string `db:"avatar_url"`
	}
	require.NoError(t, db.Select(&got, `SELECT id, first_name, COALESCE(avatar_url, '') AS avatar_url FROM users WHERE first_name IN ('One', 'Two', 'Own', 'Real') ORDER BY id`))
	require.Len(t, got, 4)
	require.Equal(t, models.AssistantAvatar(got[0].ID), got[0].Avatar)
	require.Equal(t, models.AssistantAvatar(got[1].ID), got[1].Avatar)
	require.NotEqual(t, got[0].Avatar, got[1].Avatar)
	require.Equal(t, "/uploads/own", got[2].Avatar, "a photo of its own stays")
	require.Empty(t, got[3].Avatar, "people are left alone")
}
