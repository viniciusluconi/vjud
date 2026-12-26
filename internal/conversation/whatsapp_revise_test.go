package conversation

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/testutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/logf"
)

func TestReviseWhatsAppMessage(t *testing.T) {
	db := testutil.NewDB(t, "whatsapp_revise")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{
		db: db, lo: &lo, i18n: testutil.NewI18n(t), userStore: replyUserStore{}, mediaStore: whatsAppReplyMedia{},
		webhookStore: whatsAppReplyWebhook{}, wsHub: ws.NewHub(&lo, nil /** userStore **/),
	}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contact, inbox int
	if err := db.Get(&contact, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Contact', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&inbox, `INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'whatsapp') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	id, uuid, err := m.CreateConversation(contact, inbox, "", time.Now(), "", false, nil, nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	insert := func(sourceID, text, meta string) {
		t.Helper()
		if err := m.InsertMessage(&models.Message{ConversationID: id, ConversationUUID: uuid, Type: models.MessageIncoming, Status: models.MessageStatusReceived,
			SenderID: contact, SenderType: models.SenderTypeContact, ContentType: models.ContentTypeText, Content: text,
			SourceID: null.StringFrom(sourceID), Meta: json.RawMessage(meta)}); err != nil {
			t.Fatal(err)
		}
	}
	type state struct {
		Content     string `db:"content"`
		TextContent string `db:"text_content"`
		Deleted     bool   `db:"deleted"`
		Edited      bool   `db:"edited"`
		Original    string `db:"original"`
		Transcript  bool   `db:"transcript"`
	}
	check := func(sourceID string, want state) {
		t.Helper()
		var got state
		if err := db.Get(&got, `SELECT content, text_content, meta ? 'deleted_at' AS deleted, meta ? 'edited_at' AS edited,
			COALESCE(meta->'wa_original'->>'content', '') AS original, meta ? 'transcript' AS transcript
			FROM conversation_messages WHERE source_id = $1`, sourceID); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Fatalf("message %s = %+v, want %+v", sourceID, got, want)
		}
	}
	checkPreview := func(want string) {
		t.Helper()
		var message, interaction string
		if err := db.QueryRow(`SELECT last_message, last_interaction FROM conversations WHERE id = $1`, id).Scan(&message, &interaction); err != nil {
			t.Fatal(err)
		}
		if message != want || interaction != want {
			t.Fatalf("the list shows %q / %q, want %q", message, interaction, want)
		}
	}

	at := time.Now()
	deleted := m.i18n.T("conversation.message.deleted")
	insert("wamid.1", "first", `{"transcript": "words"}`)
	insert("wamid.2", "second", `{}`)

	// Only the sender's own message changes.
	if err := m.RevokeWhatsAppMessage("wamid.1", models.MessageOutgoing, at); err != nil {
		t.Fatal(err)
	}
	check("wamid.1", state{Content: "first", TextContent: "first", Transcript: true})

	// An older message leaves the list's preview alone.
	if err := m.RevokeWhatsAppMessage("wamid.1", models.MessageIncoming, at); err != nil {
		t.Fatal(err)
	}
	check("wamid.1", state{Content: deleted, TextContent: deleted, Deleted: true, Original: "first"})
	checkPreview("second")

	edit := func(sourceID, text string, at time.Time, wantFound bool) {
		t.Helper()
		found, err := m.EditWhatsAppMessage(sourceID, models.MessageIncoming, text, at)
		if err != nil || found != wantFound {
			t.Fatalf("edit of %s = %v, %v, want found %v", sourceID, found, err, wantFound)
		}
	}
	edit("wamid.unknown", "text", at, false)
	edit("wamid.2", "second, edited", at.Add(time.Minute), true)
	edit("wamid.2", "late older edit", at, true)
	check("wamid.2", state{Content: "second, edited", TextContent: "second, edited", Edited: true, Original: "second"})
	checkPreview("second, edited")

	// The last message deleted shows as deleted in the list, and the first version is kept. An activity is no message.
	if err := m.InsertConversationActivity(models.ActivityTagAdded, uuid, "urgent", umodels.User{ID: contact, FirstName: "Ana"}); err != nil {
		t.Fatal(err)
	}
	checkPreview("second, edited")
	for range 2 {
		if err := m.RevokeWhatsAppMessage("wamid.2", models.MessageIncoming, at); err != nil {
			t.Fatal(err)
		}
	}
	check("wamid.2", state{Content: deleted, TextContent: deleted, Deleted: true, Edited: true, Original: "second"})
	checkPreview(deleted)
	edit("wamid.2", "after deletion", at.Add(time.Hour), true)
	check("wamid.2", state{Content: deleted, TextContent: deleted, Deleted: true, Edited: true, Original: "second"})

	if err := m.RevokeWhatsAppMessage("wamid.unknown", models.MessageIncoming, at); err != nil {
		t.Fatalf("an unknown message must be skipped: %v", err)
	}
}
