// Package linked sends WhatsApp messages from a companion ("linked") device of
// a coexistence number's WhatsApp Business app, the way WhatsApp Web does.
//
// Messages sent from the Business app and its companion devices are outside
// Meta's 24-hour customer service window, which binds only Cloud API sends.
// The device is paired by scanning a QR code in the app. It is not an official
// API: WhatsApp may log the device out or restrict the number.
package linked

import (
	"context"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	qrcode "github.com/skip2/go-qrcode"
	"github.com/zerodha/logf"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCompanionReg"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
)

// Device states reported to the UI.
const (
	StateUnlinked   = "unlinked"
	StatePairing    = "pairing"
	StateConnecting = "connecting"
	StateConnected  = "connected"
)

// How long a pairing attempt keeps showing new QR codes before it gives up.
const pairingTimeout = 3 * time.Minute

// How long a send may wait to be matched with the copy Meta's webhook echoes back.
const echoMatchWindow = 10 * time.Minute

// How long a number found not to be on WhatsApp is not looked up again.
const missingRecipientTTL = 6 * time.Hour

// How often the number's delivery rate and expired throttles are checked.
const healthCheckInterval = 5 * time.Minute

// How long one send may take, counted from its turn. A file needs time to upload.
const (
	textSendTimeout  = 30 * time.Second
	mediaSendTimeout = 5*time.Minute + textSendTimeout
)

// How long a send waits for a dropped connection to come back.
const reconnectWait = 20 * time.Second

// retireWait is how long the device of a deleted inbox gets to connect, as only then it can leave the phone's list.
// It is shorter in the tests.
var retireWait = time.Minute

var ErrNotReady = errors.New("the WhatsApp linked device is not connected")

// ErrUnconfirmed means the message left and WhatsApp did not answer: it may have arrived.
// A copy or a receipt that comes later tells, and a new try goes out under the same ID.
var ErrUnconfirmed = errors.New("whatsapp did not confirm the message")

// ErrNotOnWhatsApp means no WhatsApp account has the number.
var ErrNotOnWhatsApp = errors.New("is not on WhatsApp")

// Status describes an inbox's linked device.
type Status struct {
	State string `json:"state"`
	// QR is a PNG data URL of the code to scan while pairing.
	QR    string `json:"qr,omitempty"`
	Phone string `json:"phone,omitempty"`
	Error string `json:"error,omitempty"`
}

// StatusFunc records a delivery status ("delivered", "read") of a message the device sent.
type StatusFunc func(messageUUID, status string, at time.Time)

// Media is a file to send.
type Media struct {
	Type     string // image, video, audio or document
	Data     []byte
	MIMEType string
	FileName string
	Caption  string
	// Voice sends an Ogg Opus audio as a voice message, with its length and 64 bars of 0 to 100.
	Voice    bool
	Seconds  uint32
	Waveform []byte
}

type session struct {
	client *whatsmeow.Client
	// deliver is the client's SendMessage, or a fake in the tests.
	deliver func(ctx context.Context, to types.JID, msg *waE2E.Message, extra ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error)
	// phone is the client too, or a fake in the tests.
	phone phoneClient
	// The phone's answers to requests for older messages and for files it uploads again.
	history chan *waE2E.HistorySyncNotification
	uploads chan *events.MediaRetry
	state   string
	qr      string
	err     string
	// stopped means WhatsApp closed the connection for good: it only comes back when an admin resumes.
	stopped bool
	cancel  context.CancelFunc
	// Recipients resolved to their WhatsApp user ID, by phone number.
	jids map[string]types.JID
	// The number each of those accounts is registered under: Brazilian ones may lack the ninth digit.
	numbers map[string]string
	// Numbers found not to be on WhatsApp, and when, so retries do not look them up again.
	missing map[string]time.Time

	// Sends of the number go out one at a time, sendGap apart.
	sendMu   sync.Mutex
	lastSend time.Time
}

type Manager struct {
	// ctx outlives the shutdown signal, so a send in progress is still recorded.
	ctx       context.Context
	db        *sqlx.DB
	container *sqlstore.Container
	lo        *logf.Logger
	onStatus  StatusFunc
	health    *health

	mu       sync.Mutex
	sessions map[int]*session
}

