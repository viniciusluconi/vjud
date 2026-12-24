package main

import (
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation"
	"github.com/abhinavxd/libredesk/internal/user"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/ws"
)

// A deleted or edited message changes the one it names instead of adding a message without content.
func TestIngestWhatsAppRevokeAndEdit(t *testing.T) {
	app, db := newInboxApp(t)
	var err error
	if app.user, err = user.New(app.i18n, user.Opts{DB: db, Lo: app.lo}); err != nil {
		t.Fatal(err)
	}
	app.conversation, err = conversation.New(ws.NewHub(app.lo, nil), app.i18n, nil, nil, nil, app.inbox, app.user, nil, nil, nil, nil, nil, nil, nil, nil,
		conversation.Opts{DB: db, Lo: app.lo})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`
		WITH c AS (INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Customer', '') RETURNING id),
		i AS (INSERT INTO inboxes (channel, name, "from") VALUES ('whatsapp', 'Revise test', '') RETURNING id),
		v AS (INSERT INTO conversations (contact_id, inbox_id, status_id) SELECT c.id, i.id, (SELECT id FROM conversation_statuses LIMIT 1) FROM c, i RETURNING id, contact_id)
		INSERT INTO conversation_messages (conversation_id, sender_id, sender_type, type, status, content, text_content, content_type, source_id)
		SELECT v.id, v.contact_id, 'contact', 'incoming', 'received', s, s, 'text', 'wamid.' || s FROM v, unnest(ARRAY['one', 'two']) s`); err != nil {
		t.Fatal(err)
	}
	events := []whatsapp.ParsedMessage{
		{ID: "wamid.r", From: "15550000199", Type: "revoke", RevokeOfID: "wamid.one", Timestamp: time.Now()},
		{ID: "wamid.e", From: "15550000199", Type: "edit", EditOfID: "wamid.two", Text: "two, edited", Timestamp: time.Now()},
		{ID: "wamid.r2", From: "15550000199", Type: "revoke", RevokeOfID: "wamid.never-arrived", Timestamp: time.Now()},
	}
	for _, m := range events {
		if err := ingestWhatsAppMessage(t.Context(), app, 1, m); err != nil {
			t.Fatalf("%s: %v", m.Type, err)
		}
	}
	var got []string
	if err := db.Select(&got, `SELECT content FROM conversation_messages ORDER BY source_id`); err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0] != app.i18n.T("conversation.message.deleted") || got[1] != "two, edited" {
		t.Fatalf("messages = %q", got)
	}
}
