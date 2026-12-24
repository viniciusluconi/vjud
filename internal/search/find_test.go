package search

import (
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/search/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestFindConversations(t *testing.T) {
	db := testutil.NewDB(t, "find_conversations")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t), FilterLocation: func() string { return "UTC" }})
	if err != nil {
		t.Fatal(err)
	}
	id := func(query string, args ...any) int {
		t.Helper()
		var out int
		if err := db.Get(&out, query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
		return out
	}
	ana := id(`INSERT INTO users (type, first_name, last_name) VALUES ('agent', 'Ana', 'Lima') RETURNING id`)
	bruno := id(`INSERT INTO users (type, first_name, last_name) VALUES ('agent', 'Bruno', 'Reis') RETURNING id`)
	team := id(`INSERT INTO teams (name, timezone, conversation_assignment_type) VALUES ('Jurídico', 'UTC', 'Manual') RETURNING id`)
	inbox := id(`INSERT INTO inboxes (name, channel) VALUES ('WhatsApp', 'whatsapp') RETURNING id`)
	jose := id(`INSERT INTO users (type, first_name, last_name, email) VALUES ('contact', 'José', 'Souza', 'jose@example.com') RETURNING id`)
	id(`INSERT INTO contact_channel_identities (contact_id, channel, identifier) VALUES ($1, 'whatsapp', '554599990000') RETURNING id`, jose)
	carla := id(`INSERT INTO users (type, first_name, phone_number) VALUES ('contact', 'Carla', '(45) 98888-1111') RETURNING id`)
	now := time.Now()
	conversation := func(ref string, contact int, status string, assignee, team, waiting any, age time.Duration) int {
		return id(`INSERT INTO conversations (reference_number, contact_id, inbox_id, status_id, assigned_user_id, assigned_team_id, waiting_since, last_message_at, subject)
			VALUES ($1, $2, $3, (SELECT id FROM conversation_statuses WHERE name = $4), $5, $6, $7, $8, 'Ação de cobrança ' || $1) RETURNING id`,
			ref, contact, inbox, status, assignee, team, waiting, now.Add(-age))
	}
	first := conversation("901", jose, "Open", ana, nil, now.Add(-time.Hour), time.Hour)
	conversation("902", carla, "Open", bruno, team, now.Add(-3*time.Hour), 2*time.Hour)
	conversation("903", carla, "Resolved", nil, nil, nil, 3*time.Hour)
	id(`INSERT INTO tags (name) VALUES ('Urgente') RETURNING id`)
	if _, err := db.Exec(`INSERT INTO conversation_tags (conversation_id, tag_id) SELECT $1, id FROM tags WHERE name = 'Urgente'`, first); err != nil {
		t.Fatal(err)
	}

	all := models.ReadScope{UserID: ana, Read: true, ReadAll: true}
	for name, tc := range map[string]struct {
		q     models.ConversationQuery
		scope models.ReadScope
		want  string
	}{
		"everything, newest first":  {models.ConversationQuery{}, all, "901 902 903"},
		"oldest first":              {models.ConversationQuery{Sort: "oldest"}, all, "903 902 901"},
		"longest wait first":        {models.ConversationQuery{Sort: "waiting", Unanswered: true}, all, "902 901"},
		"reference":                 {models.ConversationQuery{Term: "#902"}, all, "902"},
		"name without accent":       {models.ConversationQuery{Term: "jose souza"}, all, "901"},
		"subject":                   {models.ConversationQuery{Term: "acao de cobranca 903"}, all, "903"},
		"e-mail":                    {models.ConversationQuery{Term: "jose@"}, all, "901"},
		"number with ninth digit":   {models.ConversationQuery{Term: "45 9 9999-0000"}, all, "901"},
		"number typed with symbols": {models.ConversationQuery{Term: "98888-1111"}, all, "902 903"},
		"a wildcard is plain text":  {models.ConversationQuery{Term: "%"}, all, ""},
		"mine":                      {models.ConversationQuery{AssignedTo: "me"}, all, "901"},
		"nobody's":                  {models.ConversationQuery{AssignedTo: "nobody"}, all, "903"},
		"team":                      {models.ConversationQuery{Team: "jurídico"}, all, "902"},
		"tag":                       {models.ConversationQuery{Tag: "urgente"}, all, "901"},
		"contact":                   {models.ConversationQuery{ContactID: carla}, all, "902 903"},
		"only assigned to me":       {models.ConversationQuery{}, models.ReadScope{UserID: ana, Read: true, ReadAssigned: true}, "901"},
		"no permission":             {models.ConversationQuery{}, models.ReadScope{UserID: ana}, ""},
	} {
		found, total, err := m.FindConversations(tc.q, tc.scope)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		refs := []string{}
		for _, c := range found {
			refs = append(refs, c.ReferenceNumber)
		}
		if got := strings.Join(refs, " "); got != tc.want || total != len(refs) {
			t.Errorf("%s = %q (total %d), want %q", name, got, total, tc.want)
		}
	}
	page, total, err := m.FindConversations(models.ConversationQuery{Limit: 1, Offset: 1}, all)
	if err != nil || len(page) != 1 || page[0].ReferenceNumber != "902" || total != 3 {
		t.Fatalf("second page = %+v, total %d, %v", page, total, err)
	}
	if got := page[0]; got.AssigneeName != "Bruno Reis" || got.TeamName != "Jurídico" || got.ContactName != "Carla" {
		t.Fatalf("fields = %+v", got)
	}
}