const schema = `
CREATE TABLE IF NOT EXISTS whatsapp_linked_devices (
	inbox_id INT PRIMARY KEY REFERENCES inboxes(id) ON DELETE CASCADE,
	jid TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS whatsapp_linked_sends (
	wa_message_id TEXT PRIMARY KEY,
	inbox_id INT NOT NULL,
	message_uuid UUID NOT NULL,
	to_phone TEXT NOT NULL,
	text_content TEXT NOT NULL DEFAULT '',
	echoed BOOLEAN NOT NULL DEFAULT FALSE,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS index_whatsapp_linked_sends_on_to_phone ON whatsapp_linked_sends(to_phone, created_at);
`

// New prepares the device store and reconnects every paired device.
func New(stop context.Context, db *sqlx.DB, lo *logf.Logger) (*Manager, error) {
	ctx := context.WithoutCancel(stop)
	if _, err := db.ExecContext(ctx, schema); err != nil {
		return nil, fmt.Errorf("creating linked device tables: %w", err)
	}
	if _, err := db.ExecContext(ctx, healthSchema); err != nil {
		return nil, fmt.Errorf("creating whatsapp number health tables: %w", err)
	}
	if _, err := db.ExecContext(ctx, backfillSchema); err != nil {
		return nil, fmt.Errorf("creating whatsapp media backfill tables: %w", err)
	}
	h, err := newHealth(healthDB{ctx: ctx, db: db}, lo, time.Now)
	if err != nil {
		return nil, fmt.Errorf("loading whatsapp number restrictions: %w", err)
	}
	container := sqlstore.NewWithDB(db.DB, "postgres", waLogger{lo: lo})
	if err := container.Upgrade(ctx); err != nil {
		return nil, fmt.Errorf("upgrading whatsmeow store: %w", err)
	}
	// The name of the device in the phone's list.
	store.SetOSInfo("VJud", [3]uint32{1, 0, 0})
	store.DeviceProps.PlatformType = waCompanionReg.DeviceProps_CHROME.Enum()

	m := &Manager{
		ctx:       ctx,
		db:        db,
		container: container,
		lo:        lo,
		health:    h,
		sessions:  map[int]*session{},
	}

	var rows []struct {
		InboxID int    `db:"inbox_id"`
		JID     string `db:"jid"`
		Deleted bool   `db:"deleted"`
	}
	if err := db.SelectContext(ctx, &rows, `SELECT d.inbox_id, d.jid, i.deleted_at IS NOT NULL AS deleted
		FROM whatsapp_linked_devices d JOIN inboxes i ON i.id = d.inbox_id`); err != nil {
		return nil, fmt.Errorf("listing linked devices: %w", err)
	}
	for _, r := range rows {
		if err := m.restore(r.InboxID, r.JID); err != nil {
			lo.Error("error reconnecting whatsapp linked device", "inbox_id", r.InboxID, "error", err)
			continue
		}
		if r.Deleted {
			go m.Retire(r.InboxID)
		}
	}
	go m.pruneSends(stop)
	go m.watchHealth(stop)
	return m, nil
}

// SetStatusFunc sets where delivery and read receipts go.
func (m *Manager) SetStatusFunc(fn StatusFunc) {
	m.mu.Lock()
	m.onStatus = fn
	m.mu.Unlock()
}

func (m *Manager) restore(inboxID int, rawJID string) error {
	jid, err := types.ParseJID(rawJID)
	if err != nil {
		return fmt.Errorf("parsing device id: %w", err)
	}
	dev, err := m.container.GetDevice(m.ctx, jid)
	if err != nil {
		return fmt.Errorf("loading device: %w", err)
	}
	if dev == nil {
		m.forget(inboxID)
		return fmt.Errorf("device %s is gone from the store", rawJID)
	}
	s := m.newSession(inboxID, dev)
	s.state = StateConnecting
	m.mu.Lock()
	m.sessions[inboxID] = s
	m.mu.Unlock()
	// Reconnecting a banned device only repeats the ban. An admin resuming sends reconnects it.
	if m.health.hasOpen(inboxID, SignalTemporaryBan, SignalAccountBanned) {
		m.setState(s, StateConnecting, "waiting for an admin to resume after a ban")
		m.lo.Warn("whatsapp linked device not reconnected: the number has an open ban restriction", "inbox_id", inboxID)
		return nil
	}
	go m.connect(inboxID, s)
	return nil
}

