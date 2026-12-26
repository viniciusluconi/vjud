package whatsapp

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/stringutil"
)

type WebhookPayload struct {
	Object string         `json:"object"`
	Entry  []WebhookEntry `json:"entry"`
}

type WebhookEntry struct {
	ID      string          `json:"id"`
	Changes []WebhookChange `json:"changes"`
}

type WebhookChange struct {
	Field string       `json:"field"`
	Value WebhookValue `json:"value"`
}

type WebhookValue struct {
	MessagingProduct        string           `json:"messaging_product"`
	Metadata                WebhookMetadata  `json:"metadata"`
	Contacts                []WebhookContact `json:"contacts"`
	Messages                []WebhookMessage `json:"messages"`
	Statuses                []WebhookStatus  `json:"statuses"`
	Event                   string           `json:"event"`
	MessageTemplateID       any              `json:"message_template_id"`
	MessageTemplateName     string           `json:"message_template_name"`
	MessageTemplateLanguage string           `json:"message_template_language"`
	Reason                  string           `json:"reason"`
	Errors                  []WebhookError   `json:"errors"`

	// Number health fields (phone_number_quality_update, account_update).
	CurrentLimit    string                   `json:"current_limit"`
	BanInfo         *WebhookBanInfo          `json:"ban_info"`
	RestrictionInfo []WebhookRestrictionInfo `json:"restriction_info"`
	ViolationInfo   *WebhookViolationInfo    `json:"violation_info"`

	// WhatsApp Business app coexistence fields.
	MessageEchoes []WebhookMessage   `json:"message_echoes"`
	History       []WebhookHistory   `json:"history"`
	StateSync     []WebhookStateSync `json:"state_sync"`
}

// WebhookBanInfo is the state of a ban in an account_update DISABLED_UPDATE event.
type WebhookBanInfo struct {
	WABABanState string `json:"waba_ban_state"`
	WABABanDate  string `json:"waba_ban_date"`
}

// WebhookRestrictionInfo is one restriction in an account_update ACCOUNT_RESTRICTION event.
type WebhookRestrictionInfo struct {
	RestrictionType string      `json:"restriction_type"`
	Expiration      json.Number `json:"expiration"`
}

// WebhookViolationInfo is the violation in an account_update ACCOUNT_VIOLATION event.
type WebhookViolationInfo struct {
	ViolationType string `json:"violation_type"`
}

// WebhookHistory is one chunk of the WhatsApp Business app chat history sync.
type WebhookHistory struct {
	Metadata struct {
		Phase      json.Number `json:"phase"`
		ChunkOrder json.Number `json:"chunk_order"`
		Progress   json.Number `json:"progress"`
	} `json:"metadata"`
	Threads []struct {
		ID      string `json:"id"`
		Context struct {
			WAID     string `json:"wa_id"`
			UserID   string `json:"user_id"`
			Username string `json:"username"`
		} `json:"context"`
		Messages []WebhookMessage `json:"messages"`
	} `json:"threads"`
	Errors []WebhookError `json:"errors"`
}

// WebhookStateSync is a WhatsApp Business app contact change.
type WebhookStateSync struct {
	Type    string `json:"type"`
	Action  string `json:"action"`
	Contact struct {
		FullName    string `json:"full_name"`
		FirstName   string `json:"first_name"`
		PhoneNumber string `json:"phone_number"`
		UserID      string `json:"user_id"`
	} `json:"contact"`
}

type WebhookMetadata struct {
	DisplayPhoneNumber string `json:"display_phone_number"`
	PhoneNumberID      string `json:"phone_number_id"`
}

type WebhookContact struct {
	Profile struct {
		Name     string `json:"name"`
		Username string `json:"username"`
	} `json:"profile"`
	WAID   string `json:"wa_id"`
	UserID string `json:"user_id"`
}

// contactNames is the name of each contact of a delivery, by number and by user ID.
func contactNames(contacts []WebhookContact) map[string]string {
	names := make(map[string]string, 2*len(contacts))
	for _, ct := range contacts {
		for _, id := range []string{ct.WAID, ct.UserID} {
			if id != "" {
				names[id] = ct.name()
			}
		}
	}
	return names
}

func (c WebhookContact) name() string {
	return firstNonEmptyStr(c.Profile.Name, c.Profile.Username)
}

