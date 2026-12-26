package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The tools Juno and Generate Reply call get the customer's last message, which a confirmation is checked against.
func TestAgentToolContextHasTheCustomersLastMessage(t *testing.T) {
	e := newJunoTest(t)
	id := e.addConversation("7301", "Ana Prado", "554577770001")
	conv, err := e.App.conversation.GetConversation(id, "", "")
	require.NoError(t, err)
	last := func() (uuid string) {
		require.NoError(t, e.db.Get(&uuid, `SELECT uuid FROM conversation_messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 1`, id))
		return uuid
	}
	first := last()
	tctx := agentToolContext(e.App, &conv)
	assert.Equal(t, first, tctx.MessageUUID)
	assert.Equal(t, conv.ContactID, tctx.ContactID)

	add := func(kind, senderType string, sender int) {
		e.id(`INSERT INTO conversation_messages (conversation_id, type, status, content, text_content, content_type, sender_id, sender_type)
			VALUES ($1, $2, 'received', 'Sim', 'Sim', 'text', $3, $4) RETURNING id`, id, kind, sender, senderType)
	}
	// Neither the office's words nor another person's are the customer's.
	other := e.id(`INSERT INTO users (type, first_name) VALUES ('contact', 'Outra') RETURNING id`)
	add("outgoing", "agent", conv.ContactID)
	add("incoming", "contact", other)
	assert.Equal(t, first, agentToolContext(e.App, &conv).MessageUUID)
	add("incoming", "contact", conv.ContactID)
	assert.Equal(t, last(), agentToolContext(e.App, &conv).MessageUUID)

	e.db.MustExec(`DELETE FROM conversation_messages WHERE conversation_id = $1`, id)
	assert.Empty(t, agentToolContext(e.App, &conv).MessageUUID)
}