// connect connects a paired device, and keeps trying when the network is not there yet.
func (m *Manager) connect(inboxID int, s *session) {
	s.client.InitialAutoReconnect = true
	if err := s.client.Connect(); err != nil {
		m.lo.Error("error connecting whatsapp linked device", "inbox_id", inboxID, "error", err)
	}
}

func (m *Manager) newSession(inboxID int, dev *store.Device) *session {
	cli := whatsmeow.NewClient(dev, waLogger{lo: m.lo})
	cli.EnableAutoReconnect = true
	// Messages reach Libredesk through Meta's webhooks; the device only sends, and fetches the older files asked for.
	cli.ManualHistorySyncDownload = true
	s := &session{client: cli, deliver: cli.SendMessage, phone: cli, history: make(chan *waE2E.HistorySyncNotification, 4), uploads: make(chan *events.MediaRetry, 4), jids: map[string]types.JID{}, numbers: map[string]string{}, missing: map[string]time.Time{}}
	cli.AddEventHandler(func(evt any) { m.handleEvent(inboxID, s, evt) })
	return s
}

func (m *Manager) handleEvent(inboxID int, s *session, evt any) {
	switch e := evt.(type) {
	case *events.Connected:
		m.setState(s, StateConnected, "")
		m.lo.Info("whatsapp linked device connected", "inbox_id", inboxID)
	case *events.Disconnected:
		if m.stateOf(s) == StateConnected {
			m.setState(s, StateConnecting, "")
		}
	case *events.PairSuccess:
		if _, err := m.db.ExecContext(m.ctx, `INSERT INTO whatsapp_linked_devices (inbox_id, jid) VALUES ($1, $2)
			ON CONFLICT (inbox_id) DO UPDATE SET jid = EXCLUDED.jid, created_at = NOW()`, inboxID, e.ID.String()); err != nil {
			m.lo.Error("error saving whatsapp linked device", "inbox_id", inboxID, "error", err)
		}
		m.lo.Info("whatsapp linked device paired", "inbox_id", inboxID, "business_name", e.BusinessName)
	case *events.LoggedOut:
		m.lo.Warn("whatsapp linked device was logged out", "inbox_id", inboxID, "reason", e.Reason.String(), "on_connect", e.OnConnect)
		// 403 (locked) and 406 (banned) are WhatsApp's own logouts, not a person removing the device.
		if e.OnConnect && (e.Reason == events.ConnectFailureMainDeviceGone || e.Reason == events.ConnectFailureUnknownLogout) {
			m.health.report(inboxID, SignalAccountBanned, e.Reason.String(), time.Time{})
		}
		m.dropSession(inboxID, s, "logged out from the phone")
	case *events.TemporaryBan:
		m.lo.Error("whatsapp temporarily banned the linked device", "inbox_id", inboxID, "ban", e.String())
		var until time.Time
		if e.Expire > 0 {
			until = time.Now().Add(e.Expire)
		}
		m.health.report(inboxID, SignalTemporaryBan, e.Code.String(), until)
		m.setState(s, StateConnecting, e.String())
	case *events.NotifyAccountReachoutTimelock:
		// WhatsApp stopped the number from starting chats with new people.
		if e.IsActive {
			m.lo.Error("whatsapp restricted the number from messaging new contacts", "inbox_id", inboxID, "enforcement", e.EnforcementType, "ends", e.TimeEnforcementEnds.Time)
			m.health.report(inboxID, SignalReachoutTimelock, e.EnforcementType, e.TimeEnforcementEnds.Time)
		} else {
			m.lo.Info("whatsapp lifted the number's restriction on messaging new contacts", "inbox_id", inboxID)
			m.health.lift(inboxID, SignalReachoutTimelock)
		}
	case *events.ClientOutdated:
		m.lo.Error("whatsapp refused the linked device as outdated, update the whatsmeow library", "inbox_id", inboxID)
		m.stop(s, "client outdated")
	case *events.StreamReplaced:
		// Another process connected with this device's keys, e.g. a second Libredesk on the same database.
		// Two clients fighting over one device looks like abuse; this one stops.
		m.lo.Error("whatsapp linked device was replaced by another connection with the same keys, not reconnecting", "inbox_id", inboxID)
		m.stop(s, "stream replaced by another connection")
	case *events.ConnectFailure:
		m.lo.Error("whatsapp refused the linked device connection", "inbox_id", inboxID, "reason", e.Reason.String(), "message", e.Message)
		m.stop(s, "connect failure "+e.Reason.String())
	case *events.CATRefreshError:
		m.lo.Error("whatsapp linked device auth token refresh failed", "inbox_id", inboxID, "error", e.Error)
		m.stop(s, "auth token refresh failed")
	case *events.Receipt:
		m.handleReceipt(e)
	case *events.Message:
		s.takeHistory(e)
	case *events.MediaRetry:
		select {
		case s.uploads <- e:
		default:
		}
	}
}

