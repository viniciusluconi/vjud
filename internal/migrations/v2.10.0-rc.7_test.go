package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
)

func TestV2_10_0_RC7PinsAndDeletePermission(t *testing.T) {
	db := testutil.NewDB(t, "migration_v2_10_0_rc7")
	// Back to the state before the migration: no pins table and no delete permission.
	db.MustExec(`DROP TABLE conversation_pins`)
	db.MustExec(`UPDATE roles SET permissions = array_remove(permissions, 'conversations:delete')`)
	db.MustExec(`INSERT INTO roles (name, description, permissions) VALUES ('Agent copy', 'Agent copy', '{conversations:read}')`)

	// A second run changes nothing.
	for range 2 {
		if err := V2_10_0_RC7(db, nil, nil); err != nil {
			t.Fatal(err)
		}
	}

	var columns []string
	if err := db.Select(&columns, `SELECT column_name FROM information_schema.columns WHERE table_name = 'conversation_pins' ORDER BY ordinal_position`); err != nil {
		t.Fatal(err)
	}
	if len(columns) != 3 || columns[0] != "user_id" || columns[1] != "conversation_id" || columns[2] != "created_at" {
		t.Fatalf("conversation_pins columns = %v", columns)
	}

	var admin, others int
	if err := db.Get(&admin, `SELECT COUNT(*) FROM roles, unnest(permissions) p WHERE name = 'Admin' AND p = 'conversations:delete'`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&others, `SELECT COUNT(*) FROM roles WHERE name <> 'Admin' AND 'conversations:delete' = ANY(permissions)`); err != nil {
		t.Fatal(err)
	}
	if admin != 1 || others != 0 {
		t.Fatalf("conversations:delete held by Admin %d times and by %d other roles", admin, others)
	}

	var logType bool
	if err := db.Get(&logType, `SELECT 'conversation_deleted' = ANY(enum_range(NULL::activity_log_type)::text[])`); err != nil || !logType {
		t.Fatalf("activity log type missing: %v", err)
	}
}