type WebhookMessage struct {
	From      string `json:"from"`
	ID        string `json:"id"`
	Timestamp string `json:"timestamp"`
	Type      string `json:"type"`

	// Coexistence: echoes carry the recipient. The user IDs also come alone, when the contact's number is hidden.
	To         string `json:"to,omitempty"`
	ToUserID   string `json:"to_user_id,omitempty"`
	FromUserID string `json:"from_user_id,omitempty"`

	Edit *struct {
		OriginalMessageID string          `json:"original_message_id"`
		Message           *WebhookMessage `json:"message,omitempty"`
	} `json:"edit,omitempty"`
	Revoke *struct {
		OriginalMessageID string `json:"original_message_id"`
	} `json:"revoke,omitempty"`

	Text *struct {
		Body string `json:"body"`
	} `json:"text,omitempty"`

	Image    *WebhookMedia `json:"image,omitempty"`
	Video    *WebhookMedia `json:"video,omitempty"`
	Audio    *WebhookMedia `json:"audio,omitempty"`
	Document *WebhookMedia `json:"document,omitempty"`
	Sticker  *WebhookMedia `json:"sticker,omitempty"`
	Voice    *WebhookMedia `json:"voice,omitempty"`

	Interactive *struct {
		Type        string `json:"type"`
		ButtonReply *struct {
			ID    string `json:"id"`
			Title string `json:"title"`
		} `json:"button_reply,omitempty"`
		ListReply *struct {
			ID          string `json:"id"`
			Title       string `json:"title"`
			Description string `json:"description"`
		} `json:"list_reply,omitempty"`
	} `json:"interactive,omitempty"`

	Button *struct {
		Text    string `json:"text"`
		Payload string `json:"payload"`
	} `json:"button,omitempty"`

	Location *struct {
		Latitude  json.Number `json:"latitude"`
		Longitude json.Number `json:"longitude"`
		Name      string      `json:"name,omitempty"`
		Address   string      `json:"address,omitempty"`
	} `json:"location,omitempty"`

	Contacts []struct {
		Name struct {
			FormattedName string `json:"formatted_name"`
		} `json:"name"`
		Phones []struct {
			Phone string `json:"phone"`
			WAID  string `json:"wa_id,omitempty"`
		} `json:"phones,omitempty"`
	} `json:"contacts,omitempty"`

	System *struct {
		Type     string `json:"type"`
		Body     string `json:"body"`
		WAID     string `json:"wa_id,omitempty"`
		NewWAID  string `json:"new_wa_id,omitempty"`
		Customer string `json:"customer,omitempty"`

		UserID         string `json:"user_id,omitempty"`
		PreviousUserID string `json:"previous_user_id,omitempty"`
	} `json:"system,omitempty"`

	Reaction *struct {
		MessageID string `json:"message_id"`
		Emoji     string `json:"emoji"`
	} `json:"reaction,omitempty"`

	Context *struct {
		From                string `json:"from"`
		ID                  string `json:"id"`
		Forwarded           bool   `json:"forwarded,omitempty"`
		FrequentlyForwarded bool   `json:"frequently_forwarded,omitempty"`
	} `json:"context,omitempty"`
}

type WebhookMedia struct {
	ID       string `json:"id"`
	MimeType string `json:"mime_type"`
	SHA256   string `json:"sha256"`
	Caption  string `json:"caption,omitempty"`
	Filename string `json:"filename,omitempty"`
	Voice    bool   `json:"voice,omitempty"`
}

type WebhookStatus struct {
	ID           string         `json:"id"`
	Status       string         `json:"status"`
	Timestamp    string         `json:"timestamp"`
	RecipientID  string         `json:"recipient_id"`
	CallbackData string         `json:"biz_opaque_callback_data"`
	Errors       []WebhookError `json:"errors,omitempty"`
	Conversation any            `json:"conversation,omitempty"`
	Pricing      any            `json:"pricing,omitempty"`
}

type WebhookError struct {
	Code      int    `json:"code"`
	Subcode   int    `json:"error_subcode"`
	Title     string `json:"title"`
	Message   string `json:"message"`
	UserMsg   string `json:"error_user_msg"`
	ErrorData struct {
		Details string `json:"details"`
	} `json:"error_data"`
	FBTraceID string `json:"fbtrace_id"`
}

func ParsePayload(body []byte) (*WebhookPayload, error) {
	var p WebhookPayload
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	if err := dec.Decode(&p); err != nil {
		return nil, fmt.Errorf("decoding webhook payload: %w", err)
	}
	return &p, nil
}

