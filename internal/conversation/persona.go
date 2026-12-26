package conversation

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math/rand/v2"
	"slices"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/inbox/channel/livechat"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/volatiletech/null/v9"
)

// A returning customer given someone new goes back to the persona they know after a delay in this range.
const (
	personaTransferMinDelay = 4 * time.Second
	personaTransferMaxDelay = 9 * time.Second
)

// liveChatInbox returns the running live chat inbox, or nil when it is of another channel, off or deleted.
func (m *Manager) liveChatInbox(inboxID int) *livechat.LiveChat {
	if m.inboxStore == nil {
		return nil
	}
	inb, err := m.inboxStore.Get(inboxID)
	if err != nil {
		return nil
	}
	lc, _ := inb.(*livechat.LiveChat)
	return lc
}

// personaInbox returns the live chat inbox when it shows made-up teammates to its customers, else nil.
func (m *Manager) personaInbox(inboxID int) *livechat.LiveChat {
	lc := m.liveChatInbox(inboxID)
	if lc == nil || !lc.FictitiousAgents().Enabled {
		return nil
	}
	return lc
}

// getConversationPersona returns the persona of a conversation, or nil when it has none yet.
func (m *Manager) getConversationPersona(uuid string) (*models.ConversationPersona, error) {
	var cp models.ConversationPersona
	if err := m.q.GetConversationPersona.Get(&cp, uuid); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("fetching conversation persona: %w", err)
	}
	return &cp, nil
}

// inboxPersonas returns the first count personas of an inbox, creating the missing ones.
func (m *Manager) inboxPersonas(inboxID, count int) ([]models.Persona, error) {
	var personas []models.Persona
	if err := m.q.GetInboxPersonas.Select(&personas, inboxID, count); err != nil {
		return nil, fmt.Errorf("fetching inbox personas: %w", err)
	}
	if len(personas) >= count {
		return personas, nil
	}

	tx, err := m.db.Beginx()
	if err != nil {
		return nil, fmt.Errorf("starting personas transaction: %w", err)
	}
	defer tx.Rollback()
	if _, err := tx.Stmtx(m.q.LockInboxPersonas).Exec(inboxID); err != nil {
		return nil, fmt.Errorf("locking inbox personas: %w", err)
	}
	// Another request may have created them while this one waited for the lock.
	personas = nil
	if err := tx.Stmtx(m.q.GetInboxPersonas).Select(&personas, inboxID, count); err != nil {
		return nil, fmt.Errorf("fetching inbox personas: %w", err)
	}
	var taken []models.Persona
	if err := tx.Stmtx(m.q.GetTakenPersonaNames).Select(&taken); err != nil {
		return nil, fmt.Errorf("fetching taken names: %w", err)
	}
	for _, p := range newPersonas(personas, taken, count-len(personas)) {
		if err := tx.Stmtx(m.q.InsertInboxPersona).Get(&p.ID, inboxID, p.FirstName, p.LastName); err != nil {
			return nil, fmt.Errorf("inserting inbox persona: %w", err)
		}
		personas = append(personas, p)
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("committing inbox personas: %w", err)
	}
	return personas, nil
}

// newPersonas draws n names no one in the inbox has. Names of real agents and of other inboxes are used only when the others run out.
func newPersonas(own, taken []models.Persona, n int) []models.Persona {
	has := func(people []models.Persona, name string) bool {
		return slices.ContainsFunc(people, func(p models.Persona) bool {
			return slices.ContainsFunc(strings.Fields(p.FirstName), func(word string) bool { return strings.EqualFold(word, name) })
		})
	}
	var free, repeated []string
	for _, i := range rand.Perm(len(personaFirstNames)) {
		switch name := personaFirstNames[i]; {
		case has(own, name):
		case has(taken, name):
			repeated = append(repeated, name)
		default:
			free = append(free, name)
		}
	}
	names := append(free, repeated...)
	out := make([]models.Persona, 0, n)
	for i := range min(n, len(names)) {
		out = append(out, models.Persona{FirstName: names[i], LastName: personaAreas[(len(own)+i)%len(personaAreas)]})
	}
	return out
}