func (m *Manager) handleReceipt(e *events.Receipt) {
	var status string
	switch e.Type {
	case types.ReceiptTypeDelivered:
		status = "delivered"
	case types.ReceiptTypeRead, types.ReceiptTypePlayed:
		status = "read"
	default:
		return
	}
	m.mu.Lock()
	fn := m.onStatus
	m.mu.Unlock()
	if len(e.MessageIDs) == 0 {
		return
	}
	ids := make([]string, len(e.MessageIDs))
	for i, id := range e.MessageIDs {
		ids[i] = string(id)
	}
	var uuids []string
	if err := m.db.SelectContext(m.ctx, &uuids, `UPDATE whatsapp_linked_sends SET delivered_at = COALESCE(delivered_at, $2)
		WHERE wa_message_id = ANY($1) RETURNING message_uuid`, pq.Array(ids), e.Timestamp); err != nil {
		m.lo.Error("error looking up linked device receipt", "error", err)
		return
	}
	if fn == nil {
		return
	}
	for _, u := range uuids {
		fn(u, status, e.Timestamp)
	}
}

func (m *Manager) setState(s *session, state, errMsg string) {
	m.mu.Lock()
	s.state = state
	s.err = errMsg
	s.stopped = false
	if state != StatePairing {
		s.qr = ""
	}
	m.mu.Unlock()
}

// stop notes a disconnection the client does not come back from by itself.
func (m *Manager) stop(s *session, reason string) {
	m.setState(s, StateConnecting, reason)
	m.mu.Lock()
	s.stopped = true
	m.mu.Unlock()
}

func (m *Manager) stateOf(s *session) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return s.state
}

// dropSession disconnects a session and forgets the inbox's device.
func (m *Manager) dropSession(inboxID int, s *session, reason string) {
	m.mu.Lock()
	if cur, ok := m.sessions[inboxID]; ok && cur == s {
		delete(m.sessions, inboxID)
	}
	if s.cancel != nil {
		s.cancel()
	}
	m.mu.Unlock()
	go s.client.Disconnect()
	m.forget(inboxID)
	if reason != "" {
		m.lo.Info("whatsapp linked device removed", "inbox_id", inboxID, "reason", reason)
	}
}

func (m *Manager) forget(inboxID int) {
	if _, err := m.db.ExecContext(m.ctx, `DELETE FROM whatsapp_linked_devices WHERE inbox_id = $1`, inboxID); err != nil {
		m.lo.Error("error deleting whatsapp linked device", "inbox_id", inboxID, "error", err)
	}
}

// Status reports the inbox's device.
func (m *Manager) Status(inboxID int) Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[inboxID]
	if !ok {
		return Status{State: StateUnlinked}
	}
	st := Status{State: s.state, Error: s.err}
	if s.state == StatePairing && s.qr != "" {
		if png, err := qrcode.Encode(s.qr, qrcode.Medium, 320); err == nil {
			st.QR = "data:image/png;base64," + base64.StdEncoding.EncodeToString(png)
		}
	}
	if id := s.client.Store.ID; id != nil {
		st.Phone = id.User
	}
	return st
}

// Ready reports whether the inbox's device is connected and the number's state lets it send.
func (m *Manager) Ready(inboxID int) bool {
	return m.SendCheck(inboxID, "").Allowed
}

