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

var ErrNotReady = errors.New("the WhatsApp linked device is not connected")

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
}

type session struct {
	client *whatsmeow.Client
	state  string
	qr     string
	err    string
	cancel context.CancelFunc
	// Recipients resolved to their WhatsApp user ID, by phone number.
	jids map[string]types.JID
}

type Manager struct {
	ctx       context.Context
	db        *sqlx.DB
	container *sqlstore.Container
	lo        *logf.Logger
	onStatus  StatusFunc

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
func New(ctx context.Context, db *sqlx.DB, lo *logf.Logger) (*Manager, error) {
	if _, err := db.ExecContext(ctx, schema); err != nil {
		return nil, fmt.Errorf("creating linked device tables: %w", err)
	}
	container := sqlstore.NewWithDB(db.DB, "postgres", waLogger{lo: lo})
	if err := container.Upgrade(ctx); err != nil {
		return nil, fmt.Errorf("upgrading whatsmeow store: %w", err)
	}
	store.SetOSInfo("Libredesk", [3]uint32{1, 0, 0})
	store.DeviceProps.PlatformType = waCompanionReg.DeviceProps_CHROME.Enum()

	m := &Manager{
		ctx:       ctx,
		db:        db,
		container: container,
		lo:        lo,
		sessions:  map[int]*session{},
	}

	var rows []struct {
		InboxID int    `db:"inbox_id"`
		JID     string `db:"jid"`
	}
	if err := db.SelectContext(ctx, &rows, `SELECT inbox_id, jid FROM whatsapp_linked_devices`); err != nil {
		return nil, fmt.Errorf("listing linked devices: %w", err)
	}
	for _, r := range rows {
		if err := m.restore(r.InboxID, r.JID); err != nil {
			lo.Error("error reconnecting whatsapp linked device", "inbox_id", r.InboxID, "error", err)
		}
	}
	go m.pruneSends()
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
	go func() {
		if err := s.client.Connect(); err != nil {
			m.lo.Error("error connecting whatsapp linked device", "inbox_id", inboxID, "error", err)
		}
	}()
	return nil
}

func (m *Manager) newSession(inboxID int, dev *store.Device) *session {
	cli := whatsmeow.NewClient(dev, waLogger{lo: m.lo})
	cli.EnableAutoReconnect = true
	// Messages reach Libredesk through Meta's webhooks; the device only sends.
	cli.ManualHistorySyncDownload = true
	s := &session{client: cli, jids: map[string]types.JID{}}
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
		m.lo.Warn("whatsapp linked device was logged out", "inbox_id", inboxID, "reason", e.Reason.String())
		m.dropSession(inboxID, s, "logged out from the phone")
	case *events.TemporaryBan:
		m.lo.Error("whatsapp temporarily banned the linked device", "inbox_id", inboxID, "ban", e.String())
		m.setState(s, StateConnecting, e.String())
	case *events.ClientOutdated:
		m.lo.Error("whatsapp refused the linked device as outdated, update the whatsmeow library", "inbox_id", inboxID)
		m.setState(s, StateConnecting, "client outdated")
	case *events.Receipt:
		m.handleReceipt(e)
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
	if fn == nil || len(e.MessageIDs) == 0 {
		return
	}
	ids := make([]string, len(e.MessageIDs))
	for i, id := range e.MessageIDs {
		ids[i] = string(id)
	}
	var uuids []string
	if err := m.db.SelectContext(m.ctx, &uuids, `SELECT message_uuid FROM whatsapp_linked_sends WHERE wa_message_id = ANY($1)`, pq.Array(ids)); err != nil {
		m.lo.Error("error looking up linked device receipt", "error", err)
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
	if state != StatePairing {
		s.qr = ""
	}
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

// Ready reports whether the inbox's device is paired and connected.
func (m *Manager) Ready(inboxID int) bool {
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	return ok && s.client.IsConnected() && s.client.IsLoggedIn()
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

// NewMessageID returns the ID the next message will carry, so the sender can
// store it before the send and match the echo Meta's webhook sends back.
func (m *Manager) NewMessageID(inboxID int) (string, error) {
	s, err := m.readySession(inboxID)
	if err != nil {
		return "", err
	}
	return s.client.GenerateMessageID(), nil
}

// recipient resolves a phone number to the WhatsApp user that owns it.
func (m *Manager) recipient(ctx context.Context, s *session, phone string) (types.JID, error) {
	phone = strings.TrimPrefix(strings.TrimSpace(phone), "+")
	m.mu.Lock()
	jid, ok := s.jids[phone]
	m.mu.Unlock()
	if ok {
		return jid, nil
	}
	res, err := s.client.IsOnWhatsApp(ctx, []string{"+" + phone})
	if err != nil {
		return types.JID{}, fmt.Errorf("looking up %s on whatsapp: %w", phone, err)
	}
	for _, r := range res {
		if r.IsIn {
			m.mu.Lock()
			s.jids[phone] = r.JID
			m.mu.Unlock()
			return r.JID, nil
		}
	}
	return types.JID{}, fmt.Errorf("the number %s is not on WhatsApp", phone)
}

func (m *Manager) recordSend(id string, inboxID int, messageUUID, toPhone, text string) error {
	_, err := m.db.ExecContext(m.ctx, `INSERT INTO whatsapp_linked_sends (wa_message_id, inbox_id, message_uuid, to_phone, text_content)
		VALUES ($1, $2, $3, $4, $5) ON CONFLICT (wa_message_id) DO NOTHING`, id, inboxID, messageUUID, normalizePhone(toPhone), text)
	return err
}

func (m *Manager) dropSend(id string) {
	if _, err := m.db.ExecContext(m.ctx, `DELETE FROM whatsapp_linked_sends WHERE wa_message_id = $1`, id); err != nil {
		m.lo.Error("error deleting failed linked device send", "wa_message_id", id, "error", err)
	}
}

// SendText sends a text message under the given ID.
func (m *Manager) SendText(ctx context.Context, inboxID int, id, messageUUID, toPhone, text string) error {
	msg := &waE2E.Message{Conversation: proto.String(text)}
	return m.send(ctx, inboxID, id, messageUUID, toPhone, text, msg, nil)
}

// SendMedia uploads a file and sends it under the given ID.
func (m *Manager) SendMedia(ctx context.Context, inboxID int, id, messageUUID, toPhone string, media Media) error {
	return m.send(ctx, inboxID, id, messageUUID, toPhone, media.Caption, nil, &media)
}

func (m *Manager) send(ctx context.Context, inboxID int, id, messageUUID, toPhone, text string, msg *waE2E.Message, media *Media) error {
	s, err := m.readySession(inboxID)
	if err != nil {
		return err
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
	if err := m.recordSend(id, inboxID, messageUUID, toPhone, text); err != nil {
		return fmt.Errorf("recording linked device send: %w", err)
	}
	resp, err := s.client.SendMessage(ctx, to, msg, whatsmeow.SendRequestExtra{ID: id})
	if err != nil {
		m.dropSend(id)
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
		return &waE2E.Message{AudioMessage: &waE2E.AudioMessage{
			URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
			FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			Mimetype: proto.String(media.MIMEType),
		}}, nil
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
		RETURNING message_uuid`, normalizePhone(toPhone), text, fmt.Sprintf("%d seconds", int(echoMatchWindow.Seconds())))
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return uuid, err
}

// pruneSends drops old send records once a day. Receipts stop matching after that.
func (m *Manager) pruneSends() {
	t := time.NewTicker(24 * time.Hour)
	defer t.Stop()
	for {
		if _, err := m.db.ExecContext(m.ctx, `DELETE FROM whatsapp_linked_sends WHERE created_at < NOW() - INTERVAL '30 days'`); err != nil && m.ctx.Err() == nil {
			m.lo.Error("error pruning linked device sends", "error", err)
		}
		select {
		case <-m.ctx.Done():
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
