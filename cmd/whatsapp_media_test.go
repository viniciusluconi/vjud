package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	notifier "github.com/abhinavxd/libredesk/internal/notification"
	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	tmpl "github.com/abhinavxd/libredesk/internal/template"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeMeta hands over the files of WhatsApp messages, and takes the messages sent. A file with a status of its own is refused with it.
type fakeMeta struct {
	mu    sync.Mutex
	files map[string]metaFile
	asked int
	sent  []map[string]any
	// silent drops the connection once the message has arrived, after what taken does with its UUID.
	silent bool
	taken  func(uuid string)
}

type metaFile struct {
	status     int
	mime, body string
	size       int
}

func (f *fakeMeta) set(id string, file metaFile) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.files[id] = file
}

func (f *fakeMeta) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if strings.HasSuffix(r.URL.Path, "/messages") {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		f.sent = append(f.sent, body)
		if f.silent {
			if f.taken != nil {
				f.taken(body["biz_opaque_callback_data"].(string))
			}
			conn, _, _ := w.(http.Hijacker).Hijack()
			_ = conn.Close()
			return
		}
		fmt.Fprintf(w, `{"messages":[{"id":"wamid.out%d"}]}`, len(f.sent))
		return
	}
	f.asked++
	id := r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]
	file := f.files[id]
	if file.status != 0 {
		w.WriteHeader(file.status)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/file/") {
		_, _ = w.Write([]byte(file.body))
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"url": "http://" + r.Host + "/file/" + id, "mime_type": file.mime, "file_size": max(file.size, len(file.body))})
}

// whatsAppTest is the panel with a WhatsApp inbox whose Meta is a fake.
type whatsAppTest struct {
	*junoTest
	meta  *fakeMeta
	inbox int
	n     int
}

func newWhatsAppTest(t *testing.T) *whatsAppTest {
	t.Helper()
	delay := whatsAppMediaRetryDelay
	whatsAppMediaRetryDelay = time.Millisecond
	t.Cleanup(func() { whatsAppMediaRetryDelay = delay })
	e := &whatsAppTest{junoTest: newJunoTest(t), meta: &fakeMeta{files: map[string]metaFile{}}}
	server := httptest.NewServer(e.meta)
	t.Cleanup(server.Close)
	e.whatsappClient = whatsapp.New(e.lo)
	e.whatsappClient.SetBaseURL(server.URL)
	e.inbox = e.id(`SELECT id FROM inboxes WHERE channel = 'whatsapp'`)
	e.id(`INSERT INTO users (type, email, first_name, last_name, enabled) VALUES ('agent', 'System', 'System', '', true) RETURNING id`)
	templates, err := tmpl.New(e.lo, e.db, nil, nil, nil, e.i18n)
	require.NoError(t, err)
	e.conversation = initConversations(e.i18n, e.sla, e.status, e.priority, e.wsHub, e.db, e.App.inbox, e.user, e.team, e.media, e.setting, e.csat, e.automation, templates, e.webhook,
		notifier.NewDispatcher(notifier.DispatcherOpts{Prefs: noNotifications{}}))
	e.automation.SetConversationStore(e.conversation)
	return e
}

type noNotifications struct{}

func (noNotifications) EnabledChannels([]int, nmodels.NotificationType) (map[int][]nmodels.NotificationChannel, error) {
	return nil, nil
}

func (e *whatsAppTest) message(from string, m whatsapp.ParsedMessage) whatsapp.ParsedMessage {
	e.n++
	m.ID, m.From, m.Timestamp = fmt.Sprintf("wamid.in%d", e.n), from, time.Now()
	return m
}

type storedMessage struct {
	Content     string          `db:"content"`
	TextContent string          `db:"text_content"`
	Meta        json.RawMessage `db:"meta"`
	Files       int             `db:"files"`
	LastMessage string          `db:"last_message"`
}

