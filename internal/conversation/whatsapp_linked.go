package conversation

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
)

// WhatsAppLinkedDevices decides whether an inbox's number can send from a linked
// device of its WhatsApp Business app, which is outside Meta's 24h window, and
// hears what Cloud API says about the number.
type WhatsAppLinkedDevices interface {
	SendCheck(inboxID int, toPhone string) linked.Verdict
	// Unconfirmed reports whether a device sent the message without hearing back from WhatsApp.
	Unconfirmed(messageUUID string) bool
	ReportCloudAPIError(inboxID, code int, detail string)
}

// SetWhatsAppLinkedDevices wires the linked devices after construction. Nil keeps the 24h window strict.
func (m *Manager) SetWhatsAppLinkedDevices(l WhatsAppLinkedDevices) {
	m.whatsappLinked = l
}

// WhatsAppLinkedStatus says whether the inbox sends outside the 24h window through a linked device, and if not, why.
func (m *Manager) WhatsAppLinkedStatus(inboxID int) linked.Verdict {
	if m.whatsappLinked == nil {
		return linked.Verdict{Code: linked.BlockUnlinked}
	}
	return m.whatsappLinked.SendCheck(inboxID, "")
}

// WhatsAppLinkedReady reports whether the inbox sends outside the 24h window through a linked device.
func (m *Manager) WhatsAppLinkedReady(inboxID int) bool {
	return m.WhatsAppLinkedStatus(inboxID).Allowed
}

// WhatsAppLinkedBlockedError is what the agent sees when the linked device cannot start a conversation.
func (m *Manager) WhatsAppLinkedBlockedError(v linked.Verdict) error {
	if v.Code == linked.BlockUnlinked {
		return envelope.NewError(envelope.InputError, m.i18n.T("conversation.whatsapp.error.windowClosed"), nil)
	}
	return envelope.NewError(envelope.InputError, m.whatsAppLinkedBlockedMessage(v), nil)
}

// whatsAppLinkedBlockedMessage tells the agent why the linked device does not send,
// whether that ends on its own, and that a template still goes out.
func (m *Manager) whatsAppLinkedBlockedMessage(v linked.Verdict) string {
	reason := m.i18n.T("conversation.whatsapp.linkedBlocked.reason." + v.Code)
	useTemplate := m.i18n.T("conversation.whatsapp.linkedBlocked.useTemplate")
	// An ended restriction: what it was, and that an admin has to resume.
	if v.Code == linked.BlockAwaitingConfirmation {
		if v.Kind != "" {
			reason = m.i18n.T("conversation.whatsapp.linkedBlocked.reason."+v.Kind) + " " + reason
		}
		return reason + " " + useTemplate
	}
	resume := m.i18n.T("conversation.whatsapp.linkedBlocked.needsConfirmation")
	if v.AutoResume {
		resume = m.i18n.T("conversation.whatsapp.linkedBlocked.autoResume")
	}
	return reason + " " + resume + " " + useTemplate
}

// reportWhatsAppSendError passes what a failed send says about the number to the
// linked devices, and returns the reason to show on the message.
func (m *Manager) reportWhatsAppSendError(inboxID int, err error) string {
	var blocked *linked.BlockedError
	if errors.As(err, &blocked) {
		return m.whatsAppLinkedBlockedMessage(blocked.Verdict)
	}
	if errors.Is(err, linked.ErrNotReady) {
		// The device dropped between queueing and sending.
		return m.whatsAppLinkedBlockedMessage(linked.Verdict{Code: linked.BlockNotConnected, AutoResume: true})
	}
	if errors.Is(err, linked.ErrUnconfirmed) || errors.Is(err, whatsapp.ErrUnconfirmed) {
		return m.i18n.T("conversation.whatsapp.error.sendUnconfirmed")
	}
	var me *whatsapp.MetaAPIError
	if m.whatsappLinked != nil && errors.As(err, &me) {
		m.whatsappLinked.ReportCloudAPIError(inboxID, me.Code, me.Message)
	}
	return m.whatsAppSendFailure(err)
}

// whatsAppSendFailure tells people why a message did not go. The error itself is for the log.
func (m *Manager) whatsAppSendFailure(err error) string {
	if file, ok := errors.AsType[*whatsappChannel.MediaError](err); ok {
		return m.i18n.Ts(file.Key, "name", file.Name, "size", strconv.Itoa(file.MaxMB))
	}
	if me, ok := errors.AsType[*whatsapp.MetaAPIError](err); ok {
		if me.Code == 0 && me.StatusCode == http.StatusUnauthorized {
			return m.i18n.T("conversation.whatsapp.error.accessRefused")
		}
		return m.whatsAppFailure(me.Code)
	}
	if errors.Is(err, linked.ErrNotOnWhatsApp) {
		return m.i18n.T("conversation.whatsapp.error.contactNotOnWhatsApp")
	}
	return m.i18n.T("conversation.whatsapp.error.notSent")
}

// whatsAppFailure explains an error code of Meta.
func (m *Manager) whatsAppFailure(code int) string {
	if text := whatsapp.FailureText(code); text != "" {
		return m.i18n.T(text)
	}
	if code == 0 {
		return m.i18n.T("conversation.whatsapp.error.notSent")
	}
	return m.i18n.Ts("conversation.whatsapp.error.refused", "code", strconv.Itoa(code))
}

// ApplyWhatsAppStatusByUUID records a delivery status of a message the linked device sent by its
// UUID, whatever WhatsApp ID it carries now. The message went out, even if its send had no answer.
func (m *Manager) ApplyWhatsAppStatusByUUID(messageUUID, status string, at time.Time) error {
	if _, err := m.confirmWhatsAppSend(messageUUID, ""); err != nil {
		return err
	}
	var sourceID string
	if err := m.db.Get(&sourceID, `SELECT COALESCE(source_id, '') FROM conversation_messages WHERE uuid = $1`, messageUUID); err != nil {
		return err
	}
	return m.ApplyWhatsAppStatus(sourceID, status, at, "", 0)
}
