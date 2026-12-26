package search

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/search/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/jmoiron/sqlx"
	"github.com/zerodha/logf"
)

func TestNormalizeQuery(t *testing.T) {
	query := NormalizeQuery(models.Query{Cursor: "cursor", PageSize: 500})

	if query.PageSize != maxPageSize {
		t.Fatalf("page size = %d, want %d", query.PageSize, maxPageSize)
	}
	if query.Cursor != "cursor" {
		t.Fatalf("cursor = %q, want cursor", query.Cursor)
	}
	if query.Filters != "[]" {
		t.Fatalf("filters = %q, want []", query.Filters)
	}
	if query.Sort != models.SortNewest {
		t.Fatalf("sort = %q, want %q", query.Sort, models.SortNewest)
	}
}

func TestBuildConversationQueryPrioritizesExactReference(t *testing.T) {
	manager := &Manager{filterLocation: func() string { return "UTC" }}
	orderBy, err := conversationResultOrder(models.SortNewest)
	if err != nil {
		t.Fatalf("building result order: %v", err)
	}
	query, args, err := manager.buildQuery(
		"SELECT 1 FROM conversations WHERE $3",
		normalizeQuery(models.Query{Term: "108", PageSize: 500}, maxPageSize),
		models.ReadScope{},
		orderBy,
		nil,
		conversationCursorCondition,
	)
	if err != nil {
		t.Fatalf("building query: %v", err)
	}
	if !strings.Contains(query, "ORDER BY (conversations.reference_number = $1) DESC, conversations.last_message_at DESC NULLS LAST") {
		t.Fatalf("query does not prioritize exact references: %s", query)
	}
	if strings.Contains(query, "COUNT(*) OVER()") || strings.Contains(query, " OFFSET ") {
		t.Fatalf("query performs unbounded pagination work: %s", query)
	}
	if got := args[len(args)-1]; got != maxPageSize+1 {
		t.Fatalf("limit = %v, want %d", got, maxPageSize+1)
	}
}

func TestFirstPageSearchKeepsLegacyLimits(t *testing.T) {
	conversationQuery := normalizeQuery(models.Query{PageSize: 500}, maxConversationFirstPageSize)
	if conversationQuery.PageSize != 500 {
		t.Fatalf("conversation page size = %d, want 500", conversationQuery.PageSize)
	}

	messageQuery := normalizeQuery(models.Query{PageSize: 100}, maxMessageFirstPageSize)
	if messageQuery.PageSize != maxMessageFirstPageSize {
		t.Fatalf("message page size = %d, want %d", messageQuery.PageSize, maxMessageFirstPageSize)
	}
}

