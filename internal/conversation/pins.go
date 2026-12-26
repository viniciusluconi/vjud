package conversation

import (
	"errors"

	"github.com/abhinavxd/libredesk/internal/envelope"
	wsmodels "github.com/abhinavxd/libredesk/internal/ws/models"
)

// MaxPinnedConversations is how many conversations an agent can pin, as WhatsApp allows three chats.
const MaxPinnedConversations = 3

// ErrPinLimit is returned when the agent already pinned MaxPinnedConversations conversations.
var ErrPinLimit = errors.New("pinned conversations limit reached")

// PinConversation pins a conversation to the top of the user's lists. Pinning it again changes nothing.
func (m *Manager) PinConversation(userID int, uuid string) error {
	var state struct {
		Pinned bool `db:"pinned"`
		Total  int  `db:"total"`
	}
	if err := m.q.GetConversationPins.Get(&state, userID, uuid); err != nil {
		m.lo.Error("error fetching pinned conversations", "user_id", userID, "uuid", uuid, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	if state.Pinned {
		return nil
	}
	if state.Total >= MaxPinnedConversations {
		return ErrPinLimit
	}
	if _, err := m.q.PinConversation.Exec(userID, uuid); err != nil {
		m.lo.Error("error pinning conversation", "user_id", userID, "uuid", uuid, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return nil
}

// UnpinConversation removes the user's pin from a conversation.
func (m *Manager) UnpinConversation(userID int, uuid string) error {
	if _, err := m.q.UnpinConversation.Exec(userID, uuid); err != nil {
		m.lo.Error("error unpinning conversation", "user_id", userID, "uuid", uuid, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return nil
}

// PinnedConversationUUIDs returns the conversations the user pinned, oldest pin first.
func (m *Manager) PinnedConversationUUIDs(userID int) ([]string, error) {
	uuids := []string{}
	if err := m.q.GetPinnedConversationUUIDs.Select(&uuids, userID); err != nil {
		m.lo.Error("error fetching pinned conversations", "user_id", userID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return uuids, nil
}

// BroadcastConversationPin sends the user's new pin state for a conversation to that user's open tabs.
func (m *Manager) BroadcastConversationPin(userID int, state map[string]any) {
	m.broadcastToUsers([]int{userID}, wsmodels.Message{
		Type: wsmodels.MessageTypeConversationPin,
		Data: state,
	})
}

// ContactConversationUUIDs returns the conversations of a contact, newest first.
func (m *Manager) ContactConversationUUIDs(contactID int) ([]string, error) {
	var uuids []string
	if err := m.q.GetConversationUUIDsByContact.Select(&uuids, contactID); err != nil {
		m.lo.Error("error fetching contact's conversations", "contact_id", contactID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return uuids, nil
}

// BroadcastConversationDeleted tells the agents showing a conversation in a list or open that it is gone.
func (m *Manager) BroadcastConversationDeleted(uuid string) {
	m.broadcastToConversationListSubs(uuid, wsmodels.Message{
		Type: wsmodels.MessageTypeConversationDeleted,
		Data: map[string]any{"uuid": uuid},
	})
}