// InvitationPersona picks who an invitation comes from: the person this customer already knows, else a random one.
// Returns nil when the inbox shows real teammates.
func (m *Manager) InvitationPersona(inboxID, contactID int) (*models.Persona, error) {
	lc := m.personaInbox(inboxID)
	if lc == nil {
		return nil, nil
	}
	personas, err := m.inboxPersonas(inboxID, lc.FictitiousAgents().Count)
	if err != nil {
		return nil, err
	}
	if len(personas) == 0 {
		return nil, fmt.Errorf("inbox %d has no personas", inboxID)
	}
	if contactID > 0 {
		var known int
		if err := m.q.GetContactLastPersona.Get(&known, contactID, inboxID, 0 /** no conversation yet **/); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, fmt.Errorf("fetching the contact's last persona: %w", err)
		}
		for _, p := range personas {
			if p.ID == known {
				return &p, nil
			}
		}
	}
	return &personas[rand.IntN(len(personas))], nil
}

// createConversationPersona picks the persona of a conversation that has none: the one this customer already knows,
// else a random one. When live, a returning customer first gets a random persona, as anyone would.
func (m *Manager) createConversationPersona(conv models.PersonaCandidate, count int, live bool) (*models.ConversationPersona, bool, error) {
	personas, err := m.inboxPersonas(conv.InboxID, count)
	if err != nil {
		return nil, false, err
	}
	if len(personas) == 0 {
		return nil, false, fmt.Errorf("inbox %d has no personas", conv.InboxID)
	}
	drawn := personas[rand.IntN(len(personas))].ID

	var known int
	if err := m.q.GetContactLastPersona.Get(&known, conv.ContactID, conv.InboxID, conv.ID); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, false, fmt.Errorf("fetching the contact's last persona: %w", err)
	}

	var (
		personaID     = drawn
		first         null.Int
		transferredAt null.Time
	)
	if known > 0 {
		personaID = known
		if live && known != drawn {
			first = null.IntFrom(drawn)
			delay := personaTransferMinDelay + rand.N(personaTransferMaxDelay-personaTransferMinDelay)
			transferredAt = null.TimeFrom(conv.EngagedAt.Add(delay))
		}
	}
	res, err := m.q.InsertConversationPersona.Exec(conv.ID, personaID, first, conv.EngagedAt, transferredAt)
	if err != nil {
		return nil, false, fmt.Errorf("inserting conversation persona: %w", err)
	}
	// No row means another request picked it first.
	created, _ := res.RowsAffected()
	cp, err := m.getConversationPersona(conv.UUID)
	return cp, created > 0, err
}

// backfillPersonas gives a persona to the contact's conversations that a real teammate took part in before the setting was on.
func (m *Manager) backfillPersonas(lc *livechat.LiveChat, contactID int, exceptUUID string) {
	var missing []models.PersonaCandidate
	if err := m.q.GetConversationsMissingPersona.Select(&missing, contactID, lc.Identifier()); err != nil {
		m.lo.Error("error fetching conversations without a persona", "contact_id", contactID, "inbox_id", lc.Identifier(), "error", err)
		return
	}
	for _, conv := range missing {
		if conv.UUID == exceptUUID {
			continue
		}
		if _, _, err := m.createConversationPersona(conv, lc.FictitiousAgents().Count, false /** live **/); err != nil {
			m.lo.Error("error assigning a persona", "conversation_uuid", conv.UUID, "error", err)
		}
	}
}

// engagePersona assigns a persona the moment a teammate first acts on the conversation, and tells the customer's chat.
// Returns nil when the inbox shows real teammates.
func (m *Manager) engagePersona(uuid string) (*models.ConversationPersona, error) {
	var conv models.PersonaCandidate
	if err := m.q.GetPersonaCandidate.Get(&conv, uuid); err != nil {
		return nil, fmt.Errorf("fetching conversation for persona: %w", err)
	}
	lc := m.personaInbox(conv.InboxID)
	if lc == nil {
		return nil, nil
	}
	cp, err := m.getConversationPersona(uuid)
	if err != nil || cp != nil {
		return cp, err
	}

	m.backfillPersonas(lc, conv.ContactID, uuid)
	conv.EngagedAt = time.Now()
	cp, created, err := m.createConversationPersona(conv, lc.FictitiousAgents().Count, true /** live **/)
	if err != nil || cp == nil || !created {
		return cp, err
	}
	m.broadcastPersona(lc, conv.ContactID, *cp)
	if now := time.Now(); cp.TransferPending(now) {
		time.AfterFunc(cp.TransferredAt.Time.Sub(now)+50*time.Millisecond, func() {
			// Read again: a reply sent meanwhile brings the transfer forward.
			if latest, err := m.getConversationPersona(uuid); err == nil && latest != nil {
				m.broadcastPersona(lc, conv.ContactID, *latest)
			}
		})
	}
	return cp, nil
}