func (p *WebhookPayload) ExtractMessages() []ParsedMessage {
	var out []ParsedMessage
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "messages" {
				continue
			}
			names := contactNames(c.Value.Contacts)
			for _, m := range c.Value.Messages {
				contactName, ok := names[firstNonEmptyStr(m.From, m.FromUserID)]
				if !ok && len(c.Value.Contacts) == 1 {
					contactName = c.Value.Contacts[0].name()
				}
				pm := parseWebhookMessage(m, contactName, c.Value.Metadata.PhoneNumberID)
				pm.ContactUserID = m.FromUserID
				out = append(out, pm)
			}
		}
	}
	return out
}

// ExtractEchoes returns the messages the business sent from the WhatsApp Business
// app (coexistence). From holds the contact's number, as for inbound messages.
func (p *WebhookPayload) ExtractEchoes() []ParsedMessage {
	var out []ParsedMessage
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "smb_message_echoes" {
				continue
			}
			names := contactNames(c.Value.Contacts)
			for _, m := range c.Value.MessageEchoes {
				out = append(out, parseSentMessage(m, names[firstNonEmptyStr(m.To, m.ToUserID)], c.Value.Metadata.PhoneNumberID, MessageSourceEcho))
			}
		}
	}
	return out
}

// ExtractHistory returns the chat history shared from the WhatsApp Business app,
// plus the errors Meta reports instead of history (e.g. sharing turned off).
// The files of recent messages come after their chunk, in notices of their own.
func (p *WebhookPayload) ExtractHistory() ([]ParsedMessage, []ParsedHistoryError) {
	var (
		out  []ParsedMessage
		errs []ParsedHistoryError
	)
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "history" {
				continue
			}
			phoneNumberID := c.Value.Metadata.PhoneNumberID
			businessNumber := c.Value.Metadata.DisplayPhoneNumber
			for _, m := range c.Value.Messages {
				if m.From == businessNumber && m.FromUserID == "" {
					out = append(out, parseSentMessage(m, "", phoneNumberID, MessageSourceHistory))
					continue
				}
				pm := parseWebhookMessage(m, "", phoneNumberID)
				pm.Source = MessageSourceHistory
				pm.ContactUserID = m.FromUserID
				out = append(out, pm)
			}
			for _, m := range c.Value.MessageEchoes {
				out = append(out, parseSentMessage(m, "", phoneNumberID, MessageSourceHistory))
			}
			for _, h := range c.Value.History {
				for _, he := range h.Errors {
					errs = append(errs, ParsedHistoryError{PhoneNumberID: phoneNumberID, Code: he.Code, Title: he.Title})
				}
				for _, th := range h.Threads {
					contact := th.Context.WAID
					for _, m := range th.Messages {
						pm := parseWebhookMessage(m, "", phoneNumberID)
						pm.Source = MessageSourceHistory
						pm.ContactUserID = th.Context.UserID
						// Only messages from the contact carry from_user_id.
						pm.Outgoing = m.FromUserID == "" && (m.From == businessNumber || (contact != "" && m.From != contact))
						// The thread names the contact. Without a number, From would be the business's own.
						if contact != "" || pm.Outgoing {
							pm.From = contact
						}
						out = append(out, pm)
					}
				}
			}
		}
	}
	return out, errs
}

// ExtractContactSyncs returns the WhatsApp Business app contact changes.
func (p *WebhookPayload) ExtractContactSyncs() []ParsedContactSync {
	var out []ParsedContactSync
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "smb_app_state_sync" {
				continue
			}
			for _, s := range c.Value.StateSync {
				if s.Type != "contact" {
					continue
				}
				out = append(out, ParsedContactSync{
					PhoneNumberID: c.Value.Metadata.PhoneNumberID,
					Phone:         s.Contact.PhoneNumber,
					FullName:      s.Contact.FullName,
					FirstName:     s.Contact.FirstName,
					UserID:        s.Contact.UserID,
					Action:        s.Action,
				})
			}
		}
	}
	return out
}

// ExtractAccountUpdates returns account lifecycle events (account_update).
func (p *WebhookPayload) ExtractAccountUpdates() []ParsedAccountUpdate {
	var out []ParsedAccountUpdate
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "account_update" {
				continue
			}
			out = append(out, ParsedAccountUpdate{WABAID: e.ID, Event: c.Value.Event})
		}
	}
	return out
}

