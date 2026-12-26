package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/crypto"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeDevice is a linked device. err is what its next sends come to.
type fakeDevice struct {
	fakeWhatsApp
	mu   sync.Mutex
	err  error
	sent []string
	// left are the messages it sent without an answer.
	left map[string]bool
}

func (f *fakeDevice) MessageID(_ int, uuid string) (string, error) { return "3EB0" + uuid[:8], nil }
func (f *fakeDevice) Unconfirmed(uuid string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.left[uuid]
}
func (f *fakeDevice) SendText(_ context.Context, _ int, id, uuid, _, _ string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, id)
	f.left[uuid] = f.err != nil
	return f.err
}
func (f *fakeDevice) SendMedia(context.Context, int, string, string, string, linked.Media) error {
	return fmt.Errorf("not expected")
}

type sentMessage struct {
	Status    string          `db:"status"`
	SourceID  string          `db:"source_id"`
	Meta      json.RawMessage `db:"meta"`
	RepliedAt *time.Time      `db:"last_reply_at"`
	// Replied tells that the conversation already counts this message as its last reply.
	Replied bool `db:"replied"`
}

func (m sentMessage) reason() string {
	var meta struct {
		Reason string `json:"provider_failure_reason"`
	}
	_ = json.Unmarshal(m.Meta, &meta)
	return meta.Reason
}

func (e *whatsAppTest) out(uuid string) (m sentMessage) {
	e.t.Helper()
	require.NoError(e.t, e.db.Get(&m, `SELECT m.status, COALESCE(m.source_id, '') AS source_id, m.meta, c.last_reply_at,
		COALESCE(c.last_reply_at >= m.updated_at, false) AS replied
		FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.uuid = $1`, uuid))
	return m
}

// settled waits for the message to leave the queue and for what follows a sent one.
func (e *whatsAppTest) settled(uuid string) (m sentMessage) {
	e.t.Helper()
	require.Eventually(e.t, func() bool {
		m = e.out(uuid)
		return m.Status == cmodels.MessageStatusFailed || m.Status == cmodels.MessageStatusSent && m.Replied
	}, 5*time.Second, 10*time.Millisecond)
	return m
}

func (e *whatsAppTest) posts() []map[string]any {
	e.meta.mu.Lock()
	defer e.meta.mu.Unlock()
	return e.meta.sent
}

func (e *whatsAppTest) silent(on bool) {
	e.meta.mu.Lock()
	defer e.meta.mu.Unlock()
	e.meta.silent = on
}

