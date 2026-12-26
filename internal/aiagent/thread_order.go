package aiagent

import (
	"errors"
	"strings"

	"github.com/abhinavxd/libredesk/internal/envelope"
)

// ErrOrderOtherAssistant means the conversation is with another assistant, or with nobody.
var ErrOrderOtherAssistant = errors.New("conversation not with this assistant")

// Order has the assistant do what the team tells it in a customer's conversation, with the tools it has there. It is
// stored as a request already answered, so it is carried out, reported in the thread and resumed after a restart as
// the team's answers are. It also ends the pause a colleague's message put on the assistant in that conversation.
func (m *Manager) Order(assistantID int, convUUID, text string, agentID int, agentName string) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return ErrThreadEmpty
	}
	text = clip(text, threadMaxText)
	a, err := m.GetAssistant(assistantID)
	if err != nil {
		return err
	}
	conv, err := m.convo.GetConversation(0, convUUID, "")
	if err != nil {
		return err
	}
	if !conv.AssignedUserID.Valid || int(conv.AssignedUserID.Int) != a.UserID {
		return ErrOrderOtherAssistant
	}
	if err := m.canActOnSuggestion(conv); err != nil {
		return err
	}
	// The new order takes the place of a decision still waiting: both would write to the customer.
	if waiting, ok := m.pendingThreadDecision(conv.ID); ok {
		m.setDecisionResult(waiting, suggestionSuperseded)
	}
	by := strings.TrimSpace(agentName)
	if _, ok := m.postThread(a, threadPost{Kind: threadKindRequest, Status: threadAnswered, ConversationID: conv.ID, Content: text, Meta: threadMeta{
		NoteKind: noteUrgencyExecute, Contact: threadContactOf(conv, ""), Text: text,
		Order: true, Answer: text, DecidedBy: by, DecidedByID: agentID, DecidedAt: nowRFC3339(),
	}}); !ok {
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	m.enqueue(conv.ID)
	return nil
}
