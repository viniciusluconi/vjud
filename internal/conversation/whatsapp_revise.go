package conversation

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
)

// RevokeWhatsAppMessage shows a message as deleted, as WhatsApp does once its sender deletes it for everyone.
// A message Libredesk does not have, or shows as deleted already, is skipped.
func (m *Manager) RevokeWhatsAppMessage(sourceID, messageType string, at time.Time) error {
	return m.reviseWhatsAppMessage(sourceID, messageType, m.i18n.T("conversation.message.deleted"), "deleted_at", at)
}

// EditWhatsAppMessage replaces a message's text with what its sender edited it to. It reports whether Libredesk has the message.
func (m *Manager) EditWhatsAppMessage(sourceID, messageType, text string, at time.Time) (bool, error) {
	if sourceID == "" {
		return false, nil
	}
	var id int
	if err := m.q.GetMessageIDBySourceID.Get(&id, sourceID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, nil
		}
		return false, fmt.Errorf("looking up edited whatsapp message: %w", err)
	}
	return true, m.reviseWhatsAppMessage(sourceID, messageType, strings.TrimSpace(text), "edited_at", at)
}

func (m *Manager) reviseWhatsAppMessage(sourceID, messageType, text, metaKey string, at time.Time) error {
	if sourceID == "" {
		return nil
	}
	if at.IsZero() {
		at = time.Now()
	}
	patch, err := json.Marshal(map[string]string{metaKey: at.UTC().Format(time.RFC3339)})
	if err != nil {
		return err
	}
	var row struct {
		UUID             string          `db:"uuid"`
		ConversationUUID string          `db:"conversation_uuid"`
		Meta             json.RawMessage `db:"meta"`
		PreviewUpdated   bool            `db:"preview_updated"`
	}
	if err := m.q.ReviseWhatsAppMessage.Get(&row, sourceID, messageType, text, string(patch)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			m.lo.Info("whatsapp message to revise not found or already revised", "source_id", sourceID, "change", metaKey)
			return nil
		}
		m.lo.Error("error revising whatsapp message", "source_id", sourceID, "change", metaKey, "error", err)
		return err
	}
	m.BroadcastMessageUpdate(row.ConversationUUID, row.UUID, map[string]any{
		"content":      text,
		"text_content": text,
		"content_type": models.ContentTypeText,
		"meta":         stripCSATUUID(row.Meta),
	})
	if row.PreviewUpdated {
		m.BroadcastConversationUpdate(row.ConversationUUID, map[string]any{"last_message": text})
	}
	return nil
}