// StartPairing starts showing QR codes for the inbox, unless a device is already paired.
func (m *Manager) StartPairing(inboxID int) (Status, error) {
	m.mu.Lock()
	if _, ok := m.sessions[inboxID]; ok {
		m.mu.Unlock()
		return m.Status(inboxID), nil
	}
	m.mu.Unlock()

	s := m.newSession(inboxID, m.container.NewDevice())
	ctx, cancel := context.WithTimeout(m.ctx, pairingTimeout)
	s.cancel = cancel
	s.state = StatePairing
	qrChan, err := s.client.GetQRChannel(ctx)
	if err != nil {
		cancel()
		return Status{State: StateUnlinked}, fmt.Errorf("opening pairing: %w", err)
	}
	if err := s.client.Connect(); err != nil {
		cancel()
		return Status{State: StateUnlinked}, fmt.Errorf("connecting to whatsapp: %w", err)
	}
	m.mu.Lock()
	m.sessions[inboxID] = s
	m.mu.Unlock()

	go func() {
		defer cancel()
		for item := range qrChan {
			switch item.Event {
			case whatsmeow.QRChannelEventCode:
				m.mu.Lock()
				s.qr = item.Code
				m.mu.Unlock()
			case whatsmeow.QRChannelSuccess.Event:
				m.setState(s, StateConnecting, "")
				return
			case whatsmeow.QRChannelEventError:
				m.lo.Error("whatsapp linked device pairing failed", "inbox_id", inboxID, "error", item.Error)
				m.abortPairing(inboxID, s, "pairing failed")
				return
			case whatsmeow.QRChannelEventPasskeyRequest, whatsmeow.QRChannelEventPasskeyResponse:
				m.lo.Error("whatsapp asked for a passkey to link the device, which this pairing does not support", "inbox_id", inboxID)
				m.abortPairing(inboxID, s, "passkey requested")
				return
			default:
				// Timeout, or a code scanned for another account.
				m.abortPairing(inboxID, s, item.Event)
				return
			}
		}
	}()

	// Wait briefly for the first code so the first answer can already show it.
	for range 20 {
		if st := m.Status(inboxID); st.QR != "" || st.State != StatePairing {
			return st, nil
		}
		time.Sleep(250 * time.Millisecond)
	}
	return m.Status(inboxID), nil
}

func (m *Manager) abortPairing(inboxID int, s *session, reason string) {
	m.mu.Lock()
	if cur, ok := m.sessions[inboxID]; ok && cur == s {
		delete(m.sessions, inboxID)
	}
	m.mu.Unlock()
	s.client.Disconnect()
	m.lo.Info("whatsapp linked device pairing ended", "inbox_id", inboxID, "reason", reason)
}

// Unlink logs the device out of the WhatsApp account and forgets it.
func (m *Manager) Unlink(inboxID int) error {
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	if !ok {
		m.forget(inboxID)
		return nil
	}
	if s.client.IsLoggedIn() {
		ctx, cancel := context.WithTimeout(m.ctx, 30*time.Second)
		defer cancel()
		if err := s.client.Logout(ctx); err != nil {
			m.lo.Warn("error logging out whatsapp linked device, deleting it locally", "inbox_id", inboxID, "error", err)
			if s.client.Store.ID != nil {
				_ = m.container.DeleteDevice(ctx, s.client.Store)
			}
		}
	}
	m.dropSession(inboxID, s, "unlinked by an agent")
	return nil
}

// Retire logs out the device of a deleted inbox, which nobody can unlink from the panel any more.
func (m *Manager) Retire(inboxID int) {
	m.mu.Lock()
	s := m.sessions[inboxID]
	m.mu.Unlock()
	if s != nil {
		s.client.WaitForConnection(retireWait)
	}
	if err := m.Unlink(inboxID); err != nil {
		m.lo.Error("error logging out the whatsapp device of a deleted inbox", "inbox_id", inboxID, "error", err)
	}
}

// Close disconnects every device.
func (m *Manager) Close() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range m.sessions {
		s.client.Disconnect()
	}
}

func (m *Manager) readySession(inboxID int) (*session, error) {
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	if !ok || !s.client.IsConnected() || !s.client.IsLoggedIn() {
		return nil, ErrNotReady
	}
	return s, nil
}

// MessageID returns the WhatsApp ID a message will carry, so the sender can store it before
// the send and match the echo Meta's webhook sends back. A message whose earlier send was not
// confirmed keeps its ID: WhatsApp shows two messages with the same ID once.
func (m *Manager) MessageID(inboxID int, messageUUID string) (string, error) {
	var id string
	err := m.db.GetContext(m.ctx, &id, `SELECT wa_message_id FROM whatsapp_linked_sends
		WHERE message_uuid = $1 AND inbox_id = $2 ORDER BY created_at DESC LIMIT 1`, messageUUID, inboxID)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", fmt.Errorf("looking up an earlier send: %w", err)
	}
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	if !ok {
		return "", ErrNotReady
	}
	return s.client.GenerateMessageID(), nil
}