// stored returns the only message kept with the WhatsApp ID.
func (e *whatsAppTest) stored(id string) (storedMessage, *cmodels.MissingMedia) {
	e.t.Helper()
	var rows []storedMessage
	require.NoError(e.t, e.db.Select(&rows, `SELECT m.content, m.text_content, m.meta, c.last_message,
		(SELECT COUNT(*) FROM media WHERE model_type = 'messages' AND model_id = m.id) AS files
		FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.source_id = $1`, id))
	require.Len(e.t, rows, 1)
	msg := cmodels.Message{Meta: rows[0].Meta}
	return rows[0], msg.MissingMedia()
}

// The customer stops waiting when the office answers on the phone too.
func TestWhatsAppAnsweredOnThePhone(t *testing.T) {
	e := newWhatsAppTest(t)
	waiting := func() (since, firstReply bool) {
		require.NoError(t, e.db.QueryRow(`SELECT c.waiting_since IS NOT NULL, c.first_reply_at IS NOT NULL FROM conversations c
			JOIN contact_channel_identities i ON i.contact_id = c.contact_id WHERE i.identifier = '5545977776666'`).Scan(&since, &firstReply))
		return since, firstReply
	}
	received := e.message("5545977776666", whatsapp.ParsedMessage{Type: "text", Text: "Bom dia"})
	require.NoError(t, ingestWhatsAppMessage(t.Context(), e.App, e.inbox, received))
	since, replied := waiting()
	assert.True(t, since)
	assert.False(t, replied)

	typed := e.message("5545977776666", whatsapp.ParsedMessage{Type: "text", Text: "Bom dia, tudo bem?", Outgoing: true, Source: whatsapp.MessageSourceEcho})
	require.NoError(t, ingestWhatsAppCopy(t.Context(), e.App, e.inbox, typed))
	since, replied = waiting()
	assert.False(t, since)
	assert.True(t, replied)
}

