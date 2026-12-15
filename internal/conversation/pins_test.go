package conversation

import (
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestPinnedConversationsComeFirst(t *testing.T) {
	db := testutil.NewDB(t, "conversation_pins")
	lo := logf.New(logf.Opts{})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), settingsStore: stubSettingsStore{}}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, agent, other, inbox int
	for i, id := range []*int{&contact, &agent, &other} {
		if err := db.Get(id, `INSERT INTO users (type, first_name, last_name, email) VALUES ($1, $2, '', $3) RETURNING id`,
			[]string{"contact", "agent", "agent"}[i], fmt.Sprint(i), fmt.Sprintf("pin%d@example.com", i)); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'email') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	// Conversation "1" is the oldest, "5" the newest.
	uuids := map[string]string{}
	start := time.Date(2026, time.December, 1, 9, 0, 0, 0, time.UTC)
	for n := 1; n <= 5; n++ {
		var uuid string
		if err := db.Get(&uuid, `INSERT INTO conversations (contact_id, inbox_id, status_id, subject, last_message_at)
			VALUES ($1, $2, (SELECT id FROM conversation_statuses WHERE name = 'Open'), $3, $4) RETURNING uuid`,
			contact, inbox, fmt.Sprint(n), start.Add(time.Duration(n)*time.Hour)); err != nil {
			t.Fatal(err)
		}
		uuids[fmt.Sprint(n)] = uuid
	}

	list := func(viewer int, order string) (subjects []string, pinned []string) {
		t.Helper()
		rows, err := m.GetConversations(viewer, viewer, nil /** teamIDs **/, []string{models.AllConversations}, order, "", "", 1 /** page **/, 3 /** pageSize **/)
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range rows {
			subjects = append(subjects, row.Subject.String)
			if row.Pinned {
				pinned = append(pinned, row.Subject.String)
			}
		}
		return subjects, pinned
	}

	if got, _ := list(agent, "desc"); !slices.Equal(got, []string{"5", "4", "3"}) {
		t.Fatalf("unpinned order = %v", got)
	}
	for _, n := range []string{"1", "2"} {
		if err := m.PinConversation(agent, uuids[n]); err != nil {
			t.Fatal(err)
		}
	}
	// Pinned conversations lead the first page in either direction, each group in the list's order.
	if got, pinned := list(agent, "desc"); !slices.Equal(got, []string{"2", "1", "5"}) || !slices.Equal(pinned, []string{"2", "1"}) {
		t.Fatalf("pinned first (desc) = %v, pinned %v", got, pinned)
	}
	if got, _ := list(agent, "asc"); !slices.Equal(got, []string{"1", "2", "3"}) {
		t.Fatalf("pinned first (asc) = %v", got)
	}
	// Pins belong to the agent who made them.
	if got, pinned := list(other, "desc"); !slices.Equal(got, []string{"5", "4", "3"}) || len(pinned) != 0 {
		t.Fatalf("another agent's list = %v, pinned %v", got, pinned)
	}

	// Pinning again changes nothing; the fourth pin is refused, as WhatsApp allows three.
	if err := m.PinConversation(agent, uuids["1"]); err != nil {
		t.Fatalf("pinning a pinned conversation: %v", err)
	}
	if err := m.PinConversation(agent, uuids["3"]); err != nil {
		t.Fatal(err)
	}
	if err := m.PinConversation(agent, uuids["4"]); !errors.Is(err, ErrPinLimit) {
		t.Fatalf("fourth pin error = %v, want ErrPinLimit", err)
	}
	if got, err := m.PinnedConversationUUIDs(agent); err != nil || !slices.Equal(got, []string{uuids["1"], uuids["2"], uuids["3"]}) {
		t.Fatalf("pinned uuids = %v, %v", got, err)
	}

	if err := m.UnpinConversation(agent, uuids["2"]); err != nil {
		t.Fatal(err)
	}
	if err := m.PinConversation(agent, uuids["4"]); err != nil {
		t.Fatalf("pin after unpin: %v", err)
	}

	// Deleting a conversation removes its pins, which frees the place.
	if err := m.DeleteConversation(uuids["4"]); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := db.Get(&left, `SELECT COUNT(*) FROM conversation_pins WHERE user_id = $1`, agent); err != nil || left != 2 {
		t.Fatalf("pins after delete = %d, %v", left, err)
	}
	if got, _ := list(agent, "desc"); !slices.Equal(got, []string{"3", "1", "5"}) {
		t.Fatalf("after delete = %v", got)
	}
}
