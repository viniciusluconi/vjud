package conversation

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/zerodha/logf"
)

// However a message is written, the one found must be the one the list shows as last_message.
func TestLastMessagesMatchTheList(t *testing.T) {
	db := testutil.NewDB(t, "last_messages")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{
		db: db, lo: &lo, i18n: testutil.NewI18n(t), userStore: replyUserStore{}, mediaStore: whatsAppReplyMedia{},
		webhookStore: whatsAppReplyWebhook{}, wsHub: ws.NewHub(&lo, nil /** userStore **/), settingsStore: stubSettingsStore{},
	}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, agent, inbox int
	if err := db.Get(&contact, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Contact', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&agent, `INSERT INTO users (type, first_name, last_name) VALUES ('agent', 'Ana', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'livechat') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	newConversation := func(t *testing.T) (int, string) {
		t.Helper()
		id, uuid, err := m.CreateConversation(contact, inbox, "", time.Now(), "", false, nil, nil, 0, 0)
		if err != nil {
			t.Fatal(err)
		}
		return id, uuid
	}
	received := func(conversationID int, uuid, text string) *models.Message {
		return &models.Message{ConversationID: conversationID, ConversationUUID: uuid, Type: models.MessageIncoming, Status: models.MessageStatusReceived,
			SenderID: contact, SenderType: models.SenderTypeContact, ContentType: models.ContentTypeText, Content: text}
	}
	sent := func(conversationID int, uuid, text string) *models.Message {
		return &models.Message{ConversationID: conversationID, ConversationUUID: uuid, Type: models.MessageOutgoing, Status: models.MessageStatusSent,
			SenderID: agent, SenderType: models.SenderTypeAgent, ContentType: models.ContentTypeText, Content: text}
	}
	insert := func(t *testing.T, message *models.Message) {
		t.Helper()
		if err := m.InsertMessage(message); err != nil {
			t.Fatal(err)
		}
	}
	check := func(t *testing.T, uuid, want string) {
		t.Helper()
		messages, err := m.GetLastMessages([]string{uuid})
		if err != nil || len(messages) != 1 {
			t.Fatalf("last messages = %+v, %v, want one", messages, err)
		}
		var shown, found string
		if err := db.QueryRow(`SELECT c.last_message, m.text_content FROM conversations c, conversation_messages m
			WHERE c.uuid = $1 AND m.uuid = $2`, messages[0].ConversationUUID, messages[0].UUID).Scan(&shown, &found); err != nil {
			t.Fatal(err)
		}
		if shown != want || found != want {
			t.Fatalf("the list shows %q and the message found is %q, want %q", shown, found, want)
		}
		// The rows of the list, read by page or one by one, say the same about it.
		page, err := m.GetConversations(agent, 0, []int{}, []string{models.AllConversations}, "", "", "", 1, 100)
		if err != nil {
			t.Fatal(err)
		}
		row, err := m.GetConversationListItem(uuid)
		if err != nil {
			t.Fatal(err)
		}
		i := slices.IndexFunc(page, func(item models.ConversationListItem) bool { return item.UUID == uuid })
		if i < 0 {
			t.Fatal("the conversation is not in the list")
		}
		for _, item := range []models.ConversationListItem{page[i], row} {
			var info LastMessage
			if err := json.Unmarshal(item.LastMessageInfo, &info); err != nil {
				t.Fatal(err)
			}
			last := messages[0]
			if info.UUID != last.UUID || info.Type != last.Type || info.Private != last.Private || info.Status != last.Status ||
				info.ProviderStatus != last.ProviderStatus || info.ContentType != last.ContentType || info.FileName != last.FileName || info.Files != last.Files {
				t.Fatalf("the row says %+v, want %+v", info, last)
			}
		}
	}

	t.Run("each kind of message", func(t *testing.T) {
		id, uuid := newConversation(t)
		if messages, err := m.GetLastMessages([]string{uuid}); err != nil || len(messages) != 0 {
			t.Fatalf("conversation without messages = %+v, %v", messages, err)
		}
		if row, err := m.GetConversationListItem(uuid); err != nil || string(row.LastMessageInfo) != "null" {
			t.Fatalf("row without messages = %s, %v", row.LastMessageInfo, err)
		}
		insert(t, received(id, uuid, "question"))
		check(t, uuid, "question")
		insert(t, sent(id, uuid, "answer"))
		check(t, uuid, "answer")

		note, err := m.SendPrivateNote(nil, agent, uuid, "<p>note</p>", nil)
		if err != nil {
			t.Fatal(err)
		}
		check(t, uuid, "note")
		deleted, err := m.DeletePrivateMessage(uuid, note.UUID, agent)
		if err != nil {
			t.Fatal(err)
		}
		check(t, uuid, deleted)

		actor := umodels.User{ID: agent, FirstName: "Ana", LastName: "Teste"}
		if err := m.InsertConversationActivity(models.ActivityTagAdded, uuid, "urgent", actor); err != nil {
			t.Fatal(err)
		}
		// The list goes on showing what was said, as WhatsApp's.
		check(t, uuid, deleted)

		if note, err = m.SendPrivateNote(nil, agent, uuid, "<p>wrong</p>", nil); err != nil {
			t.Fatal(err)
		}
		if err := m.InsertConversationActivity(models.ActivityTagAdded, uuid, "late", actor); err != nil {
			t.Fatal(err)
		}
		if deleted, err = m.DeletePrivateMessage(uuid, note.UUID, agent); err != nil {
			t.Fatal(err)
		}
		check(t, uuid, deleted)

		// The email that repeats a chat to a contact who left it.
		email := sent(id, uuid, "email")
		email.Meta = json.RawMessage(`{"continuity_email": true}`)
		insert(t, email)
		check(t, uuid, deleted)
	})

	t.Run("how far it got and its first file", func(t *testing.T) {
		id, uuid := newConversation(t)
		message := sent(id, uuid, "report")
		message.Meta = json.RawMessage(`{"provider_status": "delivered"}`)
		insert(t, message)
		for _, name := range []string{"report.pdf", "annex.pdf"} {
			db.MustExec(`INSERT INTO media (store, model_type, model_id, filename, content_type, disposition) VALUES ('fs', 'messages', $1, $2, 'application/pdf', 'attachment')`, message.ID, name)
		}
		check(t, uuid, "report")
		row, err := m.GetConversationListItem(uuid)
		if err != nil {
			t.Fatal(err)
		}
		var info LastMessage
		if err := json.Unmarshal(row.LastMessageInfo, &info); err != nil {
			t.Fatal(err)
		}
		if info.Status != models.MessageStatusSent || info.ProviderStatus != "delivered" || info.FileName != "report.pdf" || info.Files != 2 {
			t.Fatalf("info = %+v", info)
		}
	})

	t.Run("an activity before any message", func(t *testing.T) {
		_, uuid := newConversation(t)
		actor := umodels.User{ID: agent, FirstName: "Ana", LastName: "Teste"}
		if err := m.InsertConversationActivity(models.ActivityTagAdded, uuid, "urgent", actor); err != nil {
			t.Fatal(err)
		}
		activity, err := m.getMessageActivityContent(models.ActivityTagAdded, "urgent", actor.FullName())
		if err != nil {
			t.Fatal(err)
		}
		check(t, uuid, activity)
	})

	t.Run("an older message written after a newer one", func(t *testing.T) {
		id, uuid := newConversation(t)
		older, newer := received(id, uuid, "older"), sent(id, uuid, "newer")
		insert(t, older)
		insert(t, newer)
		check(t, uuid, "newer")
		if err := m.UpdateConversationLastMessage(id, uuid, older.TextContent, older.SenderType, older.Type, older.Private, older.CreatedAt, older.SenderID); err != nil {
			t.Fatal(err)
		}
		check(t, uuid, "older")
	})

	t.Run("a proactive message and its reply", func(t *testing.T) {
		id, uuid := newConversation(t)
		tx, err := db.Beginx()
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		messages := []*models.Message{sent(id, uuid, "Need help?"), received(id, uuid, "Yes")}
		for _, message := range messages {
			if _, err := m.InsertMessageTx(tx, message); err != nil {
				t.Fatal(err)
			}
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		if !messages[0].CreatedAt.Equal(messages[1].CreatedAt) {
			t.Fatal("the two no longer have the same date")
		}
		for _, message := range messages {
			m.AfterMessageInsert(message, nil)
		}
		check(t, uuid, "Yes")
	})

	t.Run("messages imported from the same second", func(t *testing.T) {
		var newContact int
		if err := db.Get(&newContact, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'New', '') RETURNING id`); err != nil {
			t.Fatal(err)
		}
		id, uuid, err := m.WhatsAppHistoryConversation(newContact, inbox)
		if err != nil {
			t.Fatal(err)
		}
		at := time.Now().Add(-time.Hour).Truncate(time.Second)
		for _, text := range []string{"first", "second"} {
			if err := m.ImportWhatsAppMessage(received(id, uuid, text), at); err != nil {
				t.Fatal(err)
			}
		}
		if err := m.ImportWhatsAppMessage(sent(id, uuid, "before"), at.Add(-time.Minute)); err != nil {
			t.Fatal(err)
		}
		check(t, uuid, "first")
	})
}