// engagePersonaForReply runs before a reply is stored, so the customer sees the assignment, and any pending transfer, above it.
func (m *Manager) engagePersonaForReply(message *models.Message) {
	if message.Type != models.MessageOutgoing || message.Private || message.IsContinuityMessage() || proactiveSender(message.Meta) != "" {
		return
	}
	uuid := message.ConversationUUID
	if uuid == "" {
		var err error
		if uuid, err = m.GetConversationUUID(message.ConversationID); err != nil {
			return
		}
	}
	cp, err := m.engagePersona(uuid)
	if err != nil {
		m.lo.Error("error assigning a persona for a reply", "conversation_uuid", uuid, "error", err)
		return
	}
	if cp == nil || !cp.TransferPending(time.Now()) {
		return
	}
	if _, err := m.q.SettleConversationPersona.Exec(uuid); err != nil {
		m.lo.Error("error completing a persona transfer", "conversation_uuid", uuid, "error", err)
		return
	}
	inboxID, contactID, err := m.conversationInboxContact(uuid)
	if err != nil {
		return
	}
	if lc := m.personaInbox(inboxID); lc != nil {
		if latest, err := m.getConversationPersona(uuid); err == nil && latest != nil {
			m.broadcastPersona(lc, contactID, *latest)
		}
	}
}

func (m *Manager) conversationInboxContact(uuid string) (int, int, error) {
	var conv models.PersonaCandidate
	if err := m.q.GetPersonaCandidate.Get(&conv, uuid); err != nil {
		return 0, 0, err
	}
	return conv.InboxID, conv.ContactID, nil
}

// broadcastPersona sends who is assigned now, and the assignment lines so far, to the customer's chat.
func (m *Manager) broadcastPersona(lc *livechat.LiveChat, contactID int, cp models.ConversationPersona) {
	now := time.Now()
	lc.BroadcastConversationToClients(cp.ConversationUUID, contactID, map[string]any{
		"uuid":        cp.ConversationUUID,
		"assignee":    personaAssignee(cp.Current(now)),
		"assignments": cp.Assignments(now),
	})
}

func personaAssignee(p models.Persona) map[string]any {
	return map[string]any{
		"id":          p.ID,
		"first_name":  p.FirstName,
		"last_name":   p.LastName,
		"avatar_url":  p.AvatarURL(),
		"avatar_text": p.AvatarText(),
	}
}

// maskWidgetUpdate replaces the real assignee of a widget update with the conversation's persona. Returns nil when nothing is left to send.
func (m *Manager) maskWidgetUpdate(uuid string, data map[string]any) map[string]any {
	assignee, ok := data["assignee"]
	if !ok {
		return data
	}
	data = maps.Clone(data)
	delete(data, "assignee")

	// The customer keeps the same persona when the real teammate leaves, and an update without an ID only carries the availability.
	if real, ok := assignee.(map[string]any); ok {
		if _, identified := real["id"]; !identified {
			data["assignee"] = real
		} else if cp, err := m.engagePersona(uuid); err != nil || cp == nil {
			m.lo.Error("error assigning a persona", "conversation_uuid", uuid, "error", err)
		} else {
			masked := personaAssignee(cp.Current(time.Now()))
			for _, key := range []string{"availability_status", "expectation"} {
				if v, ok := real[key]; ok {
					masked[key] = v
				}
			}
			data["assignee"] = masked
		}
	}
	if len(data) == 0 {
		return nil
	}
	return data
}

// maskChatConversations replaces the real teammates in a contact's conversations when the inbox shows made-up ones.
func (m *Manager) maskChatConversations(conversations []models.ChatConversation, contactID, inboxID int) {
	lc := m.personaInbox(inboxID)
	if lc == nil || len(conversations) == 0 {
		return
	}
	m.backfillPersonas(lc, contactID, "" /** exceptUUID **/)
	var rows []models.ConversationPersona
	if err := m.q.GetContactPersonas.Select(&rows, contactID, inboxID); err != nil {
		// Without the rows the brand stands in below, never the real name.
		m.lo.Error("error fetching the contact's personas", "contact_id", contactID, "inbox_id", inboxID, "error", err)
	}
	personas := make(map[string]*models.ConversationPersona, len(rows))
	for i := range rows {
		personas[rows[i].ConversationUUID] = &rows[i]
	}
	for i := range conversations {
		maskChatConversation(&conversations[i], personas[conversations[i].UUID], lc.BrandName(), time.Now())
	}
}