// Unconfirmed reports whether the device already sent the message without hearing back from WhatsApp.
func (m *Manager) Unconfirmed(messageUUID string) bool {
	var unconfirmed bool
	if err := m.db.GetContext(m.ctx, &unconfirmed, `SELECT EXISTS (SELECT 1 FROM whatsapp_linked_sends WHERE message_uuid = $1)`, messageUUID); err != nil {
		m.lo.Error("error looking up a linked device send", "message_uuid", messageUUID, "error", err)
	}
	return unconfirmed
}

// recipient resolves a phone number to the WhatsApp user that owns it.
func (m *Manager) recipient(ctx context.Context, s *session, phone string) (types.JID, error) {
	phone = strings.TrimPrefix(strings.TrimSpace(phone), "+")
	m.mu.Lock()
	jid, ok := s.jids[phone]
	missingAt, missing := s.missing[phone]
	m.mu.Unlock()
	if ok {
		return jid, nil
	}
	if missing && time.Since(missingAt) < missingRecipientTTL {
		return types.JID{}, fmt.Errorf("the number %s %w", phone, ErrNotOnWhatsApp)
	}
	res, err := s.client.IsOnWhatsApp(ctx, []string{"+" + phone})
	if err != nil {
		return types.JID{}, fmt.Errorf("looking up %s on whatsapp: %w", phone, err)
	}
	for _, r := range res {
		if r.IsIn {
			m.mu.Lock()
			s.jids[phone] = r.JID
			s.numbers[phone] = registeredNumber(r, phone)
			m.mu.Unlock()
			return r.JID, nil
		}
	}
	m.mu.Lock()
	s.missing[phone] = time.Now()
	m.mu.Unlock()
	return types.JID{}, fmt.Errorf("the number %s %w", phone, ErrNotOnWhatsApp)
}

// registeredNumber is the phone number the account found for phone is registered under.
func registeredNumber(r types.IsOnWhatsAppResponse, phone string) string {
	for _, jid := range []types.JID{r.PhoneNumber, r.JID} {
		if jid.Server == types.DefaultUserServer && jid.User != "" {
			return jid.User
		}
	}
	return phone
}