// A file the app cannot keep leaves a notice, and one that fails to download never holds the message back.
func TestWhatsAppMissingMedia(t *testing.T) {
	e := newWhatsAppTest(t)
	notice := e.i18n.T("conversation.whatsapp.missingMediaPreview")
	ingest := func(m whatsapp.ParsedMessage) error { return ingestWhatsAppMessage(t.Context(), e.App, e.inbox, m) }

	t.Run("too large", func(t *testing.T) {
		e.meta.set("BIG", metaFile{mime: "application/pdf", size: 104 << 20})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "document", MediaID: "BIG", Filename: "contrato.pdf"})
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Equal(t, notice, got.Content)
		assert.Equal(t, notice, got.LastMessage)
		assert.Equal(t, &cmodels.MissingMedia{Type: "document", Filename: "contrato.pdf", Size: 104 << 20, Reason: cmodels.MissingMediaTooLarge, Notice: true}, missing)
		quote := e.conversation.ReplyRefForSourceID(m.ID)
		assert.Equal(t, []string{"", "document", "contrato.pdf"}, []string{quote.Text, quote.Media, quote.FileName}, "the notice is not the contact's words")
	})

	t.Run("gone, with a caption", func(t *testing.T) {
		e.meta.set("GONE", metaFile{status: http.StatusNotFound})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "image", MediaID: "GONE", Caption: "o comprovante"})
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Equal(t, "o comprovante", got.Content)
		assert.Equal(t, &cmodels.MissingMedia{Type: "image", Reason: cmodels.MissingMediaUnavailable}, missing)
		quote := e.conversation.ReplyRefForSourceID(m.ID)
		assert.Equal(t, []string{"o comprovante", "image", ""}, []string{quote.Text, quote.Media, quote.FileName})
	})

	t.Run("a failing download is tried again and joins the message", func(t *testing.T) {
		e.meta.set("SLOW", metaFile{status: http.StatusInternalServerError})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "document", MediaID: "SLOW", Filename: "laudo.pdf"})
		for range 2 {
			require.Error(t, ingest(m), "the queue has to try again")
			got, missing := e.stored(m.ID)
			assert.Equal(t, notice, got.Content)
			assert.Equal(t, notice, got.LastMessage)
			require.NotNil(t, missing)
			assert.Equal(t, cmodels.MissingMediaPending, missing.Reason)
			assert.WithinDuration(t, time.Now(), missing.Since, time.Minute)
		}
		e.meta.set("SLOW", metaFile{mime: "application/pdf", body: "%PDF-1.4"})
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Empty(t, got.Content+got.TextContent)
		assert.Equal(t, e.i18n.T("globals.terms.file"), got.LastMessage)

		asked := e.meta.asked
		require.NoError(t, ingest(m))
		assert.Equal(t, asked, e.meta.asked, "a file the message has is not downloaded again")
	})

	t.Run("the caption and a newer message stay", func(t *testing.T) {
		e.meta.set("LATE", metaFile{status: http.StatusServiceUnavailable})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "image", MediaID: "LATE", Caption: "a placa"})
		require.Error(t, ingest(m))
		require.NoError(t, ingest(e.message("554599990000", whatsapp.ParsedMessage{Type: "text", Text: "Recebeu?"})))
		e.meta.set("LATE", metaFile{mime: "image/jpeg", body: "jpeg"})
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Equal(t, "a placa", got.Content)
		assert.Equal(t, "Recebeu?", got.LastMessage)
	})

	t.Run("gives up in time to say so", func(t *testing.T) {
		require.Less(t, whatsAppMediaGiveUp, 40*whatsAppReclaimMinIdle, "the queue drops a delivery after 50 attempts")
		e.meta.set("DEAD", metaFile{status: http.StatusBadGateway})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "audio", MediaID: "DEAD"})
		require.Error(t, ingest(m))
		e.db.MustExec(`UPDATE conversation_messages SET meta = jsonb_set(meta, '{wa_media_missing,since}', to_jsonb(now() - interval '7 hours')) WHERE source_id = $1`, m.ID)
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Equal(t, notice, got.Content)
		assert.Equal(t, &cmodels.MissingMedia{Type: "audio", Reason: cmodels.MissingMediaUnavailable, Notice: true}, missing)
	})

	t.Run("a deleted message waits for nothing", func(t *testing.T) {
		e.meta.set("DELETED", metaFile{status: http.StatusBadGateway})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "image", MediaID: "DELETED"})
		require.Error(t, ingest(m))
		require.NoError(t, e.conversation.RevokeWhatsAppMessage(m.ID, cmodels.MessageIncoming, time.Now()))
		require.NoError(t, ingest(m))
		quote := e.conversation.ReplyRefForSourceID(m.ID)
		assert.True(t, quote.Deleted)
		assert.Empty(t, quote.Text+quote.Media)
	})

	t.Run("a copy from the phone", func(t *testing.T) {
		e.meta.set("COPY", metaFile{status: http.StatusInternalServerError})
		m := e.message("554599990000", whatsapp.ParsedMessage{Type: "document", MediaID: "COPY", Filename: "recibo.pdf", Outgoing: true, Source: whatsapp.MessageSourceEcho})
		require.Error(t, ingestWhatsAppCopy(t.Context(), e.App, e.inbox, m))
		_, missing := e.stored(m.ID)
		require.NotNil(t, missing)
		e.meta.set("COPY", metaFile{mime: "application/pdf", body: "%PDF-1.4"})
		require.NoError(t, ingestWhatsAppCopy(t.Context(), e.App, e.inbox, m))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Contains(t, string(got.Meta), `"wa_business_app"`)
	})
}

