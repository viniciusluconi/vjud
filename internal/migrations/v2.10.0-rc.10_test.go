package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC10(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc10")
	shape := func() (out []string) {
		require.NoError(t, db.Select(&out, `SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || COALESCE(column_default, '')
			FROM information_schema.columns WHERE table_name IN ('app_sessions', 'notification_devices') ORDER BY 1`))
		var rest []string
		require.NoError(t, db.Select(&rest, `SELECT indexdef FROM pg_indexes WHERE tablename IN ('app_sessions', 'notification_devices')
			UNION ALL SELECT conrelid::regclass || ' ' || pg_get_constraintdef(oid) FROM pg_constraint
				WHERE conrelid IN ('app_sessions'::regclass, 'notification_devices'::regclass) ORDER BY 1`))
		return append(out, rest...)
	}
	installed := shape()
	require.NotEmpty(t, installed)
	db.MustExec(`DROP TABLE notification_devices; DROP TABLE app_sessions`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC10(db, nil, nil))
	require.NoError(t, V2_10_0_RC10(db, nil, nil))
	require.Equal(t, installed, shape(), "an upgrade must end like a new installation")
}
