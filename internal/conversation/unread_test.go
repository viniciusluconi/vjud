package conversation

import (
	"slices"
	"testing"
	"time"

	authzmodels "github.com/abhinavxd/libredesk/internal/authz/models"
	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/zerodha/logf"
)

// The number beside a conversation is of the customer's messages, as in WhatsApp.
func TestUnreadCountsTheCustomersMessages(t *testing.T) {
	db := testutil.NewDB(t, "unread_customer")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{
		db: db, lo: &lo, i18n: testutil.NewI18n(t), settingsStore: stubSettingsStore{}, userStore: replyUserStore{}, mediaStore: whatsAppReplyMedia{},
		webhookStore: whatsAppReplyWebhook{}, wsHub: ws.NewHub(&lo, nil /** userStore **/),
	}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, agent, colleague, inbox int
	for id, kind := range map[*int]string{&contact: "contact", &agent: "agent", &colleague: "agent"} {
		if err := db.Get(id, `INSERT INTO users (type, first_name, last_name) VALUES ($1, 'Ana', '') RETURNING id`, kind); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'livechat') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	newConversation := func(t *testing.T) (func(messageType string, private bool), func(userID, want int), string) {
		t.Helper()
		id, uuid, err := m.CreateConversation(contact, inbox, "", time.Now(), "", false, nil, nil, 0, 0)
		if err != nil {
			t.Fatal(err)
		}
		write := func(messageType string, private bool) {
			t.Helper()
			message := &models.Message{ConversationID: id, ConversationUUID: uuid, Type: messageType, Status: models.MessageStatusSent, Private: private,
				SenderID: agent, SenderType: models.SenderTypeAgent, ContentType: models.ContentTypeText, Content: "text"}
			if messageType == models.MessageIncoming {
				message.SenderID, message.SenderType, message.Status = contact, models.SenderTypeContact, models.MessageStatusReceived
			}
			if err := m.InsertMessage(message); err != nil {
				t.Fatal(err)
			}
		}
		listed := func(userID int, unreadOnly bool) *models.ConversationListItem {
			t.Helper()
			rows, err := m.GetReadableConversationsList(userID, nil, []string{models.AllConversations}, ListScope{Unread: unreadOnly}, "desc", "", "", 1, 10)
			if err != nil {
				t.Fatal(err)
			}
			if i := slices.IndexFunc(rows, func(row models.ConversationListItem) bool { return row.UUID == uuid }); i >= 0 {
				return &rows[i]
			}
			return nil
		}
		count := func(userID int) int {
			t.Helper()
			counts, err := m.GetSidebarCounts(userID, []string{authzmodels.PermConversationsRead, authzmodels.PermConversationsReadAll}, nil, nil)
			if err != nil {
				t.Fatal(err)
			}
			return counts.Unread
		}
		before := map[int]int{agent: count(agent), colleague: count(colleague)}
		unread := func(userID, want int) {
			t.Helper()
			if changed := count(userID) - before[userID]; changed != min(want, 1) {
				t.Fatalf("the count of unread conversations rose by %d with %d unread in this one", changed, want)
			}
			row := listed(userID, false)
			if row == nil {
				t.Fatal("conversation not listed")
			}
			if row.UnreadMessageCount != want {
				t.Fatalf("unread = %d, want %d", row.UnreadMessageCount, want)
			}
			if amongUnread := listed(userID, true) != nil; amongUnread != (want > 0) {
				t.Fatalf("among the unread = %t with %d unread", amongUnread, want)
			}
		}
		return write, unread, uuid
	}
	read := func(t *testing.T, uuid string, userID int) {
		t.Helper()
		if _, err := m.UpdateUserLastSeen(uuid, userID, ""); err != nil {
			t.Fatal(err)
		}
	}

	t.Run("what the team does is not unread", func(t *testing.T) {
		write, unread, uuid := newConversation(t)
		write(models.MessageIncoming, false)
		write(models.MessageIncoming, false)
		unread(agent, 2)
		read(t, uuid, agent)
		unread(agent, 0)
		write(models.MessageOutgoing, false)
		write(models.MessageOutgoing, true)
		if err := m.InsertConversationActivity(models.ActivityTagAdded, uuid, "urgent", umodels.User{ID: agent, FirstName: "Ana"}); err != nil {
			t.Fatal(err)
		}
		unread(agent, 0)
		unread(colleague, 2)
		write(models.MessageIncoming, false)
		unread(agent, 1)
		unread(colleague, 3)
	})

	t.Run("marked as unread", func(t *testing.T) {
		write, unread, uuid := newConversation(t)
		write(models.MessageIncoming, false)
		write(models.MessageIncoming, false)
		write(models.MessageOutgoing, false)
		read(t, uuid, agent)
		if _, err := m.MarkAsUnread(uuid, agent); err != nil {
			t.Fatal(err)
		}
		unread(colleague, 2)
		read(t, uuid, agent)
		unread(agent, 0)
	})

	t.Run("marked as unread before the customer wrote", func(t *testing.T) {
		write, unread, uuid := newConversation(t)
		write(models.MessageOutgoing, false)
		unread(agent, 0)
		if _, err := m.MarkAsUnread(uuid, agent); err != nil {
			t.Fatal(err)
		}
		unread(agent, 1)
		unread(colleague, 0)
		read(t, uuid, agent)
		unread(agent, 0)
	})
}
