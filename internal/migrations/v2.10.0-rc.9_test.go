package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC9(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc9")
	columns := func() (out []string) {
		require.NoError(t, db.Select(&out, `SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || COALESCE(column_default, '')
			FROM information_schema.columns WHERE table_schema = 'viajud' ORDER BY 1`))
		return out
	}
	installed := columns()
	require.NotEmpty(t, installed)
	db.MustExec(`DROP SCHEMA viajud CASCADE`)
	db.MustExec(`UPDATE roles SET permissions = array_remove(permissions, 'viajud:file')`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC9(db, nil, nil))
	require.NoError(t, V2_10_0_RC9(db, nil, nil))
	require.Equal(t, installed, columns(), "an upgrade must end like a new installation")

	var admin, agent pq.StringArray
	require.NoError(t, db.Get(&admin, `SELECT permissions FROM roles WHERE name = 'Admin'`))
	require.NoError(t, db.Get(&agent, `SELECT permissions FROM roles WHERE name = 'Agent'`))
	require.Contains(t, admin, "viajud:file")
	require.NotContains(t, agent, "viajud:read")
}
