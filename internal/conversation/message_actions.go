package conversation

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/volatiletech/null/v9"
)

// whatsAppMessageIDPrefix starts every message ID WhatsApp issues. Imported history carries other IDs, which WhatsApp cannot quote or react to.
const whatsAppMessageIDPrefix = "wamid."

// replyRefTextLimit caps the quoted text kept in a reply. WhatsApp shows three lines of it at most.
const replyRefTextLimit = 300

// IsWhatsAppMessageID reports whether a source ID is a message ID WhatsApp issued.
func IsWhatsAppMessageID(sourceID string) bool {
	return strings.HasPrefix(sourceID, whatsAppMessageIDPrefix)
}

func whatsAppLinked(sourceID null.String) bool {
	return IsWhatsAppMessageID(sourceID.String)
}

type replyRefRow struct {
	UUID             string          `db:"uuid"`
	ConversationID   int             `db:"conversation_id"`
	SourceID         string          `db:"source_id"`
	Type             string          `db:"type"`
	Private          bool            `db:"private"`
	ContentType      string          `db:"content_type"`
	Content          string          `db:"content"`
	TextContent      string          `db:"text_content"`
	Meta             json.RawMessage `db:"meta"`
	SenderID         int             `db:"sender_id"`
	Author           string          `db:"author"`
	MediaContentType string          `db:"media_content_type"`
	MediaFilename    string          `db:"media_filename"`
}

func (r replyRefRow) ref() models.ReplyRef {
	ref := models.ReplyRef{
		UUID:     r.UUID,
		SourceID: r.SourceID,
		From:     ParticipantFor(r.Type),
		Author:   r.Author,
		Text:     truncateRunes(strings.TrimSpace(r.TextContent), replyRefTextLimit),
	}
	if ref.From == models.ParticipantAgent {
		ref.UserID = r.SenderID
	}
	if metaString(r.Meta, "deleted_at") != "" {
		ref.Text, ref.Deleted = "", true
		return ref
	}
	msg := models.Message{Meta: r.Meta}
	if msg.IsNotice() {
		ref.Text = ""
	}
	filename := r.MediaFilename
	if r.MediaContentType != "" {
		ref.Media = MediaKind(r.MediaContentType, ref.Text != "")
	} else if missing := msg.MissingMedia(); missing != nil {
		ref.Media, filename = missing.Type, missing.Filename
	}
	if ref.Media == "document" {
		ref.FileName = filename
	}
	return ref
}

// ParticipantFor returns who wrote a message of this type: the contact or the business.
func ParticipantFor(messageType string) string {
	if messageType == models.MessageIncoming {
		return models.ParticipantContact
	}
	return models.ParticipantAgent
}

// MediaKind names a file the way a WhatsApp quote shows it. A WebP picture without a caption is a sticker.
func MediaKind(contentType string, hasCaption bool) string {
	contentType = strings.ToLower(contentType)
	switch {
	case contentType == "image/webp" && !hasCaption:
		return "sticker"
	case strings.HasPrefix(contentType, "image/"):
		return "image"
	case strings.HasPrefix(contentType, "video/"):
		return "video"
	case strings.HasPrefix(contentType, "audio/"):
		return "audio"
	}
	return "document"
}

func truncateRunes(s string, limit int) string {
	if utf8.RuneCountInString(s) <= limit {
		return s
	}
	runes := []rune(s)
	return strings.TrimSpace(string(runes[:limit])) + "…"
}

func metaString(meta json.RawMessage, key string) string {
	if len(meta) == 0 {
		return ""
	}
	var m map[string]any
	if err := json.Unmarshal(meta, &m); err != nil {
		return ""
	}
	switch v := m[key].(type) {
	case string:
		return v
	case nil:
		return ""
	default:
		b, _ := json.Marshal(v)
		return string(b)
	}
}

// ReplyRefForMessage returns the quote for a reply to a message of the conversation. Private notes and activity cannot be quoted.
func (m *Manager) ReplyRefForMessage(conversationID int, messageUUID string) (models.ReplyRef, error) {
	var row replyRefRow
	if err := m.q.GetReplyRefByUUID.Get(&row, messageUUID); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error fetching quoted message", "message_uuid", messageUUID, "error", err)
			return models.ReplyRef{}, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
		}
		return models.ReplyRef{}, envelope.NewError(envelope.NotFoundError, m.i18n.T("conversation.reply.messageNotFound"), nil)
	}
	if row.ConversationID != conversationID || row.Private || (row.Type != models.MessageIncoming && row.Type != models.MessageOutgoing) {
		return models.ReplyRef{}, envelope.NewError(envelope.InputError, m.i18n.T("conversation.reply.messageNotFound"), nil)
	}
	return row.ref(), nil
}

// ReplyRefForSourceID returns the quote for a message WhatsApp named in a reply, marked missing when Libredesk does not have it.
func (m *Manager) ReplyRefForSourceID(sourceID string) models.ReplyRef {
	var row replyRefRow
	if err := m.q.GetReplyRefBySourceID.Get(&row, sourceID); err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			m.lo.Error("error fetching quoted whatsapp message", "source_id", sourceID, "error", err)
		}
		return models.ReplyRef{SourceID: sourceID, Missing: true}
	}
	return row.ref()
}

