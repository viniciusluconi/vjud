package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

// An upgraded database ends up with the table a new one starts with, and its tags stay as they were.
func TestV2_10_0_RC18(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc18")
	want := describeTable(t, db, "tags")
	db.MustExec(`ALTER TABLE tags DROP COLUMN color, DROP COLUMN icon`)
	require.NotEqual(t, want, describeTable(t, db, "tags"))
	db.MustExec(`INSERT INTO tags (name) VALUES ('billing')`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC18(db, nil, nil))
	require.NoError(t, V2_10_0_RC18(db, nil, nil))
	require.Equal(t, want, describeTable(t, db, "tags"))
	var look string
	require.NoError(t, db.Get(&look, `SELECT name || '|' || color || '|' || icon FROM tags`))
	require.Equal(t, "billing||", look)
}