func TestConversationSearchFieldsAndRanking(t *testing.T) {
	db := testutil.NewDB(t, "search_conversations")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{
		DB:             db,
		Lo:             &lo,
		I18n:           testutil.NewI18n(t),
		FilterLocation: func() string { return "UTC" },
	})
	if err != nil {
		t.Fatalf("creating search manager: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO inboxes (name, channel) VALUES ('Search test', 'email')`); err != nil {
		t.Fatalf("inserting inbox: %v", err)
	}

	oldest := time.Date(2025, time.January, 1, 0, 0, 0, 0, time.UTC)
	insertSearchConversation(t, db, "108", "exact-108@example.com", "Exact", "Contact", "Old subject", oldest)
	for i := range 10 {
		insertSearchConversation(
			t,
			db,
			fmt.Sprintf("2%02d", i),
			fmt.Sprintf("new-108-%02d@example.com", i),
			"Recent",
			"Contact",
			"Recent subject",
			oldest.Add(time.Duration(i+1)*time.Hour),
		)
	}
	if _, err := db.Exec(`UPDATE conversations SET created_at = last_message_at WHERE reference_number = '108' OR reference_number BETWEEN '200' AND '209'`); err != nil {
		t.Fatalf("setting conversation creation times: %v", err)
	}
	if _, err := db.Exec(`UPDATE conversations SET last_message_at = NULL WHERE reference_number IN ('208', '209')`); err != nil {
		t.Fatalf("clearing conversation timestamps: %v", err)
	}
	conversationID, senderID := insertSearchConversation(t, db, "999", "other@example.com", "Needle", "Name", "Needle subject", oldest)
	for i := range 11 {
		if _, err := db.Exec(`
			INSERT INTO conversation_messages (type, status, conversation_id, text_content, sender_id, sender_type, created_at)
			VALUES ('incoming', 'received', $1, $2, $3, 'contact', $4)
		`, conversationID, fmt.Sprintf("ordinary message %d", i), senderID, oldest.Add(time.Duration(i)*time.Minute)); err != nil {
			t.Fatalf("inserting message: %v", err)
		}
	}
	if _, err := db.Exec(`UPDATE users SET last_name = NULL, email = NULL WHERE id = $1`, senderID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE conversations SET subject = NULL, last_message_at = NULL WHERE id = $1`, conversationID); err != nil {
		t.Fatal(err)
	}

	scope := models.ReadScope{Read: true, ReadAll: true}
	nullableResults, _, _, err := manager.Conversations(models.Query{Term: "999"}, scope)
	if err != nil {
		t.Fatal(err)
	}
	if len(nullableResults) != 1 || nullableResults[0].Contact.Email.Valid || nullableResults[0].Contact.LastName.Valid || nullableResults[0].Subject.Valid || nullableResults[0].LastMessageAt.Valid {
		t.Fatalf("nullable conversation search returned %+v", nullableResults)
	}
	results, hasMore, cursor, err := manager.Conversations(models.Query{Term: "108", PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching conversations: %v", err)
	}
	if !hasMore || cursor == "" {
		t.Fatalf("first page has_more = %t, cursor = %q", hasMore, cursor)
	}
	if len(results) != 10 {
		t.Fatalf("result count = %d, want 10", len(results))
	}
	if results[0].ReferenceNumber != "108" {
		t.Fatalf("first reference = %q, want 108", results[0].ReferenceNumber)
	}
	newestCursor := cursor

	results, hasMore, nextCursor, err := manager.Conversations(models.Query{Term: "108", Cursor: cursor, PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching next conversation page: %v", err)
	}
	if len(results) != 1 || hasMore || nextCursor != "" {
		t.Fatalf("next page returned %d results, has_more %t, cursor %q", len(results), hasMore, nextCursor)
	}

	results, hasMore, cursor, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortOldest, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching oldest conversations: %v", err)
	}
	if len(results) != 4 || !hasMore || cursor == "" {
		t.Fatalf("oldest conversation search returned %d results, has_more %t, cursor %q", len(results), hasMore, cursor)
	}
	if results[0].ReferenceNumber != "108" || results[1].ReferenceNumber != "200" {
		t.Fatalf("oldest conversation references = %q, %q, want 108, 200", results[0].ReferenceNumber, results[1].ReferenceNumber)
	}
	results, hasMore, nextCursor, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortOldest, Cursor: cursor, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching next oldest conversation page: %v", err)
	}
	if len(results) != 4 || !hasMore || nextCursor == "" || results[0].ReferenceNumber != "203" {
		t.Fatalf("next oldest conversation page returned results %+v, has_more %t, cursor %q", results, hasMore, nextCursor)
	}
	results, hasMore, cursor, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortOldest, Cursor: nextCursor, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching final oldest conversation page: %v", err)
	}
	if len(results) != 3 || hasMore || cursor != "" || results[1].ReferenceNumber != "208" || results[2].ReferenceNumber != "209" {
		t.Fatalf("final oldest conversation page returned results %+v, has_more %t, cursor %q", results, hasMore, cursor)
	}
	if _, _, _, err := manager.Conversations(models.Query{Term: "108", Sort: models.SortOldest, Cursor: newestCursor, PageSize: 4}, scope); err == nil {
		t.Fatal("conversation cursor was accepted with a different sort")
	}

	results, hasMore, cursor, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortStartedFirst, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching conversations started first: %v", err)
	}
	if len(results) != 4 || !hasMore || cursor == "" || results[0].ReferenceNumber != "108" || results[1].ReferenceNumber != "200" {
		t.Fatalf("started-first conversation search returned results %+v, has_more %t, cursor %q", results, hasMore, cursor)
	}
	results, _, _, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortStartedFirst, Cursor: cursor, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching next started-first conversation page: %v", err)
	}
	if len(results) != 4 || results[0].ReferenceNumber != "203" {
		t.Fatalf("next started-first conversation page returned results %+v", results)
	}

	results, hasMore, cursor, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortStartedLast, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching conversations started last: %v", err)
	}
	if len(results) != 4 || !hasMore || cursor == "" || results[0].ReferenceNumber != "108" || results[1].ReferenceNumber != "209" {
		t.Fatalf("started-last conversation search returned results %+v, has_more %t, cursor %q", results, hasMore, cursor)
	}
	results, _, _, err = manager.Conversations(models.Query{Term: "108", Sort: models.SortStartedLast, Cursor: cursor, PageSize: 4}, scope)
	if err != nil {
		t.Fatalf("searching next started-last conversation page: %v", err)
	}
	if len(results) != 4 || results[0].ReferenceNumber != "206" {
		t.Fatalf("next started-last conversation page returned results %+v", results)
	}

	results, hasMore, cursor, err = manager.Conversations(models.Query{Term: "recent subject", PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching unsupported fields: %v", err)
	}
	if len(results) != 0 || hasMore || cursor != "" {
		t.Fatalf("subject matched: results %d, has_more %t, cursor %q", len(results), hasMore, cursor)
	}

	messages, hasMore, cursor, err := manager.Messages(models.Query{Term: "ordinary", PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching messages: %v", err)
	}
	if len(messages) != 10 || !hasMore || cursor == "" {
		t.Fatalf("message search returned results %+v, has_more %t, cursor %q", messages, hasMore, cursor)
	}
	if messages[0].Sender.LastName.Valid || messages[0].Contact.Email.Valid || messages[0].ConversationSubject.Valid || messages[0].Assignee.FirstName.Valid {
		t.Fatalf("nullable message fields = %+v", messages[0])
	}
	messages, hasMore, nextCursor, err = manager.Messages(models.Query{Term: "ordinary", Cursor: cursor, PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching next message page: %v", err)
	}
	if len(messages) != 1 || hasMore || nextCursor != "" {
		t.Fatalf("next message page returned %d results, has_more %t, cursor %q", len(messages), hasMore, nextCursor)
	}
	messages, hasMore, cursor, err = manager.Messages(models.Query{Term: "ordinary", Sort: models.SortOldest, PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching oldest messages: %v", err)
	}
	if len(messages) != 10 || !hasMore || cursor == "" || messages[0].TextContent != "ordinary message 0" {
		t.Fatalf("oldest message search returned results %+v, has_more %t, cursor %q", messages, hasMore, cursor)
	}
	messages, hasMore, nextCursor, err = manager.Messages(models.Query{Term: "ordinary", Sort: models.SortOldest, Cursor: cursor, PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching next oldest message page: %v", err)
	}
	if len(messages) != 1 || hasMore || nextCursor != "" || messages[0].TextContent != "ordinary message 10" {
		t.Fatalf("next oldest message page returned results %+v, has_more %t, cursor %q", messages, hasMore, nextCursor)
	}
	var conversationUUID, otherUUID string
	if err := db.Get(&conversationUUID, `SELECT uuid FROM conversations WHERE id = $1`, conversationID); err != nil {
		t.Fatalf("fetching conversation uuid: %v", err)
	}
	if err := db.Get(&otherUUID, `SELECT uuid FROM conversations WHERE id != $1 LIMIT 1`, conversationID); err != nil {
		t.Fatalf("fetching another conversation uuid: %v", err)
	}
	messages, hasMore, cursor, err = manager.Messages(models.Query{Term: "ordinary", ConversationUUID: conversationUUID, PageSize: 10}, scope)
	if err != nil {
		t.Fatalf("searching one conversation: %v", err)
	}
	if len(messages) != 10 || !hasMore || messages[0].ConversationUUID != conversationUUID {
		t.Fatalf("one-conversation search returned results %+v, has_more %t", messages, hasMore)
	}
	messages, hasMore, _, err = manager.Messages(models.Query{Term: "ordinary", ConversationUUID: conversationUUID, Cursor: cursor, PageSize: 10}, scope)
	if err != nil || len(messages) != 1 || hasMore {
		t.Fatalf("next one-conversation page returned %d results, has_more %t, error %v", len(messages), hasMore, err)
	}
	messages, _, _, err = manager.Messages(models.Query{Term: "ordinary", ConversationUUID: otherUUID, PageSize: 10}, scope)
	if err != nil || len(messages) != 0 {
		t.Fatalf("another conversation returned %d results, error %v", len(messages), err)
	}
	messages, _, _, err = manager.Messages(models.Query{Term: "ordinary", ConversationUUID: conversationUUID, PageSize: 10}, models.ReadScope{})
	if err != nil || len(messages) != 0 {
		t.Fatalf("one-conversation search without access returned %d results, error %v", len(messages), err)
	}
	if _, _, _, err := manager.Messages(models.Query{Term: "ordinary", ConversationUUID: "' OR 1=1", PageSize: 10}, scope); err == nil {
		t.Fatal("invalid conversation uuid was accepted")
	}
	if _, _, _, err := manager.Messages(models.Query{Term: "ordinary", Cursor: "invalid", PageSize: 10}, scope); err == nil {
		t.Fatal("invalid message cursor was accepted")
	}
	if _, _, _, err := manager.Messages(models.Query{Term: "ordinary", Sort: models.SortStartedFirst, PageSize: 10}, scope); err == nil {
		t.Fatal("conversation-only sort was accepted for messages")
	}

	for _, term := range []string{"%%%", "___", "%_%"} {
		results, hasMore, cursor, err = manager.Conversations(models.Query{Term: term, PageSize: 10}, scope)
		if err != nil {
			t.Fatalf("searching conversations for %q: %v", term, err)
		}
		if len(results) != 0 || hasMore || cursor != "" {
			t.Fatalf("conversation search for %q returned %d results, has_more %t, cursor %q", term, len(results), hasMore, cursor)
		}

		messages, hasMore, cursor, err = manager.Messages(models.Query{Term: term, PageSize: 10}, scope)
		if err != nil {
			t.Fatalf("searching messages for %q: %v", term, err)
		}
		if len(messages) != 0 || hasMore || cursor != "" {
			t.Fatalf("message search for %q returned %d results, has_more %t, cursor %q", term, len(messages), hasMore, cursor)
		}

		contacts, err := manager.Contacts(term, 10)
		if err != nil {
			t.Fatalf("searching contacts for %q: %v", term, err)
		}
		if len(contacts) != 0 {
			t.Fatalf("contact search for %q returned %d results", term, len(contacts))
		}
	}
}

func TestContactSearchMatchesName(t *testing.T) {
	db := testutil.NewDB(t, "search_contacts_name")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{
		DB:             db,
		Lo:             &lo,
		I18n:           testutil.NewI18n(t),
		FilterLocation: func() string { return "UTC" },
	})
	if err != nil {
		t.Fatalf("creating search manager: %v", err)
	}
	if _, err := db.Exec(`
		INSERT INTO users (type, email, first_name, last_name, phone_number, deleted_at) VALUES
		('contact', 'jane@example.com', 'Jane', 'Doe', NULL, NULL),
		('contact', 'other@example.com', 'Other', '', NULL, NULL),
		('contact', 'solo@example.com', 'Solo', NULL, NULL, NULL),
		('contact', NULL, 'Phoneonly', NULL, '9876543210', NULL),
		('contact', NULL, 'Nameonly', NULL, NULL, NULL),
		('contact', 'literal@example.com', 'Rate%_\value', NULL, NULL, NULL),
		('contact', 'deleted@example.com', 'Solo', NULL, NULL, now()),
		('agent', 'agent@example.com', 'Solo', NULL, NULL, NULL),
		('visitor', 'visitor@example.com', 'Solo', NULL, NULL, NULL)
	`); err != nil {
		t.Fatalf("inserting contacts: %v", err)
	}

	for term, want := range map[string]string{
		"jane": "Jane", "Jane Doe": "Jane", "doe": "Jane", "other": "Other",
		"solo": "Solo", "solo@": "Solo", "987654": "Phoneonly", "phoneonly": "Phoneonly",
		"nameonly": "Nameonly", `%_\`: `Rate%_\value`, "missing": "",
	} {
		t.Run(term, func(t *testing.T) {
			results, err := manager.Contacts(term, 10)
			if err != nil {
				t.Fatalf("searching contacts for %q: %v", term, err)
			}
			if want == "" {
				if len(results) != 0 {
					t.Fatalf("contact search for %q returned %+v, want no results", term, results)
				}
				return
			}
			if len(results) != 1 || results[0].FirstName != want {
				t.Fatalf("contact search for %q returned %+v, want only %s", term, results, want)
			}
			if want != "Jane" && results[0].LastName != "" {
				t.Fatalf("last name = %q, want empty string", results[0].LastName)
			}
		})
	}
}

func insertSearchConversation(t *testing.T, db *sqlx.DB, reference, email, firstName, lastName, subject string, lastMessageAt time.Time) (int, int) {
	t.Helper()

	var contactID int
	if err := db.Get(&contactID, `
		INSERT INTO users (type, email, first_name, last_name)
		VALUES ('contact', $1, $2, $3)
		RETURNING id
	`, email, firstName, lastName); err != nil {
		t.Fatalf("inserting contact: %v", err)
	}

	var conversationID int
	if err := db.Get(&conversationID, `
		INSERT INTO conversations (contact_id, inbox_id, status_id, reference_number, subject, last_message_at)
		VALUES (
			$1,
			(SELECT id FROM inboxes LIMIT 1),
			(SELECT id FROM conversation_statuses WHERE name = 'Open'),
			$2,
			$3,
			$4
		)
		RETURNING id
	`, contactID, reference, subject, lastMessageAt); err != nil {
		t.Fatalf("inserting conversation: %v", err)
	}
	return conversationID, contactID
}

// WhatsApp customers have a name and a number, rarely an e-mail.
func TestSearchByNameAndPhone(t *testing.T) {
	db := testutil.NewDB(t, "search_name_phone")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t), FilterLocation: func() string { return "UTC" }})
	if err != nil {
		t.Fatal(err)
	}
	db.MustExec(`INSERT INTO inboxes (name, channel) VALUES ('WhatsApp', 'whatsapp')`)
	now := time.Now()
	_, joao := insertSearchConversation(t, db, "301", "a@example.com", "João", "Conceição", "", now)
	_, maria := insertSearchConversation(t, db, "302", "b@example.com", "Maria", "Souza", "", now)
	_, group := insertSearchConversation(t, db, "303", "c@example.com", "Sem Número", "", "", now)
	db.MustExec(`UPDATE users SET phone_number = '(11) 98765-4321' WHERE id = $1`, joao)
	db.MustExec(`UPDATE users SET phone_number = '552133334444' WHERE id = $1`, maria)
	db.MustExec(`INSERT INTO contact_channel_identities (contact_id, channel, identifier) VALUES ($1, 'whatsapp', '554188887777')`, group)

	scope := models.ReadScope{Read: true, ReadAll: true}
	for term, want := range map[string]string{
		"joao conceicao":    "301",
		"JOÃO":              "301",
		"11 98765-4321":     "301",
		"98765":             "301",
		"souza":             "302",
		"+55 21 3333-4444":  "302",
		"41 98888-7777":     "303",
		"8888-7777":         "303",
		"333":               "",
		"joão que não tem":  "",
		"55 11 90000-00000": "",
	} {
		t.Run(term, func(t *testing.T) {
			conversations, _, _, err := manager.Conversations(models.Query{Term: term}, scope)
			if err != nil {
				t.Fatal(err)
			}
			got := ""
			for _, conversation := range conversations {
				got += conversation.ReferenceNumber
			}
			if got != want {
				t.Fatalf("conversations = %q, want %q", got, want)
			}
		})
	}
	for term, want := range map[string]string{"conceicao": "João", "98765-4321": "João", "2133334444": "Maria", "333": ""} {
		contacts, err := manager.Contacts(term, 10)
		if err != nil {
			t.Fatal(err)
		}
		got := ""
		for _, contact := range contacts {
			got += contact.FirstName
		}
		if got != want {
			t.Fatalf("contacts for %q = %q, want %q", term, got, want)
		}
	}
}

// A message is found with or without its accents, and says how far it got, for the ticks of the list.
func TestSearchMessages(t *testing.T) {
	db := testutil.NewDB(t, "search_messages")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t), FilterLocation: func() string { return "UTC" }})
	if err != nil {
		t.Fatal(err)
	}
	db.MustExec(`INSERT INTO inboxes (name, channel) VALUES ('WhatsApp', 'whatsapp')`)
	now := time.Now()
	conversation, contact := insertSearchConversation(t, db, "401", "a@example.com", "Ana", "Lima", "", now)
	db.MustExec(`UPDATE conversations SET contact_last_seen_at = NOW() WHERE id = $1`, conversation)
	far := strings.Repeat("Prazo é prazo. ", 20) + "A AUDIÊNCIA é amanhã."
	db.MustExec(`INSERT INTO conversation_messages (type, status, conversation_id, text_content, sender_id, sender_type, created_at, meta) VALUES
		('incoming', 'received', $1, 'Não recebi a intimação', $2, 'contact', NOW() - INTERVAL '2 minutes', '{}'),
		('outgoing', 'sent', $1, $3, $2, 'agent', NOW() - INTERVAL '1 minute', '{"provider_status": "read"}'),
		('activity', 'sent', $1, 'Intimação marcada', $2, 'agent', NOW(), '{}')`, conversation, contact, far)

	scope := models.ReadScope{Read: true, ReadAll: true}
	for _, term := range []string{"nao recebi", "NÃO RECEBI", "intimacao", "Intimação"} {
		found, _, _, err := manager.Messages(models.Query{Term: term}, scope)
		if err != nil {
			t.Fatal(err)
		}
		if len(found) != 1 || found[0].Snippet.String != "Não recebi a intimação" || found[0].Status != "received" || found[0].ProviderStatus != "" {
			t.Fatalf("messages for %q = %+v", term, found)
		}
	}
	found, _, _, err := manager.Messages(models.Query{Term: "audiencia"}, scope)
	if err != nil {
		t.Fatal(err)
	}
	if len(found) != 1 || !found[0].ContactLastSeenAt.Valid || found[0].Status != "sent" || found[0].ProviderStatus != "read" {
		t.Fatalf("messages = %+v", found)
	}
	if snippet := found[0].Snippet.String; !strings.HasPrefix(snippet, "…") || !strings.HasSuffix(snippet, "A AUDIÊNCIA é amanhã.") {
		t.Fatalf("snippet = %q, want the text around the match", snippet)
	}
	if found, _, _, err := manager.Messages(models.Query{Term: "100%"}, scope); err != nil || len(found) != 0 {
		t.Fatalf("messages for a sign = %+v, %v", found, err)
	}
}

func TestConversationSearchFiltersBeforePagination(t *testing.T) {
	db := testutil.NewDB(t, "search_filtered_pagination")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{
		DB: db, Lo: &lo, I18n: testutil.NewI18n(t),
		FilterLocation: func() string { return "UTC" },
		FilterFields:   dbutil.AllowedFields{"conversation_statuses": {"name"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO inboxes (name, channel) VALUES ('Inbox', 'email')`); err != nil {
		t.Fatal(err)
	}
	var actor int
	if err := db.Get(&actor, `INSERT INTO users (type, first_name, last_name) VALUES ('agent', 'Agent', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	for n := range 4 {
		id, _ := insertSearchConversation(t, db, fmt.Sprint(n+100), fmt.Sprintf("contact%d@example.com", n), "Contact", "", "Subject", start.Add(time.Duration(n)*time.Hour))
		if n < 2 {
			if _, err := db.Exec(`UPDATE conversations SET assigned_user_id = $1 WHERE id = $2`, actor, id); err != nil {
				t.Fatal(err)
			}
		}
		if n > 0 {
			if _, err := db.Exec(`UPDATE conversations SET status_id = (SELECT id FROM conversation_statuses WHERE name = 'Closed') WHERE id = $1`, id); err != nil {
				t.Fatal(err)
			}
		}
	}
	scope := models.ReadScope{UserID: actor, Read: true, ReadAssigned: true}
	query := models.Query{Term: "example.com", PageSize: 1}
	rows, more, cursor, err := manager.Conversations(query, scope)
	if err != nil || len(rows) != 1 || rows[0].ReferenceNumber != "101" || !more || cursor == "" {
		t.Fatalf("first accessible page = %+v more=%t cursor=%s err=%v", rows, more, cursor, err)
	}
	query.Cursor = cursor
	rows, more, cursor, err = manager.Conversations(query, scope)
	if err != nil || len(rows) != 1 || rows[0].ReferenceNumber != "100" || more || cursor != "" {
		t.Fatalf("last accessible page = %+v more=%t cursor=%s err=%v", rows, more, cursor, err)
	}
	query.Cursor = ""
	query.Filters = `[{"model":"conversation_statuses","field":"name","operator":"equals","value":"Open"}]`
	rows, more, cursor, err = manager.Conversations(query, scope)
	if err != nil || len(rows) != 1 || rows[0].ReferenceNumber != "100" || more || cursor != "" {
		t.Fatalf("filtered page = %+v more=%t cursor=%s err=%v", rows, more, cursor, err)
	}
	scope.Read = false
	rows, more, cursor, err = manager.Conversations(query, scope)
	if err != nil || len(rows) != 0 || more || cursor != "" {
		t.Fatalf("results without permission = %+v more=%t cursor=%s err=%v", rows, more, cursor, err)
	}
}

func TestWhatsAppContacts(t *testing.T) {
	db := testutil.NewDB(t, "search_whatsapp_contacts")
	lo := logf.New(logf.Opts{})
	manager, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t), FilterLocation: func() string { return "UTC" }})
	if err != nil {
		t.Fatalf("creating search manager: %v", err)
	}
	if _, err := db.Exec(`
		INSERT INTO users (type, email, first_name, last_name, phone_number, phone_number_country_code, deleted_at) VALUES
		('contact', NULL, 'Zuleica', NULL, NULL, NULL, NULL),
		('contact', NULL, 'Ângela', 'Conceição', NULL, NULL, NULL),
		('contact', NULL, 'bruno', NULL, '41988887777', 'BR', NULL),
		('contact', NULL, '+55 41 7777 6666', NULL, NULL, NULL, NULL),
		('contact', 'sem@example.com', 'Sem Telefone', NULL, NULL, NULL, NULL),
		('contact', NULL, 'Apagada', NULL, '554100000000', NULL, now()),
		('visitor', 'v@example.com', 'Visitante', NULL, '554100000001', NULL, NULL)`); err != nil {
		t.Fatalf("inserting contacts: %v", err)
	}
	if _, err := db.Exec(`
		INSERT INTO contact_channel_identities (contact_id, channel, identifier)
		SELECT id, 'whatsapp', CASE first_name WHEN 'Zuleica' THEN '554199990000' WHEN 'Ângela' THEN '554188880000' ELSE '554177776666' END
		FROM users WHERE first_name IN ('Zuleica', 'Ângela', '+55 41 7777 6666')`); err != nil {
		t.Fatalf("inserting identities: %v", err)
	}
	names := func(term string, limit, offset int) ([]string, bool) {
		t.Helper()
		rows, more, err := manager.WhatsAppContacts(term, limit, offset)
		if err != nil {
			t.Fatalf("contacts for %q: %v", term, err)
		}
		out := []string{}
		for _, r := range rows {
			out = append(out, r.FirstName)
		}
		return out, more
	}

	all, more := names("", 10, 0)
	if len(all) != 4 || more || all[3] != "+55 41 7777 6666" {
		t.Fatalf("everyone = %v, more %v", all, more)
	}
	if page, more := names("", 3, 0); len(page) != 3 || !more {
		t.Fatalf("first page = %v, more %v", page, more)
	}
	if page, more := names("", 3, 3); len(page) != 1 || more {
		t.Fatalf("second page = %v, more %v", page, more)
	}
	for term, want := range map[string]string{
		"angela conc":        "Ângela",
		"BRUNO":              "bruno",
		"(41) 99999-0000":    "Zuleica", // typed with the ninth digit, stored without it
		"+55 41 9 9999-0000": "Zuleica",
		"4188887777":         "bruno", // and the other way around
		"99990000":           "Zuleica",
		"%":                  "",
		"sem telefone":       "",
	} {
		got, _ := names(term, 10, 0)
		if (want == "" && len(got) != 0) || (want != "" && (len(got) != 1 || got[0] != want)) {
			t.Errorf("contacts for %q = %v, want %q", term, got, want)
		}
	}
}