// ExtractNumberHealthEvents returns what Meta says about the number's standing:
// quality rating changes and account restrictions, bans and violations.
func (p *WebhookPayload) ExtractNumberHealthEvents() []ParsedHealthEvent {
	var out []ParsedHealthEvent
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			v := c.Value
			switch c.Field {
			case "phone_number_quality_update":
				out = append(out, ParsedHealthEvent{Field: c.Field, Event: v.Event, Detail: v.CurrentLimit})
			case "account_update":
				ev := ParsedHealthEvent{Field: c.Field, Event: v.Event}
				switch {
				case v.BanInfo != nil:
					ev.Detail = v.BanInfo.WABABanState
				case v.ViolationInfo != nil:
					ev.Detail = v.ViolationInfo.ViolationType
				case len(v.RestrictionInfo) > 0:
					types := make([]string, 0, len(v.RestrictionInfo))
					for _, r := range v.RestrictionInfo {
						types = append(types, r.RestrictionType)
						if t := parseUnixSeconds(r.Expiration.String()); t.After(ev.Until) {
							ev.Until = t
						}
					}
					ev.Detail = strings.Join(types, ",")
				}
				switch strings.ToUpper(v.Event) {
				case "ACCOUNT_RESTRICTION", "ACCOUNT_VIOLATION", "DISABLED_UPDATE":
					out = append(out, ev)
				}
			}
		}
	}
	return out
}

// parseSentMessage reads a message the business sent, which names the contact as its recipient.
func parseSentMessage(m WebhookMessage, contactName, phoneNumberID, source string) ParsedMessage {
	pm := parseWebhookMessage(m, contactName, phoneNumberID)
	pm.From = m.To
	pm.ContactUserID = m.ToUserID
	pm.Outgoing = true
	pm.Source = source
	return pm
}

func parseWebhookMessage(m WebhookMessage, contactName, phoneNumberID string) ParsedMessage {
	pm := ParsedMessage{
		From:          m.From,
		ID:            m.ID,
		Timestamp:     parseUnixSeconds(m.Timestamp),
		Type:          m.Type,
		ContactName:   contactName,
		PhoneNumberID: phoneNumberID,
	}
	if m.Context != nil {
		pm.ContextID = m.Context.ID
		pm.Forwarded = m.Context.Forwarded || m.Context.FrequentlyForwarded
		pm.FrequentlyForwarded = m.Context.FrequentlyForwarded
	}
	switch m.Type {
	case "reaction":
		if m.Reaction != nil {
			pm.ReactionToID = m.Reaction.MessageID
			pm.ReactionEmoji = m.Reaction.Emoji
		}
	case "text":
		if m.Text != nil {
			pm.Text = m.Text.Body
		}
	case "image":
		applyMedia(&pm, m.Image)
	case "video":
		applyMedia(&pm, m.Video)
	case "audio":
		applyMedia(&pm, m.Audio)
	case "voice":
		applyMedia(&pm, m.Voice)
	case "document":
		applyMedia(&pm, m.Document)
	case "sticker":
		applyMedia(&pm, m.Sticker)
	case "interactive":
		if m.Interactive != nil {
			if m.Interactive.ButtonReply != nil {
				pm.ButtonReplyID = m.Interactive.ButtonReply.ID
				pm.Text = m.Interactive.ButtonReply.Title
			}
			if m.Interactive.ListReply != nil {
				pm.ListReplyID = m.Interactive.ListReply.ID
				pm.Text = m.Interactive.ListReply.Title
			}
		}
	case "button":
		if m.Button != nil {
			pm.ButtonReplyID = m.Button.Payload
			pm.Text = m.Button.Text
		}
	case "location":
		if m.Location != nil {
			pm.Text = locationText(m.Location.Name, m.Location.Address, m.Location.Latitude.String(), m.Location.Longitude.String())
		}
	case "contacts":
		var lines []string
		for _, c := range m.Contacts {
			phone := ""
			if len(c.Phones) > 0 {
				phone = c.Phones[0].Phone
			}
			lines = append(lines, strings.TrimSpace(strings.TrimSuffix(c.Name.FormattedName+" "+phone, " ")))
		}
		pm.Text = strings.Join(lines, "\n")
	case "system":
		if m.System != nil {
			pm.SystemType = m.System.Type
			pm.SystemNewWAID = firstNonEmptyStr(m.System.NewWAID, m.System.WAID)
			pm.SystemNewUserID = m.System.UserID
			pm.SystemPreviousUserID = m.System.PreviousUserID
			pm.Text = m.System.Body
		}
	case "edit":
		if m.Edit != nil {
			pm.EditOfID = m.Edit.OriginalMessageID
			if m.Edit.Message != nil {
				edited := parseWebhookMessage(*m.Edit.Message, contactName, phoneNumberID)
				pm.Text = firstNonEmptyStr(edited.Text, edited.Caption)
			}
		}
	case "revoke":
		if m.Revoke != nil {
			pm.RevokeOfID = m.Revoke.OriginalMessageID
		}
	}
	// PostgreSQL refuses a NUL, which would keep the message out of the app for good.
	for _, text := range []*string{&pm.Text, &pm.Caption, &pm.Filename, &pm.ContactName, &pm.ReactionEmoji} {
		*text = stringutil.SanitizeUTF8(*text)
	}
	return pm
}

