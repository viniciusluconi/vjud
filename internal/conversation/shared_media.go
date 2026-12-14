package conversation

import (
	"regexp"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/envelope"
)

const (
	// maxSharedFiles and maxSharedLinkMessages cap what the "Media, links and docs" panel lists.
	maxSharedFiles        = 1000
	maxSharedLinkMessages = 500
	// maxSharedLinkText caps the message text shown under each link, in characters.
	maxSharedLinkText = 300
)

// linkPattern finds web addresses written in a message: with a scheme, or starting with "www.".
var linkPattern = regexp.MustCompile(`(?i)\b(?:https?://|www\.)[^\s<>"'` + "`" + `]+`)

// SharedFile is a file sent or received in a conversation.
type SharedFile struct {
	MessageUUID string                `json:"message_uuid"`
	CreatedAt   time.Time             `json:"created_at"`
	Type        string                `json:"type"`
	SenderID    int                   `json:"sender_id"`
	SenderName  string                `json:"sender_name"`
	Attachment  attachment.Attachment `json:"attachment"`
}

// SharedLink is a web address written in a conversation, with the text of its message.
type SharedLink struct {
	MessageUUID string    `json:"message_uuid"`
	CreatedAt   time.Time `json:"created_at"`
	Type        string    `json:"type"`
	SenderID    int       `json:"sender_id"`
	SenderName  string    `json:"sender_name"`
	URL         string    `json:"url"`
	Text        string    `json:"text"`
}

// SharedMedia is what a conversation's "Media, links and docs" panel lists, newest first.
type SharedMedia struct {
	Files []SharedFile `json:"files"`
	Links []SharedLink `json:"links"`
}

type sharedFileRow struct {
	MessageUUID string    `db:"message_uuid"`
	CreatedAt   time.Time `db:"created_at"`
	Type        string    `db:"type"`
	SenderID    int       `db:"sender_id"`
	SenderName  string    `db:"sender_name"`
	Name        string    `db:"name"`
	ContentType string    `db:"content_type"`
	UUID        string    `db:"uuid"`
	Size        int       `db:"size"`
	Disposition string    `db:"disposition"`
}

type linkMessageRow struct {
	MessageUUID string    `db:"message_uuid"`
	CreatedAt   time.Time `db:"created_at"`
	Type        string    `db:"type"`
	SenderID    int       `db:"sender_id"`
	SenderName  string    `db:"sender_name"`
	TextContent string    `db:"text_content"`
}

// GetConversationSharedMedia returns the files and web addresses shared in a conversation, without its private notes.
func (m *Manager) GetConversationSharedMedia(conversationUUID string) (SharedMedia, error) {
	shared := SharedMedia{Files: []SharedFile{}, Links: []SharedLink{}}

	var fileRows []sharedFileRow
	if err := m.q.GetConversationSharedFiles.Select(&fileRows, conversationUUID, maxSharedFiles); err != nil {
		m.lo.Error("error fetching conversation shared files", "conversation_uuid", conversationUUID, "error", err)
		return shared, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	attachments := make(attachment.Attachments, len(fileRows))
	for i, row := range fileRows {
		attachments[i] = attachment.Attachment{
			Name:        row.Name,
			ContentType: row.ContentType,
			UUID:        row.UUID,
			Size:        row.Size,
			Disposition: row.Disposition,
		}
	}
	m.SignAttachmentURLs(attachments)
	for i, row := range fileRows {
		shared.Files = append(shared.Files, SharedFile{
			MessageUUID: row.MessageUUID,
			CreatedAt:   row.CreatedAt,
			Type:        row.Type,
			SenderID:    row.SenderID,
			SenderName:  row.SenderName,
			Attachment:  attachments[i],
		})
	}

	var linkRows []linkMessageRow
	if err := m.q.GetConversationLinkMessages.Select(&linkRows, conversationUUID, maxSharedLinkMessages); err != nil {
		m.lo.Error("error fetching conversation link messages", "conversation_uuid", conversationUUID, "error", err)
		return shared, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	for _, row := range linkRows {
		text := truncateRunes(strings.TrimSpace(row.TextContent), maxSharedLinkText)
		for _, link := range extractLinks(row.TextContent) {
			shared.Links = append(shared.Links, SharedLink{
				MessageUUID: row.MessageUUID,
				CreatedAt:   row.CreatedAt,
				Type:        row.Type,
				SenderID:    row.SenderID,
				SenderName:  row.SenderName,
				URL:         link,
				Text:        text,
			})
		}
	}
	return shared, nil
}

// extractLinks returns the web addresses in text, in order and once each. Punctuation that ends a
// sentence is not part of the address, nor is a closing bracket the address did not open, and an
// address written without a scheme gets "https://".
func extractLinks(text string) []string {
	var links []string
	seen := map[string]bool{}
	for _, match := range linkPattern.FindAllString(text, -1) {
		link := trimLinkEnd(match)
		if !strings.Contains(link, ".") {
			continue
		}
		if !strings.HasPrefix(strings.ToLower(link), "http") {
			link = "https://" + link
		}
		if seen[link] {
			continue
		}
		seen[link] = true
		links = append(links, link)
	}
	return links
}

func trimLinkEnd(link string) string {
	pairs := map[byte]byte{')': '(', ']': '[', '}': '{'}
	for len(link) > 0 {
		last := link[len(link)-1]
		if strings.IndexByte(".,;:!?*_~", last) >= 0 {
			link = link[:len(link)-1]
			continue
		}
		if open, ok := pairs[last]; ok && strings.Count(link, string(open)) < strings.Count(link, string(last)) {
			link = link[:len(link)-1]
			continue
		}
		break
	}
	return link
}