// RegisteredNumber looks phone up on WhatsApp and returns the number its account is registered
// under, which is the one Meta's webhook will name. The error is ErrNotOnWhatsApp when nobody has it.
func (m *Manager) RegisteredNumber(ctx context.Context, inboxID int, phone string) (string, error) {
	s, err := m.readySession(inboxID)
	if err != nil {
		return "", err
	}
	phone = normalizePhone(phone)
	if _, err := m.recipient(ctx, s, phone); err != nil {
		return "", err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return s.numbers[phone], nil
}

// recordSend reports whether this is the ID's first send.
func (m *Manager) recordSend(id string, inboxID int, messageUUID, toPhone, text string) (bool, error) {
	res, err := m.db.ExecContext(m.ctx, `INSERT INTO whatsapp_linked_sends (wa_message_id, inbox_id, message_uuid, to_phone, text_content)
		VALUES ($1, $2, $3, $4, $5) ON CONFLICT (wa_message_id) DO NOTHING`, id, inboxID, messageUUID, normalizePhone(toPhone), text)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// confirmed reports whether a copy or a receipt of the message came back.
func (m *Manager) confirmed(id string) bool {
	var ok bool
	err := m.db.GetContext(m.ctx, &ok, `SELECT echoed OR delivered_at IS NOT NULL FROM whatsapp_linked_sends WHERE wa_message_id = $1`, id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		m.lo.Error("error looking up a linked device send", "wa_message_id", id, "error", err)
	}
	return ok
}

func (m *Manager) dropSend(id string) {
	if _, err := m.db.ExecContext(m.ctx, `DELETE FROM whatsapp_linked_sends WHERE wa_message_id = $1`, id); err != nil {
		m.lo.Error("error deleting failed linked device send", "wa_message_id", id, "error", err)
	}
}

// SendText sends a text message under the given ID.
func (m *Manager) SendText(ctx context.Context, inboxID int, id, messageUUID, toPhone, text string) error {
	msg := &waE2E.Message{Conversation: proto.String(text)}
	return m.send(ctx, textSendTimeout, inboxID, id, messageUUID, toPhone, text, msg, nil)
}

// SendMedia uploads a file and sends it under the given ID.
func (m *Manager) SendMedia(ctx context.Context, inboxID int, id, messageUUID, toPhone string, media Media) error {
	return m.send(ctx, mediaSendTimeout, inboxID, id, messageUUID, toPhone, media.Caption, nil, &media)
}

// check refuses a send the number's state does not allow. A dropped connection gets a moment to come back.
func (m *Manager) check(inboxID int, messageUUID, toPhone string) error {
	v := m.SendCheck(inboxID, toPhone)
	if v.Code == BlockNotConnected {
		m.mu.Lock()
		s := m.sessions[inboxID]
		m.mu.Unlock()
		if s != nil && s.client.WaitForConnection(reconnectWait) {
			v = m.SendCheck(inboxID, toPhone)
		}
	}
	if !v.Allowed {
		m.lo.Warn("whatsapp linked device send blocked", "inbox_id", inboxID, "message_uuid", messageUUID, "code", v.Code, "kind", v.Kind, "detail", v.Detail)
		return &BlockedError{Verdict: v}
	}
	return nil
}

func (m *Manager) send(ctx context.Context, timeout time.Duration, inboxID int, id, messageUUID, toPhone, text string, msg *waE2E.Message, media *Media) error {
	if err := m.check(inboxID, messageUUID, toPhone); err != nil {
		return err
	}
	s, err := m.readySession(inboxID)
	if err != nil {
		return err
	}
	// One send of the number at a time, spaced like a person sending.
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	if wait := sendGap(s.lastSend, time.Now(), randomJitter()); wait > 0 {
		t := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			t.Stop()
			return ctx.Err()
		case <-t.C:
		}
	}
	// Again: the number may have been restricted while the message waited its turn.
	if err := m.check(inboxID, messageUUID, toPhone); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	defer func() { s.lastSend = time.Now() }()
	err = m.deliver(ctx, s, inboxID, id, messageUUID, toPhone, text, msg, media)
	m.health.recordOutcome(inboxID, err != nil)
	if isRateLimit(err) {
		m.health.report(inboxID, SignalRateLimited, err.Error(), time.Time{})
	}
	return err
}

func (m *Manager) deliver(ctx context.Context, s *session, inboxID int, id, messageUUID, toPhone, text string, msg *waE2E.Message, media *Media) error {
	// An earlier try may have arrived after all.
	if m.confirmed(id) {
		return nil
	}
	to, err := m.recipient(ctx, s, toPhone)
	if err != nil {
		return err
	}
	if media != nil {
		if msg, err = m.buildMedia(ctx, s, media); err != nil {
			return err
		}
	}
	// Recorded first: Meta's echo of the message can arrive before SendMessage returns.
	first, err := m.recordSend(id, inboxID, messageUUID, toPhone, text)
	if err != nil {
		return fmt.Errorf("recording linked device send: %w", err)
	}
	resp, err := s.deliver(ctx, to, msg, whatsmeow.SendRequestExtra{ID: id})
	if unanswered(err) {
		if m.confirmed(id) {
			return nil
		}
		return fmt.Errorf("%w: %w", ErrUnconfirmed, err)
	}
	if err != nil {
		if first {
			m.dropSend(id)
		}
		return fmt.Errorf("sending from the linked device: %w", err)
	}
	m.mu.Lock()
	fn := m.onStatus
	m.mu.Unlock()
	if fn != nil {
		fn(messageUUID, "sent", resp.Timestamp)
	}
	return nil
}

// unanswered reports whether a send failed without WhatsApp refusing it, so the message may have arrived.
func unanswered(err error) bool {
	var dropped *whatsmeow.DisconnectedError
	return errors.Is(err, whatsmeow.ErrMessageTimedOut) || errors.Is(err, whatsmeow.ErrNotConnected) ||
		errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) || errors.As(err, &dropped)
}