// ContactID is what identifies the contact: the number or, when WhatsApp hides it, the user ID.
func (m ParsedMessage) ContactID() string {
	return firstNonEmptyStr(m.From, m.ContactUserID)
}

// IsUserID reports whether a contact's identifier is a WhatsApp user ID ("BR.1349…") and not a number.
func IsUserID(identifier string) bool {
	return strings.Contains(identifier, ".")
}

func (p *WebhookPayload) ExtractStatuses() []ParsedStatus {
	var out []ParsedStatus
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "messages" {
				continue
			}
			for _, s := range c.Value.Statuses {
				ps := ParsedStatus{
					MessageID:   s.ID,
					MessageUUID: s.CallbackData,
					Status:      s.Status,
					Timestamp:   parseUnixSeconds(s.Timestamp),
				}
				if len(s.Errors) > 0 {
					err := s.Errors[0]
					ps.ErrorCode = err.Code
					ps.UserMsg = firstNonEmptyStr(err.ErrorData.Details, err.UserMsg, err.Message)
				}
				out = append(out, ps)
			}
		}
	}
	return out
}

func (p *WebhookPayload) ExtractTemplateStatusUpdates() []ParsedTemplateStatus {
	var out []ParsedTemplateStatus
	for _, e := range p.Entry {
		for _, c := range e.Changes {
			if c.Field != "message_template_status_update" {
				continue
			}
			out = append(out, ParsedTemplateStatus{
				WABAID:         e.ID,
				Event:          c.Value.Event,
				TemplateName:   c.Value.MessageTemplateName,
				Language:       c.Value.MessageTemplateLanguage,
				Reason:         c.Value.Reason,
				MetaTemplateID: stringifyTemplateID(c.Value.MessageTemplateID),
			})
		}
	}
	return out
}

// VerifySignature validates Meta's full X-Hub-Signature-256 header value (e.g. "sha256=abc...") against the raw body.
func VerifySignature(body []byte, signatureHeader, appSecret string) bool {
	if appSecret == "" || signatureHeader == "" {
		return false
	}
	parts := strings.SplitN(signatureHeader, "=", 2)
	if len(parts) != 2 || parts[0] != "sha256" {
		return false
	}
	return hmac.Equal([]byte(sign(body, appSecret)), []byte(parts[1]))
}

// sign is the HMAC-SHA256 that proves to know the app secret, in hex.
func sign(text []byte, appSecret string) string {
	mac := hmac.New(sha256.New, []byte(appSecret))
	mac.Write(text)
	return hex.EncodeToString(mac.Sum(nil))
}

func applyMedia(pm *ParsedMessage, m *WebhookMedia) {
	if m == nil {
		return
	}
	pm.MediaID = m.ID
	pm.MediaMimeType = m.MimeType
	pm.Caption = m.Caption
	pm.Filename = m.Filename
}

func locationText(name, address, lat, lng string) string {
	var lines []string
	if label := strings.TrimSpace(strings.Trim(name+", "+address, ", ")); label != "" {
		lines = append(lines, label)
	}
	if lat != "" && lng != "" {
		lines = append(lines, "https://www.google.com/maps?q="+lat+","+lng)
	}
	return strings.Join(lines, "\n")
}

func firstNonEmptyStr(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

func parseUnixSeconds(s string) time.Time {
	if s == "" {
		return time.Time{}
	}
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return time.Time{}
	}
	return time.Unix(n, 0).UTC()
}

func stringifyTemplateID(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatInt(int64(t), 10)
	case json.Number:
		return t.String()
	default:
		return ""
	}
}