// A message reaches the contact once, whatever happens to the answer, to the app or to the database meanwhile.
func TestWhatsAppSendsOnce(t *testing.T) {
	e := newWhatsAppTest(t)
	token, err := crypto.Encrypt("token", testEncryptionKey)
	require.NoError(t, err)
	e.db.MustExec(`UPDATE inboxes SET config = jsonb_build_object('phone_number_id', 'PN1', 'access_token', $2::text) WHERE id = $1`, e.inbox, token)
	device := &fakeDevice{fakeWhatsApp: fakeWhatsApp{verdict: linked.Verdict{Allowed: true}}, left: map[string]bool{}}
	e.conversation.SetWhatsAppLinkedDevices(device)
	ctx, stop := context.WithCancel(t.Context())
	startInboxes(ctx, e.App.inbox, e.conversation, e.user, e.conversation.SignAvatarURL, e.whatsappClient, e.conversation, device, nil)

	contact := e.id(`SELECT contact_id FROM conversations WHERE reference_number = '901'`)
	reply := func() string {
		t.Helper()
		msg, err := e.conversation.QueueReply(nil, e.inbox, e.agent, contact, e.ids["901"], "Bom dia", nil, nil, nil, "", map[string]any{})
		require.NoError(t, err)
		return msg.UUID
	}
	window := func(open bool) {
		e.db.MustExec(`UPDATE conversations SET last_inbound_at = now() - $2::interval, last_reply_at = NULL WHERE contact_id = $1`, contact, map[bool]string{true: "1 hour", false: "2 days"}[open])
	}
	retry := func(uuid string) (int, json.RawMessage) {
		t.Helper()
		return e.request(e.agent, "PUT", "/conversations/"+e.ids["901"]+"/messages/"+uuid+"/retry", nil)
	}
	unconfirmed := e.i18n.T("conversation.whatsapp.error.sendUnconfirmed")
	status := func(id, uuid, st string) error {
		return applyWhatsAppStatus(e.App, whatsapp.ParsedStatus{MessageID: id, MessageUUID: uuid, Status: st, Timestamp: time.Now()})
	}

	// Left by the version that stopped: one Meta had answered, one it may have taken, one the device was sending.
	window(true)
	answered, begun, onDevice := reply(), reply(), reply()
	e.db.MustExec(`UPDATE conversation_messages SET source_id = 'wamid.before' WHERE uuid = $1`, answered)
	e.db.MustExec(`UPDATE conversation_messages SET meta = meta || '{"wa_send_started_at": "2026-12-25T10:00:00Z"}' WHERE uuid IN ($1, $2)`, begun, onDevice)
	e.db.MustExec(`UPDATE conversation_messages SET meta = jsonb_set(meta, '{whatsapp,via_linked_device}', 'true') WHERE uuid = $1`, onDevice)
	go e.conversation.Run(ctx, 1, 2, 5*time.Millisecond)
	t.Cleanup(func() { stop(); e.conversation.Close() })

	assert.Equal(t, cmodels.MessageStatusSent, e.settled(answered).Status)
	if got := e.settled(begun); assert.Equal(t, cmodels.MessageStatusFailed, got.Status) {
		assert.Equal(t, unconfirmed, got.reason())
	}
	assert.Equal(t, cmodels.MessageStatusSent, e.settled(onDevice).Status)
	assert.Len(t, device.sent, 1)
	assert.Empty(t, e.posts())

	t.Run("an answer in time", func(t *testing.T) {
		uuid := reply()
		got := e.settled(uuid)
		assert.Equal(t, cmodels.MessageStatusSent, got.Status, got.reason())
		assert.Equal(t, "wamid.out1", got.SourceID)
		assert.Equal(t, uuid, e.posts()[0]["biz_opaque_callback_data"])
	})

	t.Run("no answer, and a status that tells", func(t *testing.T) {
		window(true)
		e.silent(true)
		uuid := reply()
		got := e.settled(uuid)
		e.silent(false)
		assert.Equal(t, cmodels.MessageStatusFailed, got.Status)
		assert.Equal(t, unconfirmed, got.reason())
		assert.Nil(t, got.RepliedAt)
		assert.Len(t, e.posts(), 2, "not sent again by itself")

		require.Error(t, status("wamid.other", "not-a-uuid", "sent"))
		require.Error(t, status("wamid.late", uuid, "failed"))
		require.NoError(t, status("wamid.late", uuid, "delivered"))
		got = e.out(uuid)
		assert.Equal(t, cmodels.MessageStatusSent, got.Status)
		assert.Equal(t, "wamid.late", got.SourceID)
		assert.Empty(t, got.reason())
		assert.Contains(t, string(got.Meta), `"provider_status": "delivered"`)
		assert.NotNil(t, got.RepliedAt, "the conversation has an answer")
		// The message keeps its WhatsApp ID.
		require.Error(t, status("wamid.later", uuid, "read"))
	})

	t.Run("a status that comes before the answer", func(t *testing.T) {
		window(true)
		e.meta.taken = func(uuid string) { assert.NoError(t, status("wamid.early", uuid, "delivered")) }
		e.silent(true)
		got := e.settled(reply())
		e.silent(false)
		e.meta.taken = nil
		assert.Equal(t, cmodels.MessageStatusSent, got.Status)
		assert.Equal(t, "wamid.early", got.SourceID)
		assert.Empty(t, got.reason())
	})

	t.Run("a database that takes no note", func(t *testing.T) {
		e.db.MustExec(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'full'; END $$`)
		e.db.MustExec(`CREATE TRIGGER refuse BEFORE UPDATE OF status ON conversation_messages FOR EACH ROW WHEN (NEW.status = 'sent') EXECUTE FUNCTION refuse()`)
		before := len(e.posts())
		uuid := reply()
		require.Eventually(t, func() bool { return len(e.posts()) > before }, 5*time.Second, 5*time.Millisecond)
		time.Sleep(100 * time.Millisecond)
		assert.Equal(t, cmodels.MessageStatusPending, e.out(uuid).Status)
		e.db.MustExec(`DROP TRIGGER refuse ON conversation_messages`)
		assert.Equal(t, cmodels.MessageStatusSent, e.settled(uuid).Status)
		assert.Len(t, e.posts(), before+1)
	})

	t.Run("trying again takes the way open now", func(t *testing.T) {
		window(false)
		device.err = linked.ErrNotReady
		uuid := reply()
		assert.Equal(t, cmodels.MessageStatusFailed, e.settled(uuid).Status)
		device.left[uuid] = false // Nothing left the device.

		// The contact wrote: Cloud API takes it.
		window(true)
		before := len(e.posts())
		code, _ := retry(uuid)
		require.Equal(t, http.StatusOK, code)
		assert.Equal(t, cmodels.MessageStatusSent, e.settled(uuid).Status)
		assert.Len(t, e.posts(), before+1)
	})

	t.Run("the device sends again what it did not hear back", func(t *testing.T) {
		window(false)
		device.err = fmt.Errorf("%w: timed out", linked.ErrUnconfirmed)
		uuid := reply()
		got := e.settled(uuid)
		assert.Equal(t, cmodels.MessageStatusFailed, got.Status)
		assert.Equal(t, unconfirmed, got.reason())

		// Not through Cloud API, where the contact could see it twice.
		window(true)
		before := len(e.posts())
		code, _ := retry(uuid)
		require.Equal(t, http.StatusOK, code)
		assert.Equal(t, cmodels.MessageStatusFailed, e.settled(uuid).Status)
		assert.Len(t, e.posts(), before)
		n := len(device.sent)
		assert.Equal(t, device.sent[n-2], device.sent[n-1], "under the same ID")

		// The receipt came after all.
		require.NoError(t, e.conversation.ApplyWhatsAppStatusByUUID(uuid, "delivered", time.Now()))
		got = e.out(uuid)
		assert.Equal(t, cmodels.MessageStatusSent, got.Status)
		assert.Empty(t, got.reason())
		assert.NotNil(t, got.RepliedAt)
	})

	t.Run("no way is open", func(t *testing.T) {
		window(true)
		e.silent(true)
		uuid := reply()
		assert.Equal(t, cmodels.MessageStatusFailed, e.settled(uuid).Status)
		e.silent(false)
		window(false)
		device.verdict = linked.Verdict{Code: linked.BlockUnlinked}
		code, _ := retry(uuid)
		assert.Equal(t, http.StatusBadRequest, code)
		assert.Equal(t, cmodels.MessageStatusFailed, e.out(uuid).Status)
	})
}