func maskChatConversation(conv *models.ChatConversation, cp *models.ConversationPersona, brand string, now time.Time) {
	author := &conv.LastChatMessage.Author
	if isTeammate(author.Type) {
		persona := models.Persona{FirstName: brand}
		if cp != nil {
			persona = cp.Persona
		}
		setChatUserPersona(author, persona)
	}
	if cp == nil {
		conv.Assignee = nil
		return
	}
	if conv.Assignee == nil {
		conv.Assignee = &umodels.ChatUser{Type: umodels.UserTypeAgent}
	}
	setChatUserPersona(conv.Assignee, cp.Current(now))
	conv.Assignments = cp.Assignments(now)
}

func setChatUserPersona(u *umodels.ChatUser, p models.Persona) {
	u.ID = p.ID
	u.FirstName = p.FirstName
	u.LastName = p.LastName
	u.AvatarURL = p.AvatarURL()
	u.AvatarText = p.AvatarText()
}

func isTeammate(userType string) bool {
	return userType == umodels.UserTypeAgent || userType == umodels.UserTypeAIAssistant
}

// MaskMessages replaces the real authors of messages shown to the customer when the inbox shows made-up teammates.
func (m *Manager) MaskMessages(conversationUUID string, inboxID int, messages []models.Message) {
	lc := m.personaInbox(inboxID)
	if lc == nil || !slices.ContainsFunc(messages, func(msg models.Message) bool { return isTeammate(msg.Author.Type) }) {
		return
	}
	cp, err := m.getConversationPersona(conversationUUID)
	if err != nil {
		m.lo.Error("error fetching conversation persona", "conversation_uuid", conversationUUID, "error", err)
	}
	for i := range messages {
		maskMessage(&messages[i], cp, lc.BrandName())
	}
}

// maskMessage shows the persona as the author, or the brand for conversations without a persona and for invitations that do
// not say who is writing.
func maskMessage(message *models.Message, cp *models.ConversationPersona, brand string) {
	if !isTeammate(message.Author.Type) {
		return
	}
	persona := models.Persona{FirstName: brand}
	if proactiveSender(message.Meta) != "" {
		if cp != nil && namedInvitation(message.Meta) {
			persona = cp.Persona
		}
		message.Meta = withoutProactiveSender(message.Meta)
	} else if cp != nil {
		persona = cp.Persona
	}
	message.Author.SetPersona(persona)
}

func withoutProactiveSender(meta json.RawMessage) json.RawMessage {
	fields := map[string]json.RawMessage{}
	if err := json.Unmarshal(meta, &fields); err != nil {
		return json.RawMessage(`{}`)
	}
	delete(fields, "proactive_sender")
	out, err := json.Marshal(fields)
	if err != nil {
		return json.RawMessage(`{}`)
	}
	return out
}

// senderPersona returns who the customer sees as the sender of a reply, or nil when the inbox shows real teammates.
func (m *Manager) senderPersona(conversationUUID string, inboxID int) *models.Persona {
	lc := m.personaInbox(inboxID)
	if lc == nil {
		return nil
	}
	cp, err := m.getConversationPersona(conversationUUID)
	if err != nil || cp == nil {
		m.lo.Error("reply without a persona, showing the brand", "conversation_uuid", conversationUUID, "error", err)
		return &models.Persona{FirstName: lc.BrandName()}
	}
	return &cp.Persona
}

// InboxPersonas returns up to limit made-up teammates of the inbox, and whether the inbox uses them.
func (m *Manager) InboxPersonas(inboxID, limit int) ([]models.Persona, bool) {
	lc := m.personaInbox(inboxID)
	if lc == nil {
		return nil, false
	}
	personas, err := m.inboxPersonas(inboxID, lc.FictitiousAgents().Count)
	if err != nil {
		m.lo.Error("error fetching inbox personas", "inbox_id", inboxID, "error", err)
	}
	return personas[:min(limit, len(personas))], true
}
