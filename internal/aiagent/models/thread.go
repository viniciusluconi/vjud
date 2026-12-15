package models

import (
	"encoding/json"
	"time"

	"github.com/volatiletech/null/v9"
)

// ThreadMessage is one message of the conversation between an assistant and the team: a request,
// a send confirmation, a scheduled return, a lesson or a note from the assistant, or a message
// from a person of the team (often a reply quoting one of the assistant's requests).
type ThreadMessage struct {
	ID          int       `db:"id" json:"id"`
	UUID        string    `db:"uuid" json:"uuid"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
	UpdatedAt   time.Time `db:"updated_at" json:"updated_at"`
	AssistantID int       `db:"assistant_id" json:"assistant_id"`
	// Author is "ai" or "agent".
	Author     string   `db:"author" json:"author"`
	AuthorID   null.Int `db:"author_id" json:"author_id"`
	AuthorName string   `db:"author_name" json:"author_name"`
	// ConversationID is the customer conversation the message is about, if any.
	ConversationID   null.Int    `db:"conversation_id" json:"conversation_id"`
	ConversationUUID null.String `db:"conversation_uuid" json:"conversation_uuid"`
	ReplyToID        null.Int    `db:"reply_to_id" json:"-"`
	// Kind is note, request, confirm, schedule, lesson or message.
	Kind string `db:"kind" json:"kind"`
	// Status tracks what is pending: a request is pending until the team decides or answers it, a
	// confirmation until the team sends or skips it, a schedule until it is due, a lesson is active
	// until forgotten. Empty for plain notes and messages.
	Status  string          `db:"status" json:"status"`
	DueAt   null.Time       `db:"due_at" json:"due_at"`
	Content string          `db:"content" json:"content"`
	Meta    json.RawMessage `db:"meta" json:"meta"`
}

// Thread is one assistant's conversation with the team, as the conversation list shows it.
type Thread struct {
	AssistantID int         `db:"assistant_id" json:"assistant_id"`
	Name        string      `db:"name" json:"name"`
	AvatarURL   null.String `db:"avatar_url" json:"avatar_url"`
	// Unread counts the messages the user has not seen; Pending the items waiting for the team.
	Unread     int `db:"unread" json:"unread"`
	Pending    int `db:"pending" json:"pending"`
	LastReadID int `db:"last_read_id" json:"last_read_id"`
	// Last is the newest message, nil when the thread is empty.
	Last *ThreadMessage `db:"-" json:"last"`
}

// Lesson is something the assistant learnt from the team, applied to later conversations.
type Lesson struct {
	ID              int       `db:"id" json:"id"`
	CreatedAt       time.Time `db:"created_at" json:"created_at"`
	AssistantID     int       `db:"assistant_id" json:"assistant_id"`
	Lesson          string    `db:"lesson" json:"lesson"`
	SourceMessageID null.Int  `db:"source_message_id" json:"source_message_id"`
	CreatedByID     null.Int  `db:"created_by_id" json:"created_by_id"`
	Active          bool      `db:"active" json:"active"`
}
