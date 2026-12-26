// Package whatsapp provides a client for the WhatsApp Cloud API and helpers for parsing Meta webhook payloads.
package whatsapp

import (
	"errors"
	"fmt"
	"time"
)

const DefaultAPIVersion = "v26.0"

// Account holds the per-inbox Meta Graph API credentials, already decrypted at the call site.
type Account struct {
	PhoneNumberID string
	WABAID        string
	AccessToken   string
	AppSecret     string
	APIVersion    string

	messageUUID string
}

// ForMessage makes Meta name the message in the delivery statuses of what the account sends.
func (a Account) ForMessage(uuid string) Account {
	a.messageUUID = uuid
	return a
}

// ErrUnconfirmed means a message may have reached Meta, whose answer never came.
var ErrUnconfirmed = errors.New("whatsapp did not confirm the message")

// ErrPhoneNumberNotInWABA means the phone number is of another WhatsApp Business account.
var ErrPhoneNumberNotInWABA = errors.New("the phone number does not belong to the WhatsApp Business account")

// ErrAppSecretMismatch means the app secret is not of the app that created the access token.
var ErrAppSecretMismatch = errors.New("the app secret does not belong to the app of the access token")

type MetaAPIError struct {
	StatusCode int    `json:"-"`
	Message    string `json:"message"`
	Type       string `json:"type"`
	Code       int    `json:"code"`
	Subcode    int    `json:"error_subcode"`
	UserMsg    string `json:"error_user_msg"`
	FBTraceID  string `json:"fbtrace_id"`
}

type metaErrorEnvelope struct {
	Error struct {
		Message      string `json:"message"`
		Type         string `json:"type"`
		Code         int    `json:"code"`
		ErrorSubcode int    `json:"error_subcode"`
		ErrorUserMsg string `json:"error_user_msg"`
		FBTraceID    string `json:"fbtrace_id"`
	} `json:"error"`
}

type SendResponse struct {
	MessagingProduct string `json:"messaging_product"`
	Contacts         []struct {
		Input string `json:"input"`
		WAID  string `json:"wa_id"`
	} `json:"contacts"`
	Messages []struct {
		ID            string `json:"id"`
		MessageStatus string `json:"message_status"`
	} `json:"messages"`
}

type MediaInfo struct {
	URL              string `json:"url"`
	MimeType         string `json:"mime_type"`
	SHA256           string `json:"sha256"`
	FileSize         int64  `json:"file_size"`
	ID               string `json:"id"`
	MessagingProduct string `json:"messaging_product"`
}

type UploadMediaResponse struct {
	ID string `json:"id"`
}

type MetaTemplate struct {
	ID             string              `json:"id"`
	Name           string              `json:"name"`
	Language       string              `json:"language"`
	Category       string              `json:"category"`
	Status         string              `json:"status"`
	Components     []TemplateComponent `json:"components"`
	QualityScore   any                 `json:"quality_score,omitempty"`
	RejectedReason string              `json:"rejected_reason,omitempty"`
}

type TemplateComponent struct {
	Type    string           `json:"type"`
	Format  string           `json:"format,omitempty"`
	Text    string           `json:"text,omitempty"`
	Example map[string]any   `json:"example,omitempty"`
	Buttons []TemplateButton `json:"buttons,omitempty"`
}

type TemplateButton struct {
	Type        string   `json:"type"`
	Text        string   `json:"text,omitempty"`
	URL         string   `json:"url,omitempty"`
	PhoneNumber string   `json:"phone_number,omitempty"`
	Example     []string `json:"example,omitempty"`
}

type TemplateSubmission struct {
	Name            string              `json:"name"`
	Language        string              `json:"language"`
	Category        string              `json:"category"`
	ParameterFormat string              `json:"parameter_format,omitempty"`
	Components      []TemplateComponent `json:"components"`
}

// TemplateEdit is the payload sent to Meta when editing a template. Name and language are immutable on Meta so they are omitted.
type TemplateEdit struct {
	Category        string              `json:"category,omitempty"`
	ParameterFormat string              `json:"parameter_format,omitempty"`
	Components      []TemplateComponent `json:"components"`
}

type ParsedMessage struct {
	From          string
	ID            string
	Timestamp     time.Time
	Type          string
	Text          string
	ButtonReplyID string
	ListReplyID   string
	MediaID       string
	MediaMimeType string
	Caption       string
	Filename      string
	ContactName   string
	PhoneNumberID string
	ContextID     string
	SystemType    string
	SystemNewWAID string
	// The contact's WhatsApp user ID before and after a change of number.
	SystemPreviousUserID string
	SystemNewUserID      string

	// Set for copies of messages from the WhatsApp Business app (coexistence):
	// echoes of what the business sent from the app, and the chat history sync.
	Source        string // MessageSourceEcho or MessageSourceHistory, empty for live inbound messages.
	Outgoing      bool   // Sent by the business. From is then the contact's number.
	ContactUserID string // The contact's WhatsApp user ID (BSUID). It comes alone when the number of a contact with a username is hidden.
	EditOfID      string // An edit's original message ID.
	RevokeOfID    string // A revoke's original message ID.

	// A reaction names the message it reacts to. An empty emoji takes the reaction back.
	ReactionToID  string
	ReactionEmoji string

	// Forwarded is set when WhatsApp marks the message as forwarded, FrequentlyForwarded when it went through many chats.
	Forwarded           bool
	FrequentlyForwarded bool
}

const (
	MessageSourceEcho    = "echo"
	MessageSourceHistory = "history"
)

// MessageTypeMediaPlaceholder is a message of the history sync that had a file, whose kind Meta does not say.
const MessageTypeMediaPlaceholder = "media_placeholder"

// ParsedContactSync is a contact added, edited or removed in the WhatsApp Business app.
type ParsedContactSync struct {
	PhoneNumberID string
	Phone         string
	FullName      string
	FirstName     string
	UserID        string
	Action        string // "add" (added or edited) or "remove".
}

// ParsedHistoryError is a history sync failure, e.g. the business turned history sharing off.
type ParsedHistoryError struct {
	PhoneNumberID string
	Code          int
	Title         string
}

// ParsedAccountUpdate is an account lifecycle event, e.g. PARTNER_REMOVED.
type ParsedAccountUpdate struct {
	WABAID string
	Event  string
}

// ParsedHealthEvent is a webhook event about the number's standing.
type ParsedHealthEvent struct {
	Field  string
	Event  string
	Detail string
	// Until is when a restriction ends, when Meta says.
	Until time.Time
}

type ParsedStatus struct {
	ErrorCode int
	MessageID string
	// MessageUUID is the message as ForMessage named it.
	MessageUUID string
	Status      string
	Timestamp   time.Time
	UserMsg     string
}

type ParsedTemplateStatus struct {
	WABAID         string
	Event          string
	TemplateName   string
	Language       string
	Reason         string
	MetaTemplateID string
}

func (a Account) Version() string {
	if a.APIVersion == "" {
		return DefaultAPIVersion
	}
	return a.APIVersion
}

// Error is for the log: what Meta said, with the codes its support asks for.
func (e *MetaAPIError) Error() string {
	text := fmt.Sprintf("%s (code %d, subcode %d, trace %s)", e.Message, e.Code, e.Subcode, e.FBTraceID)
	if e.UserMsg != "" {
		text += ": " + e.UserMsg
	}
	return text
}

// UserText is what to show to a person: Meta's text for them, when it sends one.
func (e *MetaAPIError) UserText() string {
	if e.UserMsg != "" {
		return e.UserMsg
	}
	return e.Message
}
