package conversation

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	srmodels "github.com/abhinavxd/libredesk/internal/search/models"
	"github.com/lib/pq"
)

// The tabs, senders and orders of the "Media" screen.
const (
	SharedKindMedia = "media"
	SharedKindDocs  = "docs"
	SharedKindLinks = "links"

	SharedSentByMe     = "me"
	SharedSentByOthers = "others"

	SharedSortNewest  = "newest"
	SharedSortOldest  = "oldest"
	SharedSortLargest = "largest"

	maxSharedListPage = 100
	maxSharedListTerm = 200
	// maxSharedCaption caps the caption kept for each file, in characters.
	maxSharedCaption = 300
)

// SharedListQuery asks for a page of the files or links shared in the conversations an agent can read.
type SharedListQuery struct {
	Kind     string
	Term     string
	SentBy   string
	Sort     string
	Cursor   string
	PageSize int
	Scope    srmodels.ReadScope
}

// SharedListItem is a file, or a message with web addresses, and the conversation it is in.
type SharedListItem struct {
	MessageUUID      string    `json:"message_uuid"`
	ConversationUUID string    `json:"conversation_uuid"`
	ContactName      string    `json:"contact_name"`
	CreatedAt        time.Time `json:"created_at"`
	Type             string    `json:"type"`
	SenderID         int       `json:"sender_id"`
	SenderName       string    `json:"sender_name"`
	SenderAvatarURL  string    `json:"sender_avatar_url"`
	// Text is the caption of a file or the message around a link.
	Text string `json:"text"`
	// CanReply is whether WhatsApp would take a reply quoting the message now.
	CanReply bool `json:"can_reply"`
	// Reactions are those of a file's message, as its conversation shows them.
	Reactions  json.RawMessage        `json:"reactions,omitempty"`
	Attachment *attachment.Attachment `json:"attachment,omitempty"`
	URL        string                 `json:"url,omitempty"`
}

type sharedListRow struct {
	Position         int64           `db:"position"`
	MessageUUID      string          `db:"message_uuid"`
	CreatedAt        time.Time       `db:"created_at"`
	Type             string          `db:"type"`
	SenderID         int             `db:"sender_id"`
	SenderName       string          `db:"sender_name"`
	SenderAvatarURL  string          `db:"sender_avatar_url"`
	TextContent      string          `db:"text_content"`
	ConversationUUID string          `db:"conversation_uuid"`
	ContactName      string          `db:"contact_name"`
	CanReply         bool            `db:"can_reply"`
	Reactions        json.RawMessage `db:"reactions"`
	Name             string          `db:"name"`
	ContentType      string          `db:"content_type"`
	UUID             string          `db:"uuid"`
	Size             int             `db:"size"`
	Disposition      string          `db:"disposition"`
}

// sharedListCursor is the last row of a page: rows are told apart by position when the date or size is the same.
type sharedListCursor struct {
	Sort      string    `json:"sort"`
	CreatedAt time.Time `json:"created_at"`
	Size      int       `json:"size"`
	Position  int64     `json:"position"`
}

// ListSharedFiles returns a page of the photos and videos, documents or links shared in the
// conversations the agent can read, whether there are more, and the cursor of the next page.
func (m *Manager) ListSharedFiles(q SharedListQuery) ([]SharedListItem, bool, string, error) {
	invalid := envelope.NewError(envelope.InputError, m.i18n.T("globals.messages.invalidFilters"), nil)
	failed := envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)

	links := q.Kind == SharedKindLinks
	if !links && q.Kind != SharedKindMedia && q.Kind != SharedKindDocs {
		return nil, false, "", invalid
	}
	if q.SentBy != "" && q.SentBy != SharedSentByMe && q.SentBy != SharedSentByOthers {
		return nil, false, "", invalid
	}
	if q.Sort == "" {
		q.Sort = SharedSortNewest
	}
	if q.PageSize < 1 || q.PageSize > maxSharedListPage {
		q.PageSize = maxSharedListPage
	}
	term := truncateRunes(strings.TrimSpace(q.Term), maxSharedListTerm)

	args := []any{
		q.Scope.UserID, q.Scope.Read, q.Scope.ReadAll, q.Scope.ReadAssigned,
		q.Scope.ReadTeamAll, q.Scope.ReadTeamInbox, q.Scope.ReadUnassigned, pq.Array(q.Scope.TeamIDs),
	}
	base := m.q.ListSharedLinkMessages
	if !links {
		base = m.q.ListSharedFiles
		args = append(args, q.Kind)
	}
	args = append(args, term, dbutil.ContainsPattern(term), q.SentBy)
	tail, pageArgs, err := sharedListPage(q, links, len(args)+1)
	if err != nil {
		m.lo.Debug("invalid shared files page", "error", err)
		return nil, false, "", invalid
	}

	var rows []sharedListRow
	if err := m.db.Select(&rows, fmt.Sprintf(base, tail), append(args, pageArgs...)...); err != nil {
		m.lo.Error("error listing shared files", "kind", q.Kind, "error", err)
		return nil, false, "", failed
	}

	var next string
	hasMore := len(rows) > q.PageSize
	if hasMore {
		rows = rows[:q.PageSize]
		last := rows[len(rows)-1]
		data, err := json.Marshal(sharedListCursor{Sort: q.Sort, CreatedAt: last.CreatedAt, Size: last.Size, Position: last.Position})
		if err != nil {
			m.lo.Error("error encoding shared files cursor", "error", err)
			return nil, false, "", failed
		}
		next = base64.RawURLEncoding.EncodeToString(data)
	}
	if links {
		return sharedLinkItems(rows), hasMore, next, nil
	}
	return m.sharedFileItems(rows), hasMore, next, nil
}

