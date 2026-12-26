package models

import (
	"time"

	"github.com/lib/pq"
	"github.com/volatiletech/null/v9"
)

const (
	SortNewest       Sort = "newest"
	SortOldest       Sort = "oldest"
	SortStartedFirst Sort = "started_first"
	SortStartedLast  Sort = "started_last"
)

type Sort string

// ReadScope carries an agent's conversation read permissions for filtering search results.
type ReadScope struct {
	UserID         int
	TeamIDs        []int
	Read           bool
	ReadAll        bool
	ReadAssigned   bool
	ReadTeamAll    bool
	ReadTeamInbox  bool
	ReadUnassigned bool
}

type Query struct {
	Term     string
	Filters  string
	Cursor   string
	Sort     Sort
	PageSize int
	// ConversationUUID limits a message search to one conversation.
	ConversationUUID string
}

type Contact struct {
	FirstName string      `db:"first_name" json:"first_name"`
	LastName  null.String `db:"last_name" json:"last_name"`
	Email     null.String `db:"email" json:"email"`
	AvatarURL null.String `db:"avatar_url" json:"avatar_url"`
}

type Assignee struct {
	FirstName null.String `db:"first_name" json:"first_name"`
	LastName  null.String `db:"last_name" json:"last_name"`
	AvatarURL null.String `db:"avatar_url" json:"avatar_url"`
}

type Sender struct {
	FirstName null.String `db:"first_name" json:"first_name"`
	LastName  null.String `db:"last_name" json:"last_name"`
}

type ConversationResult struct {
	ID              int            `db:"id" json:"-"`
	ReferenceMatch  bool           `db:"reference_match" json:"-"`
	CreatedAt       time.Time      `db:"created_at" json:"created_at"`
	UUID            string         `db:"uuid" json:"uuid"`
	ReferenceNumber string         `db:"reference_number" json:"reference_number"`
	Subject         null.String    `db:"subject" json:"subject"`
	LastMessage     null.String    `db:"last_message" json:"last_message"`
	LastMessageAt   null.Time      `db:"last_message_at" json:"last_message_at"`
	AssignedUserID  null.Int       `db:"assigned_user_id" json:"assigned_user_id"`
	AssignedTeamID  null.Int       `db:"assigned_team_id" json:"assigned_team_id"`
	Assignee        Assignee       `db:"assignee" json:"assignee"`
	TeamName        null.String    `db:"team_name" json:"team_name"`
	Status          null.String    `db:"status" json:"status"`
	Priority        null.String    `db:"priority" json:"priority"`
	InboxName       null.String    `db:"inbox_name" json:"inbox_name"`
	InboxChannel    null.String    `db:"inbox_channel" json:"inbox_channel"`
	Contact         Contact        `db:"contact" json:"contact"`
	Tags            pq.StringArray `db:"tags" json:"tags"`
}

type MessageResult struct {
	ID                          int         `db:"id" json:"-"`
	UUID                        string      `db:"uuid" json:"uuid"`
	CreatedAt                   time.Time   `db:"created_at" json:"created_at"`
	Type                        string      `db:"type" json:"type"`
	Private                     bool        `db:"private" json:"private"`
	Status                      string      `db:"status" json:"status"`
	ProviderStatus              string      `db:"provider_status" json:"provider_status"`
	TextContent                 string      `db:"text_content" json:"text_content"`
	Snippet                     null.String `db:"snippet" json:"snippet"`
	Sender                      Sender      `db:"sender" json:"sender"`
	ConversationCreatedAt       time.Time   `db:"conversation_created_at" json:"conversation_created_at"`
	ConversationUUID            string      `db:"conversation_uuid" json:"conversation_uuid"`
	ConversationReferenceNumber string      `db:"conversation_reference_number" json:"conversation_reference_number"`
	ConversationSubject         null.String `db:"conversation_subject" json:"conversation_subject"`
	ConversationStatus          null.String `db:"conversation_status" json:"conversation_status"`
	ContactLastSeenAt           null.Time   `db:"contact_last_seen_at" json:"contact_last_seen_at"`
	AssignedUserID              null.Int    `db:"assigned_user_id" json:"assigned_user_id"`
	AssignedTeamID              null.Int    `db:"assigned_team_id" json:"assigned_team_id"`
	Assignee                    Assignee    `db:"assignee" json:"assignee"`
	TeamName                    null.String `db:"team_name" json:"team_name"`
	Priority                    null.String `db:"priority" json:"priority"`
	InboxName                   null.String `db:"inbox_name" json:"inbox_name"`
	InboxChannel                null.String `db:"inbox_channel" json:"inbox_channel"`
	Contact                     Contact     `db:"contact" json:"contact"`
}

