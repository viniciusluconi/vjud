package conversation

import (
	"database/sql"
	"errors"
	"slices"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	wsmodels "github.com/abhinavxd/libredesk/internal/ws/models"
	"github.com/volatiletech/null/v9"
)

// How long a conversation can be muted for, as WhatsApp offers. MuteOff takes the mute off.
const (
	MuteOff      = "off"
	MuteEightHrs = "8h"
	MuteWeek     = "1w"
	MuteAlways   = "always"
)

// mutedForever is when "always" ends. JSON holds no year after 9999.
var mutedForever = time.Date(9999, time.January, 1, 0, 0, 0, 0, time.UTC)

// ListScope narrows the conversations an agent may read by what is only theirs. What they archived is in no list but
// that of the archived ones.
type ListScope struct {
	Unread    bool
	Favorites bool
	Archived  bool
}

// where returns the scope's conditions. $1 is the viewing agent.
func (s ListScope) where() string {
	where := notArchivedByViewer
	if s.Archived {
		where = markedByViewer("archived")
	}
	if s.Favorites {
		where += markedByViewer("favorite")
	}
	if s.Unread {
		where += unreadByViewer
	}
	return where
}

const notArchivedByViewer = `
	AND NOT EXISTS (
		SELECT 1 FROM conversation_marks mk
		WHERE mk.conversation_id = conversations.id AND mk.user_id = $1 AND mk.archived
	)`

func markedByViewer(mark string) string {
	return `
	AND EXISTS (
		SELECT 1 FROM conversation_marks mk
		WHERE mk.conversation_id = conversations.id AND mk.user_id = $1 AND mk.` + mark + `
	)`
}

// MarksChange is what to change of an agent's marks on a conversation. Nil keeps what is there.
type MarksChange struct {
	Favorite *bool
	Archived *bool
	// Mute is one of the Mute constants.
	Mute *string
}

// mutedUntil returns when a mute that starts now ends, null for none, and whether the choice exists.
func mutedUntil(choice string, now time.Time) (null.Time, bool) {
	switch choice {
	case MuteOff:
		return null.Time{}, true
	case MuteEightHrs:
		return null.TimeFrom(now.Add(8 * time.Hour)), true
	case MuteWeek:
		return null.TimeFrom(now.AddDate(0, 0, 7)), true
	case MuteAlways:
		return null.TimeFrom(mutedForever), true
	}
	return null.Time{}, false
}

// SetConversationMarks changes the agent's own marks on a conversation and returns how they are now. Archiving also
// takes the agent's pin off, as in WhatsApp.
func (m *Manager) SetConversationMarks(userID int, uuid string, change MarksChange) (models.ConversationMarks, error) {
	var (
		marks models.ConversationMarks
		until null.Time
	)
	if change.Mute != nil {
		var ok bool
		if until, ok = mutedUntil(*change.Mute, time.Now()); !ok {
			return marks, envelope.NewError(envelope.InputError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
		}
	}
	err := m.q.SetConversationMarks.Get(&marks, userID, uuid, change.Favorite, change.Archived, change.Mute != nil, until)
	if errors.Is(err, sql.ErrNoRows) {
		return marks, envelope.NewError(envelope.NotFoundError, m.i18n.T("validation.notFoundConversation"), nil)
	}
	if err != nil {
		m.lo.Error("error saving conversation marks", "user_id", userID, "uuid", uuid, "error", err)
		return marks, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	if change.Archived != nil && *change.Archived {
		if err := m.UnpinConversation(userID, uuid); err != nil {
			return marks, err
		}
	}
	return marks, nil
}

// GetConversationMarks returns the agent's marks on every conversation that has one now.
func (m *Manager) GetConversationMarks(userID int) ([]models.ConversationMarks, error) {
	marks := []models.ConversationMarks{}
	if err := m.q.GetConversationMarks.Select(&marks, userID); err != nil {
		m.lo.Error("error fetching conversation marks", "user_id", userID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return marks, nil
}

// BroadcastConversationMarks sends the user's new marks on a conversation to that user's open tabs.
func (m *Manager) BroadcastConversationMarks(userID int, marks models.ConversationMarks) {
	m.broadcastToUsers([]int{userID}, wsmodels.Message{
		Type: wsmodels.MessageTypeConversationMarks,
		Data: marks,
	})
}

// withoutMuted leaves out the agents who muted the conversation. When that cannot be read, everyone is told.
func (m *Manager) withoutMuted(conversationID int, agents []umodels.User) []umodels.User {
	if len(agents) == 0 {
		return agents
	}
	var muted []int
	if err := m.q.GetConversationMutedUserIDs.Select(&muted, conversationID); err != nil {
		m.lo.Error("error fetching who muted the conversation", "conversation_id", conversationID, "error", err)
		return agents
	}
	return slices.DeleteFunc(agents, func(agent umodels.User) bool { return slices.Contains(muted, agent.ID) })
}
