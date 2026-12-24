package conversation

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	srmodels "github.com/abhinavxd/libredesk/internal/search/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

// sharedListMedia signs addresses without a file store.
type sharedListMedia struct{ whatsAppReplyMedia }

func (sharedListMedia) GetURL(uuid, _, _ string) string    { return "/uploads/" + uuid }
func (sharedListMedia) GetThumbnailURL(uuid string) string { return "/uploads/thumb_" + uuid }

func TestListSharedFiles(t *testing.T) {
	db := testutil.NewDB(t, "shared_list")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m := &Manager{db: db, lo: &lo, i18n: testutil.NewI18n(t), mediaStore: sharedListMedia{}}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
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
	jose := id(`INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'José', 'Souza') RETURNING id`)
	carla := id(`INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Carla', 'Dias') RETURNING id`)
	inbox := id(`INSERT INTO inboxes (name, channel) VALUES ('WhatsApp', 'whatsapp') RETURNING id`)

	now := time.Now().UTC().Truncate(time.Second)
	conversation := func(contact int, assignee any, inbound time.Time) int {
		return id(`INSERT INTO conversations (contact_id, inbox_id, status_id, assigned_user_id, last_inbound_at)
			VALUES ($1, $2, (SELECT id FROM conversation_statuses ORDER BY id LIMIT 1), $3, $4) RETURNING id`, contact, inbox, assignee, inbound)
	}
	open := conversation(jose, ana, now)
	closed := conversation(carla, bruno, now.Add(-48*time.Hour))

	message := func(conversationID, sender int, text string, age time.Duration, extra string) int {
		kind, senderType, status := "incoming", "contact", "received"
		if sender == ana || sender == bruno {
			kind, senderType, status = "outgoing", "agent", "sent"
		}
		private, meta := extra == "private", "{}"
		if extra == "deleted" {
			meta = `{"deleted_at": "2026-12-01T00:00:00Z"}`
		}
		return id(`INSERT INTO conversation_messages (type, status, conversation_id, text_content, sender_id, sender_type, created_at, private, meta, source_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10) RETURNING id`,
			kind, status, conversationID, text, sender, senderType, now.Add(-age), private, meta, fmt.Sprintf("wamid.%s%s", text, age))
	}
	file := func(messageID int, name, contentType string, size int, disposition any) {
		id(`INSERT INTO media (store, filename, content_type, size, model_type, model_id, disposition, meta)
			VALUES ('fs', $1, $2, $3, 'messages', $4, $5, '{}') RETURNING id`, name, contentType, size, messageID, disposition)
	}
	file(message(open, jose, "Minha petição", time.Hour, ""), "foto.jpg", "image/jpeg", 300, "attachment")
	file(message(open, ana, "", 2*time.Hour, ""), "video.mp4", "video/mp4", 900, nil)
	file(message(closed, carla, "", 3*time.Hour, ""), "antiga.png", "image/png", 100, "attachment")
	file(message(closed, bruno, "Segue o contrato", 4*time.Hour, ""), "contrato.pdf", "application/pdf", 500, "attachment")
	file(message(open, jose, "", 5*time.Hour, ""), "foto.heic", "image/heic", 50, "attachment")
	// Left out of both tabs.
	file(message(open, jose, "", time.Minute, ""), "voz.ogg", "audio/ogg; codecs=opus", 10, "attachment")
	file(message(open, jose, "", time.Minute, ""), "figurinha.webp", "image/webp", 10, "attachment")
	file(message(open, jose, "", time.Minute, ""), "assinatura.png", "image/png", 10, "inline")
	file(message(open, ana, "nota", time.Minute, "private"), "nota.png", "image/png", 10, "attachment")
	file(message(open, jose, "", time.Minute, "deleted"), "apagada.png", "image/png", 10, "attachment")
	message(open, jose, "Veja https://example.com/a e www.example.com/b", 6*time.Hour, "")
	message(closed, bruno, "https://example.org", 7*time.Hour, "")

	everything := srmodels.ReadScope{UserID: ana, Read: true, ReadAll: true}
	names := func(items []SharedListItem) []string {
		out := make([]string, len(items))
		for i, item := range items {
			out[i] = item.URL
			if item.Attachment != nil {
				out[i] = item.Attachment.Name
			}
		}
		return out
	}

	for _, tt := range []struct {
		name  string
		query SharedListQuery
		want  []string
	}{
		{"photos and videos, newest first", SharedListQuery{Kind: SharedKindMedia, Scope: everything}, []string{"foto.jpg", "video.mp4", "antiga.png"}},
		{"documents and pictures no browser draws", SharedListQuery{Kind: SharedKindDocs, Scope: everything}, []string{"contrato.pdf", "foto.heic"}},
		{"links, each address of a message", SharedListQuery{Kind: SharedKindLinks, Scope: everything}, []string{"https://example.com/a", "https://www.example.com/b", "https://example.org"}},
		{"oldest first", SharedListQuery{Kind: SharedKindMedia, Sort: SharedSortOldest, Scope: everything}, []string{"antiga.png", "video.mp4", "foto.jpg"}},
		{"largest first", SharedListQuery{Kind: SharedKindMedia, Sort: SharedSortLargest, Scope: everything}, []string{"video.mp4", "foto.jpg", "antiga.png"}},
		{"sent by the agent", SharedListQuery{Kind: SharedKindMedia, SentBy: SharedSentByMe, Scope: everything}, []string{"video.mp4"}},
		{"a colleague is not the agent", SharedListQuery{Kind: SharedKindDocs, SentBy: SharedSentByOthers, Scope: everything}, []string{"contrato.pdf", "foto.heic"}},
		{"by caption, without the accent", SharedListQuery{Kind: SharedKindMedia, Term: "PETICAO", Scope: everything}, []string{"foto.jpg"}},
		{"by contact, sent files included", SharedListQuery{Kind: SharedKindMedia, Term: "jose souza", Scope: everything}, []string{"foto.jpg", "video.mp4"}},
		{"by file name", SharedListQuery{Kind: SharedKindDocs, Term: "contrato.p", Scope: everything}, []string{"contrato.pdf"}},
		{"a wildcard is only text", SharedListQuery{Kind: SharedKindMedia, Term: "%", Scope: everything}, []string{}},
		{"assigned conversations only", SharedListQuery{Kind: SharedKindMedia, Scope: srmodels.ReadScope{UserID: ana, Read: true, ReadAssigned: true}}, []string{"foto.jpg", "video.mp4"}},
		{"links of assigned conversations only", SharedListQuery{Kind: SharedKindLinks, Scope: srmodels.ReadScope{UserID: bruno, Read: true, ReadAssigned: true}}, []string{"https://example.org"}},
		{"no permission", SharedListQuery{Kind: SharedKindMedia, Scope: srmodels.ReadScope{UserID: ana, ReadAll: true}}, []string{}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			items, more, next, err := m.ListSharedFiles(tt.query)
			if err != nil || more || next != "" {
				t.Fatalf("more = %v, next = %q, error = %v", more, next, err)
			}
			if got := names(items); !slices.Equal(got, tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}

	t.Run("pages", func(t *testing.T) {
		for sort, want := range map[string][]string{
			SharedSortNewest:  {"foto.jpg", "video.mp4", "antiga.png"},
			SharedSortOldest:  {"antiga.png", "video.mp4", "foto.jpg"},
			SharedSortLargest: {"video.mp4", "foto.jpg", "antiga.png"},
		} {
			var got []string
			query := SharedListQuery{Kind: SharedKindMedia, Sort: sort, PageSize: 1, Scope: everything}
			for range want {
				items, _, next, err := m.ListSharedFiles(query)
				if err != nil {
					t.Fatal(err)
				}
				got = append(got, names(items)...)
				query.Cursor = next
			}
			if !slices.Equal(got, want) || query.Cursor != "" {
				t.Fatalf("%s: got %v, want %v, cursor left %q", sort, got, want, query.Cursor)
			}
		}
	})

	t.Run("who sent it and whether it takes a reply", func(t *testing.T) {
		items, _, _, err := m.ListSharedFiles(SharedListQuery{Kind: SharedKindMedia, Scope: everything})
		if err != nil {
			t.Fatal(err)
		}
		if items[0].SenderName != "José Souza" || items[0].ContactName != "José Souza" || items[0].Text != "Minha petição" || !items[0].CanReply {
			t.Fatalf("received photo = %+v", items[0])
		}
		if items[1].SenderName != "Ana Lima" || items[1].ContactName != "José Souza" || items[1].Type != "outgoing" {
			t.Fatalf("sent video = %+v", items[1])
		}
		if items[2].CanReply {
			t.Fatal("a chat outside WhatsApp's 24 hours takes no reply")
		}
	})

	t.Run("invalid", func(t *testing.T) {
		_, _, next, err := m.ListSharedFiles(SharedListQuery{Kind: SharedKindMedia, PageSize: 1, Scope: everything})
		if err != nil || next == "" {
			t.Fatalf("next = %q, error = %v", next, err)
		}
		for name, query := range map[string]SharedListQuery{
			"kind":                   {Kind: "stickers", Scope: everything},
			"sender":                 {Kind: SharedKindMedia, SentBy: "bot", Scope: everything},
			"order":                  {Kind: SharedKindMedia, Sort: "name", Scope: everything},
			"links by size":          {Kind: SharedKindLinks, Sort: SharedSortLargest, Scope: everything},
			"cursor":                 {Kind: SharedKindMedia, Cursor: "x", Scope: everything},
			"cursor of another sort": {Kind: SharedKindMedia, Sort: SharedSortOldest, Cursor: next, Scope: everything},
		} {
			if _, _, _, err := m.ListSharedFiles(query); err == nil {
				t.Errorf("invalid %s was accepted", name)
			}
		}
	})
}
