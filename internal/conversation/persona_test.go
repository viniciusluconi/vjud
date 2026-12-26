package conversation

import (
	"encoding/json"
	"github.com/abhinavxd/libredesk/internal/ws"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/inbox"
	"github.com/abhinavxd/libredesk/internal/inbox/channel/livechat"
	"github.com/abhinavxd/libredesk/internal/inbox/channel/livechat/proactive"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/logf"
)

type personaInboxStore struct {
	inboxStore
	inboxes map[int]inbox.Inbox
}

func (s personaInboxStore) Get(id int) (inbox.Inbox, error) {
	if inb, ok := s.inboxes[id]; ok {
		return inb, nil
	}
	return nil, inbox.ErrInboxNotFound
}

type personaFixture struct {
	t         *testing.T
	db        *sqlx.DB
	m         *Manager
	inboxID   int
	contactID int
	agentID   int
}

func newPersonaFixture(t *testing.T, name string, cfg livechat.FictitiousAgentsConfig) *personaFixture {
	db := testutil.NewDB(t, name)
	lo := logf.New(logf.Opts{})
	f := &personaFixture{t: t, db: db, m: &Manager{lo: &lo, db: db, i18n: testutil.NewI18n(t)}}
	require.NoError(t, dbutil.ScanSQLFile("queries.sql", &f.m.q, db, efs))
	require.NoError(t, db.Get(&f.inboxID, `INSERT INTO inboxes (name, channel) VALUES ('Chat', 'livechat') RETURNING id`))
	require.NoError(t, db.Get(&f.contactID, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Customer', '') RETURNING id`))
	require.NoError(t, db.Get(&f.agentID, `INSERT INTO users (type, email, first_name, last_name, avatar_url) VALUES ('agent', 'real@example.com', 'Vinicius', 'Luconi', 'https://example.com/me.png') RETURNING id`))
	f.setConfig(cfg)
	return f
}

func (f *personaFixture) setConfig(cfg livechat.FictitiousAgentsConfig) {
	lc, err := livechat.New(nil, nil, livechat.Opts{ID: f.inboxID, Lo: f.m.lo, Config: livechat.Config{BrandName: "Suporte", FictitiousAgents: cfg}})
	require.NoError(f.t, err)
	f.m.inboxStore = personaInboxStore{inboxes: map[int]inbox.Inbox{f.inboxID: lc}}
}

func (f *personaFixture) contact() int {
	var id int
	require.NoError(f.t, f.db.Get(&id, `INSERT INTO users (type, first_name, last_name) VALUES ('visitor', 'Visitor', '') RETURNING id`))
	return id
}

func (f *personaFixture) conversation(contactID int) string {
	var uuid string
	require.NoError(f.t, f.db.Get(&uuid, `INSERT INTO conversations (contact_id, inbox_id, status_id, last_interaction_at) VALUES ($1, $2, (SELECT id FROM conversation_statuses LIMIT 1), NOW()) RETURNING uuid`, contactID, f.inboxID))
	return uuid
}

func (f *personaFixture) reply(uuid, meta string) {
	_, err := f.db.Exec(`INSERT INTO conversation_messages (type, status, conversation_id, sender_id, sender_type, content, meta) VALUES ('outgoing', 'sent', (SELECT id FROM conversations WHERE uuid = $1), $2, 'agent', 'Ok', $3)`, uuid, f.agentID, meta)
	require.NoError(f.t, err)
	_, err = f.db.Exec(`UPDATE conversations SET last_interaction_sender = 'agent', last_interaction_sender_id = $2 WHERE uuid = $1`, uuid, f.agentID)
	require.NoError(f.t, err)
}

func TestInboxPersonas(t *testing.T) {
	f := newPersonaFixture(t, "personas_inbox", livechat.FictitiousAgentsConfig{Enabled: true, Count: 10})
	f.db.MustExec(`INSERT INTO users (type, email, first_name, last_name) VALUES ('agent', 'renata@example.com', 'Renata', 'Sampaio Viana')`)

	personas, err := f.m.inboxPersonas(f.inboxID, 10)
	require.NoError(t, err)
	require.Len(t, personas, 10)
	first, areas := map[string]bool{}, map[string]int{}
	for _, p := range personas {
		require.NotContains(t, []string{"Renata", "Vinicius"}, p.FirstName, "a real teammate's name")
		first[p.FirstName] = true
		areas[p.LastName]++
	}
	require.Len(t, first, 10, "first names must not repeat")
	require.Equal(t, map[string]int{"Suporte/TI": 5, "Vendas": 5}, areas)

	photo := models.Persona{FirstName: "Priscila"}.AvatarURL()
	require.True(t, photo.Valid)
	_, err = os.Stat("../.." + photo.String)
	require.NoError(t, err, "the picture must be shipped")
	require.False(t, models.Persona{FirstName: "Suporte"}.AvatarURL().Valid)

	again, err := f.m.inboxPersonas(f.inboxID, 4)
	require.NoError(t, err)
	require.Equal(t, personas[:4], again, "a smaller count keeps the same people")
}

func TestPersonaOfNewAndReturningCustomers(t *testing.T) {
	f := newPersonaFixture(t, "personas_returning", livechat.FictitiousAgentsConfig{Enabled: true, Count: 10})
	first, err := f.m.engagePersona(f.conversation(f.contactID))
	require.NoError(t, err)
	require.Zero(t, first.First.ID, "a new customer keeps the person drawn")
	require.Len(t, first.Assignments(time.Now()), 1)

	same, err := f.m.engagePersona(first.ConversationUUID)
	require.NoError(t, err)
	require.Equal(t, first, same, "a conversation keeps its persona")

	transfers := 0
	for range 30 {
		cp, err := f.m.engagePersona(f.conversation(f.contactID))
		require.NoError(t, err)
		require.Equal(t, first.Persona, cp.Persona, "a returning customer ends with the persona they know")
		if cp.First.ID == 0 {
			continue
		}
		transfers++
		require.NotEqual(t, cp.Persona.ID, cp.First.ID)
		now := cp.AssignedAt.Add(time.Second)
		require.Equal(t, cp.First, cp.Current(now))
		require.Len(t, cp.Assignments(now), 1)
		wait := cp.TransferredAt.Time.Sub(cp.AssignedAt)
		require.True(t, wait >= personaTransferMinDelay && wait <= personaTransferMaxDelay, wait)
		later := cp.Assignments(cp.TransferredAt.Time.Add(time.Second))
		require.Len(t, later, 3)
		require.Equal(t, []string{models.PersonaAssigned, cp.First.FullName()}, []string{later[0].Type, later[0].Name})
		require.Equal(t, []string{models.PersonaUnassigned, cp.First.FullName()}, []string{later[1].Type, later[1].Name})
		require.Equal(t, []string{models.PersonaAssigned, cp.Persona.FullName()}, []string{later[2].Type, later[2].Name})
	}
	require.Greater(t, transfers, 10, "with ten people, most first assignments are someone else")

	drawn := map[int]bool{}
	for range 40 {
		cp, err := f.m.engagePersona(f.conversation(f.contact()))
		require.NoError(t, err)
		drawn[cp.Persona.ID] = true
	}
	require.Greater(t, len(drawn), 3, "new customers must get different people")
}

func TestReplyCompletesPendingTransfer(t *testing.T) {
	f := newPersonaFixture(t, "personas_reply", livechat.FictitiousAgentsConfig{Enabled: true, Count: 10})
	_, err := f.m.engagePersona(f.conversation(f.contactID))
	require.NoError(t, err)
	for range 20 {
		uuid := f.conversation(f.contactID)
		message := models.Message{Type: models.MessageOutgoing, ConversationUUID: uuid, Meta: json.RawMessage(`{}`)}
		f.m.engagePersonaForReply(&message)
		cp, err := f.m.getConversationPersona(uuid)
		require.NoError(t, err)
		require.False(t, cp.TransferPending(time.Now()), "the reply must come from the final persona")
	}

	for name, message := range map[string]models.Message{
		"private note": {Type: models.MessageOutgoing, Private: true},
		"incoming":     {Type: models.MessageIncoming},
		"invitation":   {Type: models.MessageOutgoing, Meta: json.RawMessage(`{"proactive_sender":"Vinicius"}`)},
	} {
		message.ConversationUUID = f.conversation(f.contactID)
		f.m.engagePersonaForReply(&message)
		cp, err := f.m.getConversationPersona(message.ConversationUUID)
		require.NoError(t, err)
		require.Nil(t, cp, name)
	}
}

func TestCustomerNeverSeesRealTeammates(t *testing.T) {
	f := newPersonaFixture(t, "personas_mask", livechat.FictitiousAgentsConfig{Enabled: true, Count: 5})
	// Everything here happened before the setting was turned on.
	assigned, replied, waiting := f.conversation(f.contactID), f.conversation(f.contactID), f.conversation(f.contactID)
	f.db.MustExec(`UPDATE conversations SET assigned_user_id = $2 WHERE uuid = $1`, assigned, f.agentID)
	f.reply(replied, `{}`)

	conversations, err := f.m.GetContactChatConversations(f.contactID, f.inboxID)
	require.NoError(t, err)
	require.Len(t, conversations, 3)
	names := map[string]bool{}
	for _, conv := range conversations {
		if conv.UUID == waiting {
			require.Nil(t, conv.Assignee, "nobody took part yet")
			require.Empty(t, conv.Assignments)
			continue
		}
		require.NotNil(t, conv.Assignee)
		require.Len(t, conv.Assignments, 1)
		require.Len(t, []rune(conv.Assignee.AvatarText), 2)
		names[conv.Assignee.FirstName] = true
	}
	require.Len(t, names, 1, "the same customer sees the same person everywhere")
	requireNoRealName(t, conversations)

	messages := []models.Message{
		{Author: models.MessageAuthor{ID: f.agentID, Type: "agent", FirstName: "Vinicius", LastName: "Luconi", Email: null.StringFrom("real@example.com"), AvatarURL: null.StringFrom("https://example.com/me.png")}, Meta: json.RawMessage(`{"echo_id":"1"}`)},
		{Author: models.MessageAuthor{ID: f.agentID, Type: "agent", FirstName: "Vinicius", LastName: "Luconi"}, Meta: json.RawMessage(`{"proactive_sender":"Vinicius Luconi","campaign_id":"c"}`)},
		{Author: models.MessageAuthor{ID: f.contactID, Type: "contact", FirstName: "Customer"}},
	}
	f.m.MaskMessages(replied, f.inboxID, messages)
	requireNoRealName(t, messages)
	require.True(t, names[messages[0].Author.FirstName])
	require.Equal(t, "Suporte", messages[1].Author.FirstName, "an invitation comes from the brand")
	require.Contains(t, string(messages[1].Meta), "campaign_id")
	require.Equal(t, "Customer", messages[2].Author.FirstName)

	persona := f.m.senderPersona(replied, f.inboxID)
	require.NotNil(t, persona)
	require.True(t, names[persona.FirstName])

	update := f.m.maskWidgetUpdate(assigned, map[string]any{"assignee": map[string]any{"id": f.agentID, "first_name": "Vinicius", "last_name": "Luconi", "avatar_url": "https://example.com/me.png", "availability_status": "online"}})
	requireNoRealName(t, update)
	require.Equal(t, "online", update["assignee"].(map[string]any)["availability_status"])
	require.Nil(t, f.m.maskWidgetUpdate(assigned, map[string]any{"assignee": nil}), "the customer keeps the person when the teammate leaves")
	require.Equal(t, map[string]any{"status": "Open"}, f.m.maskWidgetUpdate(assigned, map[string]any{"status": "Open"}))
}

func TestPersonasOff(t *testing.T) {
	f := newPersonaFixture(t, "personas_off", livechat.FictitiousAgentsConfig{Enabled: false, Count: 5})
	uuid := f.conversation(f.contactID)
	f.reply(uuid, `{}`)
	cp, err := f.m.engagePersona(uuid)
	require.NoError(t, err)
	require.Nil(t, cp)
	require.Nil(t, f.m.senderPersona(uuid, f.inboxID))
	conversations, err := f.m.GetContactChatConversations(f.contactID, f.inboxID)
	require.NoError(t, err)
	require.Equal(t, "Vinicius", conversations[0].LastChatMessage.Author.FirstName)
	_, ok := f.m.InboxPersonas(f.inboxID, 3)
	require.False(t, ok)
	var created int
	require.NoError(t, f.db.Get(&created, `SELECT COUNT(*) FROM inbox_personas`))
	require.Zero(t, created)
}

func requireNoRealName(t *testing.T, v any) {
	t.Helper()
	out, err := json.Marshal(v)
	require.NoError(t, err)
	for _, real := range []string{"Vinicius", "Luconi", "real@example.com", "me.png"} {
		require.False(t, strings.Contains(string(out), real), "%s in %s", real, out)
	}
}

func TestInvitationKeepsTheTeammateWhoSignedIt(t *testing.T) {
	f := newPersonaFixture(t, "personas_invitation", livechat.FictitiousAgentsConfig{Enabled: true, Count: 4})
	f.m.userStore, f.m.mediaStore, f.m.webhookStore, f.m.wsHub = replyUserStore{}, whatsAppReplyMedia{}, whatsAppReplyWebhook{}, ws.NewHub(f.m.lo, nil /** userStore **/)
	newcomer := f.contact()
	drawn := map[int]bool{}
	for range 60 {
		p, err := f.m.InvitationPersona(f.inboxID, newcomer)
		require.NoError(t, err)
		drawn[p.ID] = true
	}
	require.Greater(t, len(drawn), 1, "someone new gets whoever is drawn")

	invite := func(contactID int, persona *models.Persona) string {
		snapshot, err := json.Marshal(proactive.Snapshot{Message: "Oi! Meu nome é " + persona.FirstName, Sender: persona.FullName(), SenderID: f.agentID, PersonaID: persona.ID, TeamID: 999})
		require.NoError(t, err)
		delivery := proactive.Delivery{CampaignID: uuid.NewString(), InboxID: f.inboxID, Snapshot: snapshot}
		require.NoError(t, f.db.Get(&delivery.ID, `INSERT INTO widget_campaign_deliveries (campaign_id, inbox_id, browser_key, session_key, contact_id, snapshot, displayed)
			VALUES ($1, $2, gen_random_uuid(), gen_random_uuid(), $3, $4, true) RETURNING id`, delivery.CampaignID, f.inboxID, contactID, snapshot))
		reply, err := f.m.CreateProactiveConversation(delivery, contactID, "Quero ajuda", nil, map[string]any{}, 10, time.Minute)
		require.NoError(t, err)
		return reply.ConversationUUID
	}
	signed, err := f.m.InvitationPersona(f.inboxID, newcomer)
	require.NoError(t, err)
	conversation := invite(newcomer, signed)
	var team null.Int
	require.NoError(t, f.db.Get(&team, `SELECT assigned_team_id FROM conversations WHERE uuid = $1`, conversation))
	require.False(t, team.Valid, "the team of the invitation was deleted, and the customer's reply still arrives")

	// The assistant's reply comes from the same person, without a transfer, and so does the invitation in the history.
	reply := models.Message{ConversationUUID: conversation, Type: models.MessageOutgoing}
	f.m.engagePersonaForReply(&reply)
	cp, err := f.m.getConversationPersona(conversation)
	require.NoError(t, err)
	require.Equal(t, signed.ID, cp.Persona.ID)
	require.False(t, cp.TransferredAt.Valid)
	var meta json.RawMessage
	require.NoError(t, f.db.Get(&meta, `SELECT m.meta FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.uuid = $1 AND m.type = 'outgoing'`, conversation))
	messages := []models.Message{{Author: models.MessageAuthor{ID: f.agentID, Type: "ai_assistant", FirstName: "Suporte ODSign"}, Meta: meta}}
	f.m.MaskMessages(conversation, f.inboxID, messages)
	require.Equal(t, signed.FirstName, messages[0].Author.FirstName)
	require.NotContains(t, string(messages[0].Meta), "proactive_sender")

	// Next time, the customer hears from the person they already know.
	for range 20 {
		again, err := f.m.InvitationPersona(f.inboxID, newcomer)
		require.NoError(t, err)
		require.Equal(t, signed.ID, again.ID)
	}
	f.setConfig(livechat.FictitiousAgentsConfig{Enabled: false, Count: 4})
	none, err := f.m.InvitationPersona(f.inboxID, newcomer)
	require.NoError(t, err)
	require.Nil(t, none, "with the real teammates there is no made-up name")
}