// replyRefFromMeta reads the quote a reply carries in its meta, as set by the send handler or decoded from JSON.
func replyRefFromMeta(meta map[string]any) (models.ReplyRef, bool) {
	switch v := meta["reply_to"].(type) {
	case models.ReplyRef:
		return v, true
	case *models.ReplyRef:
		if v != nil {
			return *v, true
		}
	case map[string]any:
		raw, err := json.Marshal(v)
		if err != nil {
			return models.ReplyRef{}, false
		}
		var ref models.ReplyRef
		if err := json.Unmarshal(raw, &ref); err == nil {
			return ref, true
		}
	}
	return models.ReplyRef{}, false
}

// SetReaction replaces a participant's reaction on a message, or takes it back when the emoji is empty, and broadcasts the change.
func (m *Manager) SetReaction(messageID int, reaction models.Reaction) error {
	return m.setReaction(messageID, reaction, "")
}

// setReaction changes nothing unless the participant's reaction is still onlyIfEmoji, when that is set.
func (m *Manager) setReaction(messageID int, reaction models.Reaction, onlyIfEmoji string) error {
	items := []byte("[]")
	if reaction.Emoji != "" {
		if reaction.At == "" {
			reaction.At = time.Now().UTC().Format(time.RFC3339)
		}
		b, err := json.Marshal([]models.Reaction{reaction})
		if err != nil {
			return err
		}
		items = b
	}
	var row struct {
		UUID             string          `db:"uuid"`
		ConversationUUID string          `db:"conversation_uuid"`
		Meta             json.RawMessage `db:"meta"`
	}
	if err := m.q.SetMessageReaction.Get(&row, messageID, reaction.From, string(items), onlyIfEmoji); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrMessageNotFound
		}
		m.lo.Error("error saving message reaction", "message_id", messageID, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	m.BroadcastMessageUpdate(row.ConversationUUID, row.UUID, map[string]any{"meta": stripCSATUUID(row.Meta)})
	return nil
}

// ApplyWhatsAppReaction records a reaction WhatsApp reported on one of its messages. A reaction to a message Libredesk does not have is skipped.
func (m *Manager) ApplyWhatsAppReaction(targetSourceID, from, emoji string, at time.Time) error {
	if targetSourceID == "" {
		return nil
	}
	var id int
	if err := m.q.GetMessageIDBySourceID.Get(&id, targetSourceID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			m.lo.Debug("skipping whatsapp reaction to an unknown message", "source_id", targetSourceID)
			return nil
		}
		m.lo.Error("error looking up reacted whatsapp message", "source_id", targetSourceID, "error", err)
		return err
	}
	if at.IsZero() {
		at = time.Now()
	}
	return m.SetReaction(id, models.Reaction{Emoji: emoji, From: from, At: at.UTC().Format(time.RFC3339)})
}

// whatsAppReactionSend is a reaction sent to WhatsApp, kept until its status arrives.
type whatsAppReactionSend struct {
	messageID int
	emoji     string
	at        time.Time
}

// whatsAppReactionStatusTTL is how long a sent reaction waits for its status. WhatsApp reports a reaction as sent or failed within seconds.
const whatsAppReactionStatusTTL = time.Hour

// RememberWhatsAppReaction keeps a reaction's WhatsApp message ID, so its status is not taken for an unknown message's.
func (m *Manager) RememberWhatsAppReaction(sourceID string, messageID int, emoji string) {
	if sourceID == "" {
		return
	}
	now := time.Now()
	m.reactionSends.Range(func(k, v any) bool {
		if now.Sub(v.(whatsAppReactionSend).at) > whatsAppReactionStatusTTL {
			m.reactionSends.Delete(k)
		}
		return true
	})
	m.reactionSends.Store(sourceID, whatsAppReactionSend{messageID: messageID, emoji: emoji, at: now})
}

// applyWhatsAppReactionStatus reports whether a status belongs to a reaction sent from Libredesk. A reaction WhatsApp failed to deliver is taken back, unless the business has reacted again since.
func (m *Manager) applyWhatsAppReactionStatus(sourceID, status string) bool {
	v, ok := m.reactionSends.Load(sourceID)
	if !ok {
		return false
	}
	if status != WhatsAppStatusFailed {
		return true
	}
	m.reactionSends.Delete(sourceID)
	send := v.(whatsAppReactionSend)
	m.lo.Warn("whatsapp reaction delivery failed", "source_id", sourceID, "message_id", send.messageID)
	if send.emoji == "" {
		return true
	}
	if err := m.setReaction(send.messageID, models.Reaction{From: models.ParticipantAgent}, send.emoji); err != nil && !errors.Is(err, ErrMessageNotFound) {
		m.lo.Error("error taking back failed whatsapp reaction", "message_id", send.messageID, "error", err)
	}
	return true
}
