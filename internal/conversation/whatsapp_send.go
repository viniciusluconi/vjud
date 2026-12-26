package conversation

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/inbox"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/google/uuid"
)

// sendRetryPause holds a sender back while the database takes no writes.
const sendRetryPause = time.Second

// errSendNotStarted means nothing was sent and the message stays in the queue.
var errSendNotStarted = errors.New("the message was not sent")

// sendWhatsApp sends a message once. When the app stopped in the middle of an earlier try, WhatsApp may have the
// message already: the linked device sends it under the same ID, and Cloud API, which has no way to ask, does not
// send it again. Its delivery status corrects the message (see ClaimWhatsAppMessage).
func (m *Manager) sendWhatsApp(inb inbox.Inbox, message models.Message, outbound models.OutboundMessage) error {
	if IsWhatsAppMessageID(message.SourceID.String) {
		return nil
	}
	var meta struct {
		StartedAt *time.Time               `json:"wa_send_started_at"`
		WhatsApp  whatsappChannel.SendMeta `json:"whatsapp"`
	}
	if len(message.Meta) > 0 {
		if err := json.Unmarshal(message.Meta, &meta); err != nil {
			return fmt.Errorf("parsing whatsapp message meta: %w", err)
		}
	}
	if meta.StartedAt != nil && !meta.WhatsApp.ViaLinkedDevice {
		return fmt.Errorf("%w: the app stopped while sending it at %s", whatsapp.ErrUnconfirmed, meta.StartedAt.Format(time.RFC3339))
	}
	res, err := m.q.BeginWhatsAppSend.Exec(message.ID)
	if err != nil {
		m.lo.Error("error noting the start of a whatsapp send, trying again later", "message_uuid", message.UUID, "error", err)
		time.Sleep(sendRetryPause)
		return errSendNotStarted
	}
	// Sent, deleted or refused while it waited in the queue.
	if n, _ := res.RowsAffected(); n == 0 {
		return errSendNotStarted
	}
	err = inb.Send(outbound)
	if errors.Is(err, whatsapp.ErrUnconfirmed) {
		// Its delivery status may have come while the answer was awaited.
		var status string
		if dbErr := m.db.Get(&status, `SELECT status FROM conversation_messages WHERE id = $1`, message.ID); dbErr == nil && status == models.MessageStatusSent {
			return nil
		}
	}
	return err
}

// ClaimWhatsAppMessage gives a message the WhatsApp ID its send never brought, because the answer did not come or
// the app stopped. The delivery status that carries the ID names the message by UUID.
func (m *Manager) ClaimWhatsAppMessage(messageUUID, sourceID string) (bool, error) {
	if _, err := uuid.Parse(messageUUID); err != nil || sourceID == "" {
		return false, nil
	}
	return m.confirmWhatsAppSend(messageUUID, sourceID)
}

func (m *Manager) confirmWhatsAppSend(messageUUID, sourceID string) (bool, error) {
	var old struct {
		ID     int    `db:"id"`
		Status string `db:"status"`
	}
	if err := m.q.ConfirmWhatsAppSend.Get(&old, messageUUID, sourceID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, nil
		}
		return false, fmt.Errorf("confirming whatsapp send: %w", err)
	}
	// A send in progress finishes by itself; one that failed is over.
	_, sending := m.outgoingProcessingMessages.Load(old.ID)
	if old.Status == models.MessageStatusSent || sending && old.Status == models.MessageStatusPending {
		return true, nil
	}
	m.lo.Info("whatsapp confirmed a message whose send had no answer", "message_uuid", messageUUID, "status", old.Status)
	message, err := m.GetMessage(messageUUID)
	if err != nil {
		return true, err
	}
	m.finishSend(message)
	return true, nil
}

// RetryMessage queues a failed message again. On WhatsApp it takes the way that is open now: since the first try
// the 24 hours may have passed, or the contact may have written.
func (m *Manager) RetryMessage(message models.Message) error {
	patch, err := m.whatsAppRetryRoute(message)
	if err != nil {
		return err
	}
	return m.markMessageAsPending(message.UUID, patch)
}

func (m *Manager) whatsAppRetryRoute(message models.Message) (json.RawMessage, error) {
	same := json.RawMessage(`{}`)
	meta := map[string]any{}
	if err := json.Unmarshal(message.Meta, &meta); err != nil || meta["whatsapp"] == nil || extractInt(meta, "whatsapp_template_id") > 0 {
		return same, nil
	}
	// Only the linked device can send it again without the contact seeing it twice.
	if m.whatsappLinked != nil && m.whatsappLinked.Unconfirmed(message.UUID) {
		return same, nil
	}
	var conv struct {
		InboxID   int `db:"inbox_id"`
		ContactID int `db:"contact_id"`
	}
	if err := m.q.GetConversationInboxContact.Get(&conv, message.ConversationUUID); err != nil {
		m.lo.Error("error fetching conversation inbox and contact", "conversation_uuid", message.ConversationUUID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	inboxRecord, err := m.inboxStore.GetDBRecord(conv.InboxID)
	if err != nil {
		return nil, err
	}
	route := map[string]any{"reply_to": meta["reply_to"]}
	if _, err := m.prepareWhatsAppOutbound(inboxRecord, message.ConversationUUID, message.Content, make([]mmodels.Media, len(message.Attachments)), route); err != nil {
		return nil, err
	}
	delete(route, "reply_to")
	return json.Marshal(route)
}
