package conversation

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/zerodha/logf"
)

func TestMarksBelongToTheAgentWhoMadeThem(t *testing.T) {
	db := testutil.NewDB(t, "conversation_marks")
	lo := logf.New(logf.Opts{})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), settingsStore: stubSettingsStore{}}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, agent, other, inbox int
	for i, id := range []*int{&contact, &agent, &other} {
		if err := db.Get(id, `INSERT INTO users (type, first_name, last_name, email) VALUES ($1, $2, '', $3) RETURNING id`,
			[]string{"contact", "agent", "agent"}[i], fmt.Sprint(i), fmt.Sprintf("mark%d@example.com", i)); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'email') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	// Conversation "1" is the oldest, "3" the newest. The contact wrote in each.
	uuids, ids := map[string]string{}, map[string]int{}
	for n := 1; n <= 3; n++ {
		var row models.ConversationRef
		at := time.Now().Add(time.Duration(n-10) * time.Hour)
		if err := db.Get(&row, `INSERT INTO conversations (contact_id, inbox_id, status_id, subject, last_message_at)
			VALUES ($1, $2, (SELECT id FROM conversation_statuses WHERE name = 'Open'), $3, $4) RETURNING id, uuid`,
			contact, inbox, fmt.Sprint(n), at); err != nil {
			t.Fatal(err)
		}
		uuids[fmt.Sprint(n)], ids[fmt.Sprint(n)] = row.UUID, row.ID
		db.MustExec(`INSERT INTO conversation_messages (conversation_id, sender_id, sender_type, type, status, created_at)
			VALUES ($1, $2, 'contact', 'incoming', 'received', $3)`, row.ID, contact, at)
	}

	expect := func(viewer int, scope ListScope, want ...string) {
		t.Helper()
		rows, err := m.GetReadableConversationsList(viewer, nil /** teamIDs **/, []string{models.AllConversations}, scope, "desc", "", "", 1 /** page **/, 10 /** pageSize **/)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, row := range rows {
			got = append(got, row.Subject.String)
			if row.Contact.ID != contact || !row.Contact.Enabled {
				t.Fatalf("contact = %+v", row.Contact)
			}
		}
		if !slices.Equal(got, want) {
			t.Fatalf("%+v of %d = %v, want %v", scope, viewer, got, want)
		}
	}
	yes, no := true, false
	mark := func(n string, change MarksChange) models.ConversationMarks {
		t.Helper()
		marks, err := m.SetConversationMarks(agent, uuids[n], change)
		if err != nil || marks.ConversationUUID != uuids[n] {
			t.Fatalf("marks = %+v, %v", marks, err)
		}
		return marks
	}

	expect(agent, ListScope{}, "3", "2", "1")
	expect(agent, ListScope{Archived: true})

	// An archived conversation is only in its own list, is not counted as unread and is no longer pinned.
	if err := m.PinConversation(agent, uuids["2"]); err != nil {
		t.Fatal(err)
	}
	mark("2", MarksChange{Archived: &yes})
	mark("1", MarksChange{Favorite: &yes})
	expect(agent, ListScope{}, "3", "1")
	expect(agent, ListScope{Archived: true}, "2")
	expect(agent, ListScope{Favorites: true}, "1")
	expect(agent, ListScope{Unread: true}, "3", "1")
	if count, err := m.countUnread(t.Context(), agent, nil /** teamIDs **/, []string{models.AllConversations}); err != nil || count != 2 {
		t.Fatalf("unread = %d, %v", count, err)
	}
	if pins, err := m.PinnedConversationUUIDs(agent); err != nil || len(pins) != 0 {
		t.Fatalf("pins = %v, %v", pins, err)
	}
	expect(other, ListScope{}, "3", "2", "1")
	expect(other, ListScope{Favorites: true})

	// One mark changes without the others.
	eight, off, unknown := MuteEightHrs, MuteOff, "2h"
	if got := mark("2", MarksChange{Mute: &eight}); !got.Archived || time.Until(got.MutedUntil.Time) < 7*time.Hour {
		t.Fatalf("muted = %+v", got)
	}
	if got := mark("2", MarksChange{Archived: &no}); got.Archived || !got.MutedUntil.Valid {
		t.Fatalf("unarchived = %+v", got)
	}
	if _, err := m.SetConversationMarks(agent, uuids["2"], MarksChange{Mute: &unknown}); err == nil {
		t.Fatal("a duration that does not exist was accepted")
	}
	if _, err := m.SetConversationMarks(agent, "00000000-0000-0000-0000-000000000000", MarksChange{Favorite: &yes}); err == nil {
		t.Fatal("a conversation that does not exist was marked")
	}

	// Only who muted it is left out of the notifications, and only until the mute ends.
	told := func() []umodels.User { return m.withoutMuted(ids["2"], []umodels.User{{ID: agent}, {ID: other}}) }
	if got := told(); len(got) != 1 || got[0].ID != other {
		t.Fatalf("told = %v", got)
	}
	db.MustExec(`UPDATE conversation_marks SET muted_until = NOW() - INTERVAL '1 minute' WHERE conversation_id = $1`, ids["2"])
	if got := told(); len(got) != 2 {
		t.Fatalf("told after the mute = %v", got)
	}
	if marks, err := m.GetConversationMarks(agent); err != nil || len(marks) != 1 || !marks[0].Favorite {
		t.Fatalf("marks = %+v, %v", marks, err)
	}
	always := MuteAlways
	if got := mark("2", MarksChange{Mute: &always}); got.MutedUntil.Time.Year() < 9998 {
		t.Fatalf("always = %+v", got)
	}
	if got := mark("2", MarksChange{Mute: &off}); got.MutedUntil.Valid {
		t.Fatalf("off = %+v", got)
	}
}
