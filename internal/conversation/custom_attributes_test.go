package conversation

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/zerodha/logf"
)

// Two people may each change one attribute at the same time, and Juno only sends the one it changes.
func TestCustomAttributesKeepWhatDidNotChange(t *testing.T) {
	db := testutil.NewDB(t, "conversation_attributes")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), wsHub: ws.NewHub(&lo, nil /** userStore **/)}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, inbox int
	if err := db.Get(&contact, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Ana', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'livechat') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	_, uuid, err := m.CreateConversation(contact, inbox, "", time.Now(), "", false, nil, nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}

	for _, step := range []struct {
		change, want map[string]any
	}{
		{map[string]any{"vara": "2ª Cível", "valor": 1500}, map[string]any{"vara": "2ª Cível", "valor": 1500.0}},
		{map[string]any{"valor": 1800}, map[string]any{"vara": "2ª Cível", "valor": 1800.0}},
		{map[string]any{"vara": nil}, map[string]any{"valor": 1800.0}},
		{map[string]any{}, map[string]any{"valor": 1800.0}},
	} {
		if err := m.UpdateConversationCustomAttributes(uuid, step.change); err != nil {
			t.Fatal(err)
		}
		var raw []byte
		if err := db.Get(&raw, `SELECT custom_attributes FROM conversations WHERE uuid = $1`, uuid); err != nil {
			t.Fatal(err)
		}
		var got map[string]any
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got, step.want) {
			t.Errorf("after %v: got %v, want %v", step.change, got, step.want)
		}
	}
}
