package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
)

// An upgraded database ends up with the table a new one starts with.
func TestV2_10_0_RC15(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc15")
	want := describeTable(t, db, "juno_messages")
	require.NotEmpty(t, want)
	db.MustExec(`DROP TABLE juno_messages`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC15(db, nil, nil))
	require.NoError(t, V2_10_0_RC15(db, nil, nil))
	// The conversations a message mentions came later.
	require.NoError(t, V2_10_0_RC19(db, nil, nil))
	require.Equal(t, want, describeTable(t, db, "juno_messages"))
}

// describeTable lists the columns, constraints and indexes of a table.
func describeTable(t *testing.T, db *sqlx.DB, table string) []string {
	t.Helper()
	out := []string{}
	require.NoError(t, db.Select(&out, `
		SELECT FORMAT('%s %s %s %s', column_name, data_type, is_nullable, column_default) FROM information_schema.columns WHERE table_name = $1
		UNION ALL SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = $1::regclass
		UNION ALL SELECT indexdef FROM pg_indexes WHERE tablename = $1
		ORDER BY 1`, table))
	return out
}
