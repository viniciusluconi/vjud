package conversation

import (
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/lib/pq"
	"github.com/volatiletech/null/v9"
)

// LastMessage is what the app's list shows of a conversation's last message besides its text: how far it got and
// the kind of its first file.
type LastMessage struct {
	ConversationUUID string `db:"conversation_uuid" json:"conversation_uuid"`
	UUID             string `db:"uuid" json:"uuid"`
	Type             string `db:"type" json:"type"`
	Private          bool   `db:"private" json:"private"`
	Status           string `db:"status" json:"status"`
	// ProviderStatus is how far WhatsApp says it got, or empty.
	ProviderStatus string `db:"provider_status" json:"provider_status"`
	SenderID       int    `db:"sender_id" json:"sender_id"`
	SenderType     string `db:"sender_type" json:"sender_type"`
	ContentType    string `db:"content_type" json:"content_type"`
	FileName       string `db:"file_name" json:"file_name"`
	// Files is how many files it has, without the pictures in the body of an email.
	Files     int       `db:"files" json:"files"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
	// ContactLastSeenAt tells whether a live chat's contact has read it.
	ContactLastSeenAt null.Time `db:"contact_last_seen_at" json:"contact_last_seen_at"`

	// Who the conversation is assigned to decides who can read it.
	AssignedUserID null.Int `db:"assigned_user_id" json:"-"`
	AssignedTeamID null.Int `db:"assigned_team_id" json:"-"`
}

// GetLastMessages returns the last message of each conversation that has one, in no particular order. The caller
// must leave out the conversations the agent cannot read.
func (m *Manager) GetLastMessages(conversationUUIDs []string) ([]LastMessage, error) {
	messages := make([]LastMessage, 0, len(conversationUUIDs))
	if err := m.q.GetLastMessages.Select(&messages, pq.Array(conversationUUIDs)); err != nil {
		m.lo.Error("error fetching last messages", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return messages, nil
}