type ContactResult struct {
	ID                     int         `db:"id" json:"id"`
	CreatedAt              time.Time   `db:"created_at" json:"created_at"`
	FirstName              string      `db:"first_name" json:"first_name"`
	LastName               string      `db:"last_name" json:"last_name"`
	Email                  null.String `db:"email" json:"email"`
	PhoneNumber            null.String `db:"phone_number" json:"phone_number"`
	PhoneNumberCountryCode null.String `db:"phone_number_country_code" json:"phone_number_country_code"`
	ExternalUserID         null.String `db:"external_user_id" json:"external_user_id"`
}

// ConversationQuery finds conversations by the conditions set. The zero value matches all.
type ConversationQuery struct {
	// Term is a reference number, or part of the contact's name, number or e-mail, or of the subject.
	Term string
	// AssignedTo is "me", "nobody" or an agent's ID.
	AssignedTo string
	Team       string
	Tag        string
	ContactID  int
	// Unanswered keeps the conversations where the contact waits for a reply.
	Unanswered bool
	// Sort is "newest" (the default), "oldest" or "waiting", the longest wait first.
	Sort   string
	Limit  int
	Offset int
}

type FoundConversation struct {
	ID                   int            `db:"id"`
	UUID                 string         `db:"uuid"`
	ReferenceNumber      string         `db:"reference_number"`
	CreatedAt            time.Time      `db:"created_at"`
	LastMessageAt        null.Time      `db:"last_message_at"`
	WaitingSince         null.Time      `db:"waiting_since"`
	Subject              string         `db:"subject"`
	LastSender           string         `db:"last_sender"`
	ContactLastInboundAt null.Time      `db:"contact_last_inbound_at"`
	Priority             string         `db:"priority"`
	InboxName            string         `db:"inbox_name"`
	InboxChannel         string         `db:"inbox_channel"`
	ContactID            int            `db:"contact_id"`
	ContactName          string         `db:"contact_name"`
	ContactEmail         string         `db:"contact_email"`
	ContactPhone         string         `db:"contact_phone"`
	ContactAvatarURL     null.String    `db:"contact_avatar_url"`
	AssigneeName         string         `db:"assignee_name"`
	TeamName             string         `db:"team_name"`
	Tags                 pq.StringArray `db:"tags"`
	Total                int            `db:"total"`
}

// WhatsAppContact is a contact a WhatsApp conversation can start with. The number is
// international, unless it comes with a country.
type WhatsAppContact struct {
	ID                     int         `db:"id" json:"id"`
	FirstName              string      `db:"first_name" json:"first_name"`
	LastName               string      `db:"last_name" json:"last_name"`
	AvatarURL              null.String `db:"avatar_url" json:"avatar_url"`
	PhoneNumber            string      `db:"phone_number" json:"phone_number"`
	PhoneNumberCountryCode string      `db:"phone_number_country_code" json:"phone_number_country_code"`
}

// ForwardTarget is a conversation a message can be forwarded to.
type ForwardTarget struct {
	UUID                 string         `db:"uuid" json:"uuid"`
	LastMessage          null.String    `db:"last_message" json:"last_message"`
	LastMessageAt        null.Time      `db:"last_message_at" json:"last_message_at"`
	ContactLastInboundAt null.Time      `db:"contact_last_inbound_at" json:"contact_last_inbound_at"`
	InboxChannel         string         `db:"inbox_channel" json:"inbox_channel"`
	Contact              ForwardContact `db:"contact" json:"contact"`
}

type ForwardContact struct {
	ID          int         `db:"id" json:"id"`
	FirstName   string      `db:"first_name" json:"first_name"`
	LastName    string      `db:"last_name" json:"last_name"`
	AvatarURL   null.String `db:"avatar_url" json:"avatar_url"`
	PhoneNumber null.String `db:"phone_number" json:"phone_number"`
}
