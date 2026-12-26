package conversation

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	wmodels "github.com/abhinavxd/libredesk/internal/webhook/models"
)

// WhatsApp files the app does not have. The message is stored all the same, with a notice in place of the file.

// WhatsAppAwaitedMedia returns the UUID of the stored message with this WhatsApp ID whose file is still to come, and
// since when. The UUID is empty when there is none.
func (m *Manager) WhatsAppAwaitedMedia(sourceID string) (string, models.MissingMedia, error) {
	var (
		missing models.MissingMedia
		row     struct {
			UUID    string          `db:"uuid"`
			Missing json.RawMessage `db:"missing"`
		}
	)
	err := m.db.Get(&row, `SELECT uuid, meta->'wa_media_missing' AS missing FROM conversation_messages
		WHERE source_id = $1 AND (meta->'wa_media_missing'->>'reason' = $2 OR meta->'wa_media_missing'->>'type' = $3)
			AND meta->>'deleted_at' IS NULL
		ORDER BY id LIMIT 1`, sourceID, models.MissingMediaPending, models.MissingMediaUnknownType)
	if errors.Is(err, sql.ErrNoRows) {
		return "", missing, nil
	}
	if err != nil {
		return "", missing, fmt.Errorf("looking up whatsapp message awaiting its file: %w", err)
	}
	if err := json.Unmarshal(row.Missing, &missing); err != nil {
		return "", missing, fmt.Errorf("decoding the missing file: %w", err)
	}
	return row.UUID, missing, nil
}

// SetWhatsAppMissingMedia changes what is said about a stored message's missing file.
func (m *Manager) SetWhatsAppMissingMedia(messageUUID string, missing models.MissingMedia) error {
	return m.mergeWhatsAppMeta(m.q.MergeMessageMetaByUUID, messageUUID, map[string]any{models.MetaMissingMedia: missing})
}

// SetWhatsAppCaption puts the caption that came with a stored message's file in place of the app's notice.
func (m *Manager) SetWhatsAppCaption(messageUUID, caption string) error {
	caption = stringutil.SanitizeUTF8(caption)
	if _, err := m.db.Exec(`WITH captioned AS (
			UPDATE conversation_messages
			SET content = $2, text_content = $2, meta = jsonb_set(meta, '{wa_media_missing,notice}', 'false'), updated_at = NOW()
			WHERE uuid = $1 AND (meta->'wa_media_missing'->>'notice')::boolean AND meta->>'deleted_at' IS NULL
			RETURNING id, conversation_id, created_at
		), later AS (
			SELECT COUNT(*) FILTER (WHERE m.type != 'activity') > 0 AS any_message,
				COUNT(*) FILTER (WHERE m.type != 'activity' AND m.private = false) > 0 AS any_interaction
			FROM captioned a
			JOIN conversation_messages m ON m.conversation_id = a.conversation_id AND (m.created_at, m.id) > (a.created_at, a.id)
		)
		UPDATE conversations c
		SET last_message = CASE WHEN l.any_message THEN c.last_message ELSE $2 END, last_interaction = $2
		FROM captioned a, later l
		WHERE c.id = a.conversation_id AND NOT l.any_interaction`, messageUUID, caption); err != nil {
		return fmt.Errorf("adding the caption to its message: %w", err)
	}
	return nil
}

// AttachWhatsAppMedia gives a stored message the file it was waiting for, in place of the notice, and adds patch to its meta.
func (m *Manager) AttachWhatsAppMedia(messageUUID string, files attachment.Attachments, patch map[string]any) error {
	message, err := m.GetMessage(messageUUID)
	if err != nil {
		return err
	}
	message.Attachments = files
	if err := m.uploadMessageAttachments(&message); err != nil {
		return fmt.Errorf("uploading whatsapp attachments: %w", err)
	}
	preview := ""
	if len(message.Media) > 0 {
		preview = m.getMediaPreview(message.Media[0])
	}
	if patch == nil {
		patch = map[string]any{}
	}
	meta, err := json.Marshal(patch)
	if err != nil {
		return err
	}

	tx, err := m.db.Beginx()
	if err != nil {
		return fmt.Errorf("beginning transaction: %w", err)
	}
	defer tx.Rollback()

	var row struct {
		ID             int  `db:"id"`
		PreviewUpdated bool `db:"preview_updated"`
	}
	// The list shows the file only when the message had no caption and is still the last one.
	if err := tx.Get(&row, `WITH waiting AS (
			SELECT id, COALESCE((meta->'wa_media_missing'->>'notice')::boolean, false) AS notice
			FROM conversation_messages WHERE uuid = $1 AND meta ? 'wa_media_missing' AND meta->>'deleted_at' IS NULL
			FOR UPDATE
		), arrived AS (
			UPDATE conversation_messages m
			SET content = CASE WHEN w.notice THEN '' ELSE m.content END,
				text_content = CASE WHEN w.notice THEN '' ELSE m.text_content END,
				meta = (m.meta - 'wa_media_missing') || $2::jsonb,
				updated_at = NOW()
			FROM waiting w WHERE m.id = w.id
			RETURNING m.id, m.conversation_id, m.created_at, w.notice
		), later AS (
			SELECT COUNT(*) FILTER (WHERE m.type != 'activity') > 0 AS any_message,
				COUNT(*) FILTER (WHERE m.type != 'activity' AND m.private = false) > 0 AS any_interaction
			FROM arrived a
			JOIN conversation_messages m ON m.conversation_id = a.conversation_id AND (m.created_at, m.id) > (a.created_at, a.id)
		), preview AS (
			UPDATE conversations c
			SET last_message = CASE WHEN l.any_message THEN c.last_message ELSE $3 END, last_interaction = $3
			FROM arrived a, later l
			WHERE c.id = a.conversation_id AND a.notice AND NOT l.any_interaction
		)
		SELECT a.id, a.notice AND NOT l.any_message AS preview_updated FROM arrived a CROSS JOIN later l`,
		messageUUID, meta, preview); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			m.lo.Info("whatsapp file arrived for a message that no longer waits for it", "message_uuid", messageUUID)
			return nil
		}
		return fmt.Errorf("adding the file to its message: %w", err)
	}
	if err := m.mediaStore.LinkMessageMediaTx(tx, row.ID, message.Media, nil /** inlineUUIDs **/, 0 /** uploadedBy **/); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("committing the file of a whatsapp message: %w", err)
	}

	stored, err := m.GetMessage(messageUUID)
	if err != nil {
		return err
	}
	m.BroadcastMessageUpdate(stored.ConversationUUID, stored.UUID, map[string]any{
		"content":      stored.Content,
		"text_content": stored.TextContent,
		"meta":         stripCSATUUID(stored.Meta),
		"attachments":  stored.Attachments,
	})
	if row.PreviewUpdated {
		m.BroadcastConversationUpdate(stored.ConversationUUID, map[string]any{"last_message": preview})
	}
	m.webhookStore.TriggerEvent(wmodels.EventMessageUpdated, stored)
	return nil
}