func (m *Manager) buildMedia(ctx context.Context, s *session, media *Media) (*waE2E.Message, error) {
	kind := map[string]whatsmeow.MediaType{
		"image":    whatsmeow.MediaImage,
		"video":    whatsmeow.MediaVideo,
		"audio":    whatsmeow.MediaAudio,
		"document": whatsmeow.MediaDocument,
	}[media.Type]
	if kind == "" {
		kind = whatsmeow.MediaDocument
		media.Type = "document"
	}
	up, err := s.client.Upload(ctx, media.Data, kind)
	if err != nil {
		return nil, fmt.Errorf("uploading media from the linked device: %w", err)
	}
	var caption *string
	if media.Caption != "" {
		caption = proto.String(media.Caption)
	}
	switch media.Type {
	case "image":
		return &waE2E.Message{ImageMessage: &waE2E.ImageMessage{
			URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
			FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			Mimetype: proto.String(media.MIMEType), Caption: caption,
		}}, nil
	case "video":
		return &waE2E.Message{VideoMessage: &waE2E.VideoMessage{
			URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
			FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			Mimetype: proto.String(media.MIMEType), Caption: caption, StreamingSidecar: up.StreamingSidecar,
		}}, nil
	case "audio":
		audio := &waE2E.AudioMessage{
			URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
			FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			Mimetype: proto.String(media.MIMEType),
		}
		if media.Voice {
			audio.PTT = proto.Bool(true)
			audio.Seconds = proto.Uint32(media.Seconds)
			audio.Waveform = media.Waveform
		}
		return &waE2E.Message{AudioMessage: audio}, nil
	}
	return &waE2E.Message{DocumentMessage: &waE2E.DocumentMessage{
		URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
		FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
		Mimetype: proto.String(media.MIMEType), FileName: proto.String(media.FileName),
		Title: proto.String(media.FileName), Caption: caption,
	}}, nil
}

// MatchEcho finds the message the device sent that a Business app echo from
// Meta's webhook is a copy of, and returns its UUID. The echo's wamid carries
// the message's own ID; a send to the same number with the same text in the
// last minutes is the fallback.
func (m *Manager) MatchEcho(wamid, toPhone, text string) (string, error) {
	var uuid string
	if id := MessageIDFromWAMID(wamid); id != "" {
		err := m.db.GetContext(m.ctx, &uuid, `UPDATE whatsapp_linked_sends SET echoed = TRUE
			WHERE wa_message_id = $1 RETURNING message_uuid`, id)
		if err == nil {
			return uuid, nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return "", err
		}
	}
	err := m.db.GetContext(m.ctx, &uuid, `UPDATE whatsapp_linked_sends SET echoed = TRUE
		WHERE wa_message_id = (
			SELECT wa_message_id FROM whatsapp_linked_sends
			WHERE to_phone = $1 AND NOT echoed AND created_at > NOW() - $3::INTERVAL
				AND btrim(text_content) = btrim($2)
			ORDER BY created_at LIMIT 1)
		RETURNING message_uuid`, normalizePhone(toPhone), text, pgInterval(echoMatchWindow))
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return uuid, err
}

// pruneSends drops old send records once a day. Receipts stop matching after that.
func (m *Manager) pruneSends(stop context.Context) {
	t := time.NewTicker(24 * time.Hour)
	defer t.Stop()
	for {
		if _, err := m.db.ExecContext(m.ctx, `DELETE FROM whatsapp_linked_sends WHERE created_at < NOW() - INTERVAL '30 days'`); err != nil && stop.Err() == nil {
			m.lo.Error("error pruning linked device sends", "error", err)
		}
		select {
		case <-stop.Done():
			return
		case <-t.C:
		}
	}
}

func normalizePhone(p string) string {
	var b strings.Builder
	for _, r := range p {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// MessageIDFromWAMID returns the WhatsApp message ID inside a Cloud API wamid,
// or an empty string. A wamid is "wamid." and base64 of a small structure whose
// last string field is the message ID (for example 3EB0C431C26A1916E07A).
func MessageIDFromWAMID(wamid string) string {
	raw, ok := strings.CutPrefix(wamid, "wamid.")
	if !ok {
		return ""
	}
	var data []byte
	var err error
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if data, err = enc.DecodeString(raw); err == nil {
			break
		}
	}
	if err != nil {
		return ""
	}
	// Strings are a 0x18 tag, a length byte and the bytes. The phone number comes
	// first and the message ID last.
	var found string
	for i := 0; i+1 < len(data); i++ {
		if data[i] != 0x18 {
			continue
		}
		n := int(data[i+1])
		if n < 8 || i+2+n > len(data) {
			continue
		}
		s := string(data[i+2 : i+2+n])
		if isMessageID(s) {
			found = s
		}
	}
	return found
}

func isMessageID(s string) bool {
	hasLetter := false
	for _, r := range s {
		switch {
		case r >= '0' && r <= '9':
		case r >= 'A' && r <= 'F':
			hasLetter = true
		default:
			return false
		}
	}
	// A phone number is digits only; message IDs are uppercase hex.
	return hasLetter
}
