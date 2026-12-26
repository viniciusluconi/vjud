package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

// An upgraded database ends up with the table a new one starts with.
func TestV2_10_0_RC20(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc20")
	want := describeTable(t, db, "conversation_marks")
	db.MustExec(`DROP TABLE conversation_marks`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC20(db, nil, nil))
	require.NoError(t, V2_10_0_RC20(db, nil, nil))
	require.Equal(t, want, describeTable(t, db, "conversation_marks"))
}
