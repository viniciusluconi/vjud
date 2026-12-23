package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC11(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc11")
	columns := func() (out []string) {
		require.NoError(t, db.Select(&out, `SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || COALESCE(column_default, '')
			FROM information_schema.columns WHERE table_name IN ('inbox_personas', 'conversation_personas') ORDER BY 1`))
		return out
	}
	installed := columns()
	require.NotEmpty(t, installed)
	db.MustExec(`DROP TABLE conversation_personas, inbox_personas`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC11(db, nil, nil))
	require.NoError(t, V2_10_0_RC11(db, nil, nil))
	require.Equal(t, installed, columns(), "an upgrade must end like a new installation")
}