// sharedListPage returns the cursor, order and limit of a page, numbering its parameters from first.
func sharedListPage(q SharedListQuery, links bool, first int) (string, []any, error) {
	column, operator, direction := "m.created_at", "<", "DESC"
	position := "md.id"
	if links {
		position = "m.id"
	}
	switch q.Sort {
	case SharedSortNewest:
	case SharedSortOldest:
		operator, direction = ">", "ASC"
	case SharedSortLargest:
		if links {
			return "", nil, fmt.Errorf("links have no size")
		}
		column = "COALESCE(md.size, 0)"
	default:
		return "", nil, fmt.Errorf("invalid sort %q", q.Sort)
	}

	var (
		where string
		args  []any
	)
	if q.Cursor != "" {
		var cursor sharedListCursor
		data, err := base64.RawURLEncoding.DecodeString(q.Cursor)
		if err != nil {
			return "", nil, fmt.Errorf("decoding cursor: %w", err)
		}
		if err := json.Unmarshal(data, &cursor); err != nil {
			return "", nil, fmt.Errorf("reading cursor: %w", err)
		}
		if cursor.Sort != q.Sort || cursor.Position < 1 {
			return "", nil, fmt.Errorf("cursor of another list")
		}
		cast := "timestamptz"
		var value any = cursor.CreatedAt
		if q.Sort == SharedSortLargest {
			cast, value = "int", cursor.Size
		}
		where = fmt.Sprintf("AND (%s, %s) %s ($%d::%s, $%d::bigint) ", column, position, operator, first, cast, first+1)
		args = append(args, value, cursor.Position)
		first += 2
	}
	tail := fmt.Sprintf("%sORDER BY %s %s, %s %s LIMIT $%d", where, column, direction, position, direction, first)
	return tail, append(args, q.PageSize+1), nil
}

func (r sharedListRow) item() SharedListItem {
	return SharedListItem{
		MessageUUID:      r.MessageUUID,
		ConversationUUID: r.ConversationUUID,
		ContactName:      r.ContactName,
		CreatedAt:        r.CreatedAt,
		Type:             r.Type,
		SenderID:         r.SenderID,
		SenderName:       r.SenderName,
		SenderAvatarURL:  r.SenderAvatarURL,
		CanReply:         r.CanReply,
		Reactions:        r.Reactions,
	}
}

func (m *Manager) sharedFileItems(rows []sharedListRow) []SharedListItem {
	attachments := make(attachment.Attachments, len(rows))
	for i, row := range rows {
		attachments[i] = attachment.Attachment{
			Name:        row.Name,
			ContentType: row.ContentType,
			UUID:        row.UUID,
			Size:        row.Size,
			Disposition: row.Disposition,
		}
	}
	m.SignAttachmentURLs(attachments)
	items := make([]SharedListItem, len(rows))
	for i, row := range rows {
		items[i] = row.item()
		items[i].Text = truncateRunes(strings.TrimSpace(row.TextContent), maxSharedCaption)
		items[i].Attachment = &attachments[i]
	}
	return items
}

// sharedLinkItems lists each address of each message, so a page can hold more items than messages.
func sharedLinkItems(rows []sharedListRow) []SharedListItem {
	items := make([]SharedListItem, 0, len(rows))
	for _, row := range rows {
		text := truncateRunes(strings.TrimSpace(row.TextContent), maxSharedLinkText)
		for _, link := range extractLinks(row.TextContent) {
			item := row.item()
			item.Text = text
			item.URL = link
			items = append(items, item)
		}
	}
	return items
}
