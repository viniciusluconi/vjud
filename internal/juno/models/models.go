// Package models describes the conversation an agent has with Juno.
package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/volatiletech/null/v9"
)

const (
	RoleUser      = "user"
	RoleAssistant = "assistant"

	// An answer is queued until the ones before it are ready, running while Juno works on it and waiting
	// while the agent has something to confirm.
	StatusQueued  = "queued"
	StatusRunning = "running"
	StatusWaiting = "waiting"
	StatusDone    = "done"
	StatusFailed  = "failed"
	StatusStopped = "stopped"

	StepRunning  = "running"
	StepDone     = "done"
	StepFailed   = "failed"
	StepDeclined = "declined"

	FeedbackGood = "good"
	FeedbackBad  = "bad"
)

// Message is one turn of an agent's conversation with Juno. Content is what the agent typed, or
// Juno's answer in Markdown.
type Message struct {
	ID        int       `db:"id" json:"id"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
	UpdatedAt time.Time `db:"updated_at" json:"updated_at"`
	UUID      string    `db:"uuid" json:"uuid"`
	UserID    int       `db:"user_id" json:"-"`
	Role      string    `db:"role" json:"role"`
	Status    string    `db:"status" json:"status"`
	Content   string    `db:"content" json:"content"`
	// Error tells the agent why an answer failed.
	Error     string      `db:"error" json:"error"`
	ReplyToID null.Int    `db:"reply_to_id" json:"-"`
	Steps     Steps       `db:"steps" json:"steps"`
	Approval  *Approval   `db:"approval" json:"approval"`
	Reaction  string      `db:"reaction" json:"reaction"`
	Feedback  string      `db:"feedback" json:"feedback"`
	Starred   bool        `db:"starred" json:"starred"`
	Mentions  Mentions    `db:"mentions" json:"mentions"`
	QuoteUUID null.String `db:"quote_uuid" json:"-"`
	QuoteRole null.String `db:"quote_role" json:"-"`
	QuoteText null.String `db:"quote_text" json:"-"`

	// Set for the panel.
	HTML        string `db:"-" json:"html"`
	ReplyTo     *Quote `db:"-" json:"reply_to"`
	Attachments []File `db:"-" json:"attachments"`

	// Total counts the conversation up to this page.
	Total int `db:"total" json:"-"`
}

// Active reports whether Juno still owes this answer.
func (m Message) Active() bool {
	return m.Status == StatusQueued || m.Status == StatusRunning || m.Status == StatusWaiting
}

// Quote is the message another one replies to.
type Quote struct {
	UUID string `json:"uuid"`
	Role string `json:"role"`
	Text string `json:"text"`
}

// File is a file the agent sent to Juno.
type File struct {
	UUID         string    `json:"uuid"`
	Name         string    `json:"name"`
	ContentType  string    `json:"content_type"`
	Size         int       `json:"size"`
	URL          string    `json:"url"`
	ThumbnailURL string    `json:"thumbnail_url"`
	CreatedAt    time.Time `json:"created_at"`
	MessageUUID  string    `json:"message_uuid,omitempty"`
}

// SentFile is a file as it is stored, with the message it went with.
type SentFile struct {
	mmodels.Media
	MessageUUID string `db:"message_uuid"`
}

// Step is something Juno looked up or did for an answer, in the words the agent reads.
type Step struct {
	ID     string `json:"id"`
	Tool   string `json:"tool,omitempty"`
	Label  string `json:"label"`
	Detail string `json:"detail,omitempty"`
	Status string `json:"status"`
	// Action tells a change from a lookup.
	Action bool `json:"action"`
	// ConversationUUID or URL is where the agent sees it.
	ConversationUUID   string    `json:"conversation_uuid,omitempty"`
	ConversationNumber string    `json:"conversation_number,omitempty"`
	URL                string    `json:"url,omitempty"`
	At                 time.Time `json:"at"`
}

type Steps []Step

func (s Steps) Value() (driver.Value, error) {
	if len(s) == 0 {
		return "[]", nil
	}
	b, err := json.Marshal([]Step(s))
	return string(b), err
}

func (s *Steps) Scan(src any) error {
	*s = Steps{}
	b, err := jsonBytes(src)
	if err != nil || len(b) == 0 {
		return err
	}
	return json.Unmarshal(b, (*[]Step)(s))
}

// Mention is a conversation the agent named in a message, where the text says "@" and Name.
type Mention struct {
	Name   string `json:"name"`
	UUID   string `json:"uuid"`
	Number string `json:"number"`
}

type Mentions []Mention

func (m Mentions) Value() (driver.Value, error) {
	if len(m) == 0 {
		return "[]", nil
	}
	b, err := json.Marshal([]Mention(m))
	return string(b), err
}

func (m *Mentions) Scan(src any) error {
	*m = Mentions{}
	b, err := jsonBytes(src)
	if err != nil || len(b) == 0 {
		return err
	}
	return json.Unmarshal(b, (*[]Mention)(m))
}

// Approval is what Juno will only do once the agent confirms.
type Approval struct {
	ID string `json:"id"`
	// Reason tells why it asks: delete, filing, many or outside.
	Reason string         `json:"reason"`
	Items  []ApprovalItem `json:"items"`
}

type ApprovalItem struct {
	Title string `json:"title"`
	// Text is what goes out or gets written, as it will be.
	Text   string          `json:"text,omitempty"`
	Fields []ApprovalField `json:"fields,omitempty"`
}

type ApprovalField struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

func (a *Approval) Value() (driver.Value, error) {
	if a == nil {
		return nil, nil
	}
	b, err := json.Marshal(a)
	return string(b), err
}

func (a *Approval) Scan(src any) error {
	b, err := jsonBytes(src)
	if err != nil || len(b) == 0 {
		return err
	}
	return json.Unmarshal(b, a)
}

func jsonBytes(src any) ([]byte, error) {
	switch v := src.(type) {
	case nil:
		return nil, nil
	case []byte:
		return v, nil
	case string:
		return []byte(v), nil
	}
	return nil, fmt.Errorf("unsupported JSON source %T", src)
}