// The history sync says which messages had a file, and the recent ones get theirs later.
func TestWhatsAppHistoryMedia(t *testing.T) {
	e := newWhatsAppTest(t)
	notice := e.i18n.T("conversation.whatsapp.missingMediaPreview")
	ingest := func(m whatsapp.ParsedMessage) error { return ingestWhatsAppCopy(t.Context(), e.App, e.inbox, m) }
	placeholder := func(from string, age time.Duration, outgoing bool) whatsapp.ParsedMessage {
		t.Helper()
		m := e.message(from, whatsapp.ParsedMessage{Type: whatsapp.MessageTypeMediaPlaceholder, Outgoing: outgoing, Source: whatsapp.MessageSourceHistory})
		m.Timestamp = time.Now().Add(-age)
		require.NoError(t, ingest(m))
		return m
	}
	file := func(m whatsapp.ParsedMessage, kind, media string) whatsapp.ParsedMessage {
		m.Type, m.MediaID = kind, media
		return m
	}
	const day = 24 * time.Hour

	t.Run("a recent one waits, and its file and caption join it", func(t *testing.T) {
		m := placeholder("554596660001", 2*day, false)
		got, missing := e.stored(m.ID)
		assert.Equal(t, notice, got.Content)
		assert.NotContains(t, string(got.Meta), "wa_unsupported")
		assert.Equal(t, &cmodels.MissingMedia{Type: cmodels.MissingMediaUnknownType, Reason: cmodels.MissingMediaPending, Notice: true}, missing)

		e.meta.set("H1", metaFile{mime: "image/jpeg", body: "jpeg"})
		m = file(m, "image", "H1")
		m.Caption = "a placa"
		require.NoError(t, ingest(m))
		got, missing = e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Equal(t, []string{"a placa", "a placa", "a placa"}, []string{got.Content, got.TextContent, got.LastMessage})
	})

	t.Run("one the office sent, whose notice names no contact", func(t *testing.T) {
		m := placeholder("554596660002", day, true)
		e.meta.set("H2", metaFile{mime: "application/pdf", body: "%PDF-1.4"})
		m = file(m, "document", "H2")
		m.From, m.Filename = "", "laudo.pdf"
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Empty(t, got.Content)

		unknown := e.message("", whatsapp.ParsedMessage{Type: "document", MediaID: "H2", Outgoing: true, Source: whatsapp.MessageSourceHistory})
		require.NoError(t, ingest(unknown))
		assert.Equal(t, 0, e.id(`SELECT COUNT(*) FROM conversation_messages WHERE source_id = $1`, unknown.ID))
	})

	t.Run("an old one is not waited for, but takes a file that comes", func(t *testing.T) {
		m := placeholder("554596660003", 60*day, false)
		_, missing := e.stored(m.ID)
		assert.Equal(t, &cmodels.MissingMedia{Type: cmodels.MissingMediaUnknownType, Reason: cmodels.MissingMediaUnavailable, Notice: true}, missing)
		e.meta.set("H3", metaFile{mime: "image/jpeg", body: "jpeg"})
		require.NoError(t, ingest(file(m, "image", "H3")))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
	})

	t.Run("a first download that fails is tried again", func(t *testing.T) {
		m := placeholder("554596660004", day, false)
		e.meta.set("H4", metaFile{status: http.StatusServiceUnavailable})
		m = file(m, "video", "H4")
		m.Caption = "a obra"
		require.Error(t, ingest(m), "the queue has to try again")
		got, missing := e.stored(m.ID)
		assert.Equal(t, "a obra", got.Content)
		require.NotNil(t, missing)
		assert.Equal(t, []string{"video", cmodels.MissingMediaPending}, []string{missing.Type, missing.Reason})
		assert.WithinDuration(t, time.Now(), missing.Since, time.Minute)
		e.meta.set("H4", metaFile{mime: "video/mp4", body: "mp4"})
		require.NoError(t, ingest(m))
		got, missing = e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
		assert.Equal(t, "a obra", got.Content)
	})

	t.Run("the file may come before its chunk", func(t *testing.T) {
		e.meta.set("H5", metaFile{mime: "image/jpeg", body: "jpeg"})
		m := e.message("554596660005", whatsapp.ParsedMessage{Type: "image", MediaID: "H5", Source: whatsapp.MessageSourceHistory})
		require.NoError(t, ingest(m))
		m.Type, m.MediaID = whatsapp.MessageTypeMediaPlaceholder, ""
		require.NoError(t, ingest(m))
		got, missing := e.stored(m.ID)
		assert.Nil(t, missing)
		assert.Equal(t, 1, got.Files)
	})
}

