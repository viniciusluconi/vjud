package conversation

import (
	"time"
)

// WhatsAppLinkedDevices reports whether an inbox's number can send from a linked
// device of its WhatsApp Business app, which is outside Meta's 24h window.
type WhatsAppLinkedDevices interface {
	Ready(inboxID int) bool
}

// SetWhatsAppLinkedDevices wires the linked devices after construction. Nil keeps the 24h window strict.
func (m *Manager) SetWhatsAppLinkedDevices(l WhatsAppLinkedDevices) {
	m.whatsappLinked = l
}

// WhatsAppLinkedReady reports whether the inbox sends outside the 24h window through a linked device.
func (m *Manager) WhatsAppLinkedReady(inboxID int) bool {
	return m.whatsappLinked != nil && m.whatsappLinked.Ready(inboxID)
}

// ApplyWhatsAppStatusByUUID records a delivery status of a message by its UUID,
// whatever WhatsApp ID it carries now.
func (m *Manager) ApplyWhatsAppStatusByUUID(messageUUID, status string, at time.Time) error {
	var sourceID string
	if err := m.db.Get(&sourceID, `SELECT COALESCE(source_id, '') FROM conversation_messages WHERE uuid = $1`, messageUUID); err != nil {
		return err
	}
	return m.ApplyWhatsAppStatus(sourceID, status, at, "", 0)
}
