package migrations

import (
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestV2_10_0_RC12(t *testing.T) {
	db := testutil.NewDB(t, "migration_rc12")
	db.MustExec(`INSERT INTO inboxes (channel, config, "name", "from") VALUES ('livechat', '{}', 'One', ''), ('livechat', '{}', 'Two', '')`)
	db.MustExec(`INSERT INTO inbox_personas (inbox_id, first_name, last_name)
		SELECT i.id, n.name, 'Bastos' FROM (SELECT id FROM inboxes ORDER BY id DESC LIMIT 2) i, unnest(ARRAY['Caio', 'Helena', 'Igor']) WITH ORDINALITY n(name, pos) ORDER BY n.pos, i.id`)

	// Twice, because an interrupted upgrade runs again.
	require.NoError(t, V2_10_0_RC12(db, nil, nil))
	require.NoError(t, V2_10_0_RC12(db, nil, nil))
	var got []string
	require.NoError(t, db.Select(&got, `SELECT first_name || ' ' || last_name FROM inbox_personas ORDER BY inbox_id, id`))
	want := []string{"Caio Suporte/TI", "Helena Vendas", "Igor Suporte/TI"}
	require.Equal(t, append(want, want...), got)
}