// Someone with a username may hide the number. They are one contact, whichever of the two comes.
func TestWhatsAppHiddenNumber(t *testing.T) {
	e := newWhatsAppTest(t)
	write := func(number, userID string) int {
		t.Helper()
		m := e.message(number, whatsapp.ParsedMessage{Type: "text", Text: "Oi", ContactUserID: userID, ContactName: "Bruna Reis"})
		require.NoError(t, ingestWhatsAppMessage(t.Context(), e.App, e.inbox, m))
		return e.id(`SELECT sender_id FROM conversation_messages WHERE source_id = $1`, m.ID)
	}
	address := func(contact int) string {
		t.Helper()
		id, err := e.user.GetChannelIdentity(contact, "whatsapp")
		require.NoError(t, err)
		return id
	}
	reply := func(contact int) (string, error) {
		t.Helper()
		var conversation string
		require.NoError(t, e.db.Get(&conversation, `SELECT uuid FROM conversations WHERE contact_id = $1`, contact))
		msg, err := e.conversation.QueueReply(nil, e.inbox, e.agent, contact, conversation, "Olá", nil, nil, nil, "", map[string]any{})
		var meta struct {
			WhatsApp struct {
				ToPhone string `json:"to_phone"`
			} `json:"whatsapp"`
		}
		_ = json.Unmarshal(msg.Meta, &meta)
		return meta.WhatsApp.ToPhone, err
	}

	bruna := write("", "BR.1")
	assert.Equal(t, "BR.1", address(bruna))
	to, err := reply(bruna)
	require.NoError(t, err)
	assert.Equal(t, "BR.1", to)
	shown, err := e.user.GetChannelIdentities(bruna)
	require.NoError(t, err)
	assert.Empty(t, shown, "a user ID is not a number to show")

	// Outside the 24 hours the linked device cannot reach them either.
	e.conversation.SetWhatsAppLinkedDevices(&fakeWhatsApp{verdict: linked.Verdict{Allowed: true}})
	e.db.MustExec(`UPDATE conversations SET last_inbound_at = now() - interval '2 days' WHERE contact_id = $1`, bruna)
	_, err = reply(bruna)
	assert.EqualError(t, err, e.i18n.T("conversation.whatsapp.error.windowClosed"))

	// The number shows up, then hides again.
	assert.Equal(t, bruna, write("554577770000", "BR.1"))
	assert.Equal(t, "554577770000", address(bruna))
	assert.Equal(t, bruna, write("", "BR.1"))
	assert.Equal(t, "554577770000", address(bruna))

	// The office had saved the number before knowing whose the user ID was: the number's contact takes both.
	hidden := write("", "BR.2")
	known := write("554577771111", "")
	require.NotEqual(t, hidden, known)
	assert.Equal(t, known, write("554577771111", "BR.2"))
	assert.Equal(t, known, write("", "BR.2"))

	event := func(m whatsapp.ParsedMessage) {
		t.Helper()
		m.ID, m.Type = "wamid.system", "system"
		require.NoError(t, ingestWhatsAppMessage(t.Context(), e.App, e.inbox, m))
	}
	event(whatsapp.ParsedMessage{From: "554577770000", SystemType: "user_changed_number", SystemNewWAID: "554577772222", SystemPreviousUserID: "BR.1", SystemNewUserID: "BR.11"})
	assert.Equal(t, "554577772222", address(bruna))
	assert.Equal(t, bruna, write("", "BR.11"))
	// To a hidden number: the old one no longer reaches them.
	event(whatsapp.ParsedMessage{ContactUserID: "BR.12", SystemType: "user_changed_user_id", SystemPreviousUserID: "BR.11", SystemNewUserID: "BR.12"})
	assert.Equal(t, "BR.12", address(bruna))
	assert.Equal(t, bruna, write("", "BR.12"))

	// A contact the phone's address book names by user ID.
	require.NoError(t, applyWhatsAppContactSync(e.App, whatsapp.ParsedContactSync{Action: "add", UserID: "BR.3", FullName: "Davi Luz"}))
	davi, err := e.user.GetContactIDByChannelIdentity("whatsapp", "BR.3")
	require.NoError(t, err)
	assert.Equal(t, davi, write("", "BR.3"))
}
