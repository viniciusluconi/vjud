package conversation

import (
	"errors"
	"testing"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/testutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/zerodha/logf"
)

// An address or a filter typed wrong is the client's mistake, not a failure of the server.
func TestMalformedRequestsAreNotServerErrors(t *testing.T) {
	db := testutil.NewDB(t, "conversation_bad_requests")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), settingsStore: stubSettingsStore{}}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	kind := func(err error) string {
		var e envelope.Error
		if !errors.As(err, &e) {
			return ""
		}
		return e.ErrorType
	}

	if _, err := m.GetConversation(0, "-1'x", ""); kind(err) != envelope.NotFoundError {
		t.Errorf("malformed UUID: got %v", err)
	}
	list := func(orderBy, filters string) error {
		_, err := m.GetReadableConversationsList(1, nil, []string{models.AllConversations}, ListScope{}, "", orderBy, filters, 1, 30)
		return err
	}
	if err := list("", ""); err != nil {
		t.Fatalf("a good request: %v", err)
	}
	for name, err := range map[string]error{
		"unknown order":  list("nada", ""),
		"unknown field":  list("", `[{"model":"conversations","field":"nada","operator":"equals","value":"1"}]`),
		"broken filters": list("", `{"logic"`),
		"wrong value":    list("", `[{"model":"conversations","field":"assigned_user_id","operator":"equals","value":"x"}]`),
	} {
		if kind(err) != envelope.InputError {
			t.Errorf("%s: got %v", name, err)
		}
	}
}

// A choice that does not exist is told to whoever chose it, and changes nothing.
func TestUnknownPriorityAndAgent(t *testing.T) {
	db := testutil.NewDB(t, "conversation_unknown_choices")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), settingsStore: stubSettingsStore{}, userStore: goneAgentStore{}}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, inbox int
	if err := db.Get(&contact, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Contact', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (channel, name) VALUES ('livechat', 'Inbox') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	var uuid string
	if err := db.Get(&uuid, `INSERT INTO conversations (contact_id, inbox_id, status_id, priority_id)
		SELECT $1, $2, s.id, p.id FROM conversation_statuses s, conversation_priorities p WHERE s.name = 'Open' AND p.name = 'High' RETURNING uuid`, contact, inbox); err != nil {
		t.Fatal(err)
	}

	for name, err := range map[string]error{
		"priority": m.UpdateConversationPriority(uuid, 0, "NotAPriority", umodels.User{}),
		"agent":    m.UpdateConversationUserAssignee(uuid, 99999999, umodels.User{}),
	} {
		var got envelope.Error
		if !errors.As(err, &got) || got.ErrorType != envelope.InputError {
			t.Errorf("unknown %s: got %v", name, err)
		}
	}
	conv, err := m.GetConversation(0, uuid, "")
	if err != nil || conv.Priority.String != "High" || conv.AssignedUserID.Valid {
		t.Errorf("the conversation changed: priority %q, agent %v, %v", conv.Priority.String, conv.AssignedUserID, err)
	}
}

type goneAgentStore struct{ replyUserStore }

func (goneAgentStore) GetAgentCachedOrLoad(int) (umodels.User, error) {
	return umodels.User{}, envelope.NewError(envelope.NotFoundError, "User not found", nil)
}
