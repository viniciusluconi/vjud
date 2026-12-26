package linked

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

const (
	testUUID  = "11111111-1111-4111-8111-111111111111"
	testPhone = "5545999990000"
)

func newTestManager(t *testing.T) (*Manager, *session) {
	t.Helper()
	m, err := New(t.Context(), testutil.NewDB(t, "whatsapp_linked"), testLogger())
	require.NoError(t, err)
	s := m.newSession(1, m.container.NewDevice())
	nowhere := &http.Client{Transport: &offline{}}
	s.client.SetWebsocketHTTPClient(nowhere)
	s.client.SetPreLoginHTTPClient(nowhere)
	s.client.SetMediaHTTPClient(nowhere)
	s.jids[testPhone] = types.NewJID(testPhone, types.DefaultUserServer)
	m.sessions[1] = s
	return m, s
}

// A send WhatsApp did not answer may have arrived: it is not lost sight of, nor sent under another ID.
func TestDeliverWithoutAnswer(t *testing.T) {
	m, s := newTestManager(t)
	var answer error
	var sent []string
	s.deliver = func(_ context.Context, _ types.JID, _ *waE2E.Message, extra ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error) {
		sent = append(sent, extra[0].ID)
		return whatsmeow.SendResponse{Timestamp: time.Now()}, answer
	}
	var statuses []string
	m.SetStatusFunc(func(uuid, status string, _ time.Time) { statuses = append(statuses, status) })
	id := func() string {
		t.Helper()
		out, err := m.MessageID(1, testUUID)
		require.NoError(t, err)
		return out
	}
	deliver := func(id string) error {
		return m.deliver(t.Context(), s, 1, id, testUUID, testPhone, "Oi", &waE2E.Message{}, nil)
	}

	// Refused: nothing arrived, and the next try is a new message.
	first := id()
	answer = fmt.Errorf("%w 479", whatsmeow.ErrServerReturnedError)
	require.ErrorIs(t, deliver(first), whatsmeow.ErrServerReturnedError)
	assert.False(t, m.Unconfirmed(testUUID))
	second := id()
	assert.NotEqual(t, first, second)

	for _, answer = range []error{
		whatsmeow.ErrMessageTimedOut, context.DeadlineExceeded, whatsmeow.ErrNotConnected,
		fmt.Errorf("sending: %w", &whatsmeow.DisconnectedError{Action: "message send"}),
	} {
		require.ErrorIs(t, deliver(second), ErrUnconfirmed)
		assert.True(t, m.Unconfirmed(testUUID))
		assert.Equal(t, second, id())
	}
	// Refused now, it may still have arrived before.
	answer = whatsmeow.ErrServerReturnedError
	require.NotErrorIs(t, deliver(second), ErrUnconfirmed)
	assert.Equal(t, second, id())
	assert.Empty(t, statuses)

	// Its receipt came: there is nothing left to send.
	m.handleReceipt(&events.Receipt{MessageIDs: []types.MessageID{second}, Type: types.ReceiptTypeDelivered, Timestamp: time.Now()})
	assert.Equal(t, []string{"delivered"}, statuses)
	before := len(sent)
	require.NoError(t, deliver(second))
	assert.Len(t, sent, before)
}

func TestDeliverConfirmedByTheCopy(t *testing.T) {
	m, s := newTestManager(t)
	s.deliver = func(_ context.Context, _ types.JID, _ *waE2E.Message, extra ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error) {
		// Meta's webhook brought the copy while the answer did not come.
		uuid, err := m.MatchEcho("", testPhone, "Oi")
		require.NoError(t, err)
		assert.Equal(t, testUUID, uuid)
		return whatsmeow.SendResponse{}, whatsmeow.ErrMessageTimedOut
	}
	id, err := m.MessageID(1, testUUID)
	require.NoError(t, err)
	require.NoError(t, m.deliver(t.Context(), s, 1, id, testUUID, testPhone, "Oi", &waE2E.Message{}, nil))
}

// WhatsApp closing the connection for good is not something that passes: an admin has to act.
func TestStoppedConnection(t *testing.T) {
	m, s := newTestManager(t)
	assert.Equal(t, Verdict{Code: BlockNotConnected, AutoResume: true}, m.SendCheck(1, ""))
	for _, evt := range []any{&events.StreamReplaced{}, &events.ClientOutdated{}, &events.ConnectFailure{Reason: 418}, &events.CATRefreshError{Error: errors.New("x")}} {
		m.handleEvent(1, s, evt)
		v := m.SendCheck(1, "")
		assert.Equal(t, BlockAwaitingConfirmation, v.Code, "%T", evt)
		assert.Equal(t, ConnectionStopped, v.Kind)
		assert.False(t, v.AutoResume)
		m.handleEvent(1, s, &events.Connected{})
		assert.Equal(t, BlockNotConnected, m.SendCheck(1, "").Code)
	}
}

// offline is a network that is not there. No test reaches WhatsApp.
type offline struct{ tries atomic.Int32 }

func (o *offline) RoundTrip(*http.Request) (*http.Response, error) {
	o.tries.Add(1)
	return nil, &timeoutError{}
}

type timeoutError struct{}

func (*timeoutError) Error() string   { return "no network" }
func (*timeoutError) Timeout() bool   { return true }
func (*timeoutError) Temporary() bool { return true }

// The server may start before its network does.
func TestConnectKeepsTrying(t *testing.T) {
	m, s := newTestManager(t)
	network := &offline{}
	s.client.SetWebsocketHTTPClient(&http.Client{Transport: network})
	s.client.Store.ID = &types.JID{User: testPhone, Device: 5, Server: types.DefaultUserServer}
	m.connect(1, s)
	t.Cleanup(s.client.Disconnect)
	require.Eventually(t, func() bool { return network.tries.Load() > 1 }, 15*time.Second, 50*time.Millisecond)
}

// Nobody can unlink the phone of a deleted inbox from the panel.
func TestRetire(t *testing.T) {
	retireWait = time.Millisecond
	t.Cleanup(func() { retireWait = time.Minute })
	m, s := newTestManager(t)
	var deleted, live int
	for name, id := range map[string]*int{"deleted": &deleted, "live": &live} {
		require.NoError(t, m.db.Get(id, `INSERT INTO inboxes (channel, config, "name", enabled, "from", deleted_at)
			VALUES ('whatsapp', '{}', $1, true, '', CASE WHEN $1 = 'deleted' THEN NOW() END) RETURNING id`, name))
		_, err := m.db.Exec(`INSERT INTO whatsapp_linked_devices (inbox_id, jid) VALUES ($1, '5545999990000:5@s.whatsapp.net')`, *id)
		require.NoError(t, err)
	}
	m.sessions[deleted], m.sessions[live] = s, m.newSession(live, m.container.NewDevice())

	m.Retire(deleted)

	assert.Equal(t, StateUnlinked, m.Status(deleted).State)
	assert.NotEqual(t, StateUnlinked, m.Status(live).State)
	var left []int
	require.NoError(t, m.db.Select(&left, `SELECT inbox_id FROM whatsapp_linked_devices`))
	assert.Equal(t, []int{live}, left)
}
