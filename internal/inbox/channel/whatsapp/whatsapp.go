// Package whatsapp implements a WhatsApp Cloud API inbox.
package whatsapp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/inbox"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/zerodha/logf"
)

const ChannelWhatsApp = "whatsapp"

const MetaCallTimeout = 30 * time.Second

// Covers uploading a file up to Meta's 100 MB document cap, then the send call.
const attachmentSendTimeout = 5*time.Minute + MetaCallTimeout

const (
	sendMaxAttempts  = 3
	sendRetryBackoff = 2 * time.Second
)

// Meta's published per-media-type upload size caps.
const (
	maxImageBytes    = 5 * 1024 * 1024
	maxVideoBytes    = 16 * 1024 * 1024
	maxAudioBytes    = 16 * 1024 * 1024
	maxDocumentBytes = 100 * 1024 * 1024
)

var supportedMediaMIMETypes = map[string]struct{}{
	"audio/aac":                     {},
	"audio/mp4":                     {},
	"audio/mpeg":                    {},
	"audio/amr":                     {},
	"audio/ogg":                     {},
	"audio/opus":                    {},
	"application/vnd.ms-powerpoint": {},
	"application/msword":            {},
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document":   {},
	"application/vnd.openxmlformats-officedocument.presentationml.presentation": {},
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":         {},
	"application/pdf":          {},
	"text/plain":               {},
	"application/vnd.ms-excel": {},
	"image/jpeg":               {},
	"image/png":                {},
	"video/mp4":                {},
	"video/3gpp":               {},
	"video/3gp":                {},
}

// Config is the per-inbox WhatsApp configuration from the inbox config JSONB, with tokens already decrypted.
type Config struct {
	PhoneNumberID      string `json:"phone_number_id"`
	WABAID             string `json:"waba_id"`
	AccessToken        string `json:"access_token"`
	AppSecret          string `json:"app_secret"`
	WebhookVerifyToken string `json:"webhook_verify_token"`
	APIVersion         string `json:"api_version"`
	// BusinessApp is set for numbers that stay on the WhatsApp Business app (coexistence).
	BusinessApp bool `json:"business_app,omitempty"`
	// NumberWebhook points only this number's webhook here, not the whole account's, which other systems may use.
	NumberWebhook bool `json:"number_webhook,omitempty"`

	CSATTemplateLanguage   string `json:"csat_template_language"`
	CSATTemplateBody       string `json:"csat_template_body"`
	CSATTemplateButtonText string `json:"csat_template_button_text"`
}

func (c Config) Account() whatsapp.Account {
	return whatsapp.Account{
		PhoneNumberID: c.PhoneNumberID,
		WABAID:        c.WABAID,
		AccessToken:   c.AccessToken,
		AppSecret:     c.AppSecret,
		APIVersion:    c.APIVersion,
	}
}

// SendMeta is the per-message metadata threaded through OutboundMessage.Meta. A set TemplateName means a template send.
type SendMeta struct {
	ToPhone               string                    `json:"to_phone"`
	ReplyToWAMessageID    string                    `json:"reply_to_wa_message_id,omitempty"`
	TemplateName          string                    `json:"template_name,omitempty"`
	TemplateLanguage      string                    `json:"template_language,omitempty"`
	TemplateParams        map[string]string         `json:"template_params,omitempty"`
	TemplateHeaderType    string                    `json:"template_header_type,omitempty"`
	TemplateHeaderContent string                    `json:"template_header_content,omitempty"`
	TemplateBodyContent   string                    `json:"template_body_content,omitempty"`
	TemplateButtons       []whatsapp.TemplateButton `json:"template_buttons,omitempty"`
	// ViaLinkedDevice sends from the WhatsApp Business app's linked device, outside the 24h window.
	ViaLinkedDevice bool `json:"via_linked_device,omitempty"`
}

// LinkedSender sends from a linked device of the number's WhatsApp Business app.
type LinkedSender interface {
	// MessageID is the ID the message goes out with: the one of an earlier try WhatsApp did not confirm, or a new one.
	MessageID(inboxID int, messageUUID string) (string, error)
	SendText(ctx context.Context, inboxID int, id, messageUUID, toPhone, text string) error
	SendMedia(ctx context.Context, inboxID int, id, messageUUID, toPhone string, media linked.Media) error
}

// SourceIDUpdater persists the Meta message ID for status correlation.
type SourceIDUpdater interface {
	UpdateMessageSourceID(messageUUID, sourceID string) error
}

type WhatsApp struct {
	id            int
	name          string
	config        Config
	client        *whatsapp.Client
	lo            *logf.Logger
	messageStore  inbox.MessageStore
	sourceUpdater SourceIDUpdater
	linked        LinkedSender
	retryBackoff  time.Duration
}

type Opts struct {
	ID            int
	Name          string
	Config        Config
	Client        *whatsapp.Client
	Lo            *logf.Logger
	SourceUpdater SourceIDUpdater
	Linked        LinkedSender
}

func New(store inbox.MessageStore, opts Opts) (*WhatsApp, error) {
	if opts.Client == nil {
		return nil, fmt.Errorf("whatsapp client is required")
	}
	if opts.Config.PhoneNumberID == "" || opts.Config.AccessToken == "" {
		return nil, fmt.Errorf("phone_number_id and access_token are required")
	}
	if opts.Lo == nil {
		return nil, fmt.Errorf("logger is required")
	}
	return &WhatsApp{
		id:            opts.ID,
		name:          opts.Name,
		config:        opts.Config,
		client:        opts.Client,
		lo:            opts.Lo,
		messageStore:  store,
		sourceUpdater: opts.SourceUpdater,
		linked:        opts.Linked,
		retryBackoff:  sendRetryBackoff,
	}, nil
}

func (w *WhatsApp) Identifier() int          { return w.id }
func (w *WhatsApp) Config() Config           { return w.config }
func (w *WhatsApp) Channel() string          { return ChannelWhatsApp }
func (w *WhatsApp) Name() string             { return w.name }
func (w *WhatsApp) FromAddress() string      { return "" }
func (w *WhatsApp) ReplyToAddress() string   { return "" }
func (w *WhatsApp) FromNameTemplate() string { return "" }
func (w *WhatsApp) Close() error             { return nil }

// Receive is a no-op. Inbound messages arrive via the webhook handler.
func (w *WhatsApp) Receive(ctx context.Context) error { return nil }

// Retries a 429 or 5xx only, since a send carries no idempotency key and Meta may already have accepted it.
func (w *WhatsApp) Send(message models.OutboundMessage) error {
	var err error
	for attempt := 1; ; attempt++ {
		err = w.send(message)
		if err == nil || attempt >= sendMaxAttempts || !metaRefusedSend(err) {
			return err
		}
		w.lo.Warn("meta refused the whatsapp send, retrying", "message_uuid", message.UUID, "attempt", attempt, "error", err)
		time.Sleep(w.retryBackoff * time.Duration(attempt))
	}
}

func metaRefusedSend(err error) bool {
	var me *whatsapp.MetaAPIError
	if !errors.As(err, &me) {
		return false
	}
	return me.StatusCode == http.StatusTooManyRequests || me.StatusCode >= http.StatusInternalServerError
}

func (w *WhatsApp) send(message models.OutboundMessage) error {
	meta, err := parseSendMeta(message.Meta)
	if err != nil {
		return fmt.Errorf("parsing whatsapp send meta: %w", err)
	}
	if meta.ToPhone == "" {
		return fmt.Errorf("missing recipient phone number on outbound message")
	}

	if meta.ViaLinkedDevice {
		// The device sends one message at a time, so it counts the time of each from its turn.
		return w.sendLinked(context.Background(), meta, message)
	}

	timeout := MetaCallTimeout
	if len(message.Attachments) > 0 {
		timeout = attachmentSendTimeout
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	acc := w.config.Account().ForMessage(message.UUID)
	var sourceID string

	switch {
	case meta.TemplateName != "":
		sourceID, err = w.sendTemplate(ctx, acc, meta, message)

	case len(message.Attachments) > 0:
		sourceID, err = w.sendAttachment(ctx, acc, meta, message)

	case strings.TrimSpace(textBody(message)) != "":
		sourceID, err = w.client.SendText(ctx, acc, meta.ToPhone, textBody(message), meta.ReplyToWAMessageID)

	default:
		return fmt.Errorf("outbound message has no content")
	}

	if sourceID != "" && w.sourceUpdater != nil {
		if upErr := w.sourceUpdater.UpdateMessageSourceID(message.UUID, sourceID); upErr != nil {
			w.lo.Error("failed to persist whatsapp source id", "message_uuid", message.UUID, "source_id", sourceID, "error", upErr)
		}
	}
	return err
}

// sendLinked sends from the linked device. The message's ID is stored before
// the send, so the copy Meta's webhook echoes back is matched instead of stored twice.
func (w *WhatsApp) sendLinked(ctx context.Context, meta SendMeta, message models.OutboundMessage) error {
	if w.linked == nil {
		return linked.ErrNotReady
	}
	id, err := w.linked.MessageID(w.id, message.UUID)
	if err != nil {
		return err
	}
	if w.sourceUpdater != nil {
		if err := w.sourceUpdater.UpdateMessageSourceID(message.UUID, id); err != nil {
			return fmt.Errorf("storing linked device message id: %w", err)
		}
	}
	if len(message.Attachments) == 0 {
		text := textBody(message)
		if strings.TrimSpace(text) == "" {
			return fmt.Errorf("outbound message has no content")
		}
		return w.linked.SendText(ctx, w.id, id, message.UUID, meta.ToPhone, text)
	}
	if len(message.Attachments) > 1 {
		return fmt.Errorf("whatsapp accepts one attachment per message, got %d", len(message.Attachments))
	}
	att := message.Attachments[0]
	if err := RejectMedia(att.Name, att.ContentType, att.Size); err != nil {
		return err
	}
	media := linked.Media{
		Type:     mediaTypeForAttachment(att),
		Data:     att.Content,
		MIMEType: normalizeMIME(att.ContentType),
		FileName: att.Name,
		Caption:  strings.TrimSpace(textBody(message)),
	}
	if voice, ok := voiceNoteFor(att); ok {
		media.Type = "audio"
		media.MIMEType = "audio/ogg; codecs=opus"
		media.Voice = true
		media.Seconds = voice.Seconds
		media.Waveform = voice.Waveform
	}
	return w.linked.SendMedia(ctx, w.id, id, message.UUID, meta.ToPhone, media)
}

// sendTemplate sends an approved template. A document header takes the message's PDF.
func (w *WhatsApp) sendTemplate(ctx context.Context, acc whatsapp.Account, meta SendMeta, message models.OutboundMessage) (string, error) {
	parts := whatsapp.TemplateSendParts{
		HeaderType:    meta.TemplateHeaderType,
		HeaderContent: meta.TemplateHeaderContent,
		BodyContent:   meta.TemplateBodyContent,
		Buttons:       meta.TemplateButtons,
		Params:        meta.TemplateParams,
	}
	if strings.EqualFold(meta.TemplateHeaderType, "DOCUMENT") {
		if len(message.Attachments) != 1 {
			return "", fmt.Errorf("a template with a document header takes one PDF, got %d files", len(message.Attachments))
		}
		att := message.Attachments[0]
		mediaID, err := w.client.UploadMedia(ctx, acc, att.Content, att.ContentType, att.Name)
		if err != nil {
			return "", fmt.Errorf("uploading template document to meta: %w", err)
		}
		parts.HeaderMediaID, parts.HeaderFilename = mediaID, att.Name
	}
	return w.client.SendTemplate(ctx, acc, meta.ToPhone, meta.TemplateName, meta.TemplateLanguage, whatsapp.BuildSendComponents(parts))
}

// sendAttachment uploads and sends one attachment. Meta accepts only one media per message.
func (w *WhatsApp) sendAttachment(ctx context.Context, acc whatsapp.Account, meta SendMeta, message models.OutboundMessage) (string, error) {
	if len(message.Attachments) > 1 {
		return "", fmt.Errorf("whatsapp accepts one attachment per message, got %d", len(message.Attachments))
	}
	att := message.Attachments[0]
	if err := RejectMedia(att.Name, att.ContentType, att.Size); err != nil {
		return "", err
	}

	contentType, mediaType := att.ContentType, mediaTypeForAttachment(att)
	// Meta plays an Ogg Opus file sent with the voice flag as a voice message.
	if _, ok := voiceNoteFor(att); ok {
		contentType, mediaType = "audio/ogg", "voice"
	}
	mediaID, err := w.client.UploadMedia(ctx, acc, att.Content, contentType, att.Name)
	if err != nil {
		return "", fmt.Errorf("uploading attachment to meta: %w", err)
	}
	return w.client.SendMedia(ctx, acc, meta.ToPhone, mediaType, mediaID, strings.TrimSpace(textBody(message)), att.Name, meta.ReplyToWAMessageID)
}

// SupportsCaption reports whether media of this content type can carry a caption. Audio can't.
func SupportsCaption(contentType string) bool {
	return mediaTypeForAttachment(attachment.Attachment{ContentType: contentType}) != "audio"
}

// MediaError says why WhatsApp does not take a file. People read the text of Key, which takes the name and, for a
// file too large, the size in MB it can have.
type MediaError struct {
	Key    string
	Name   string
	MaxMB  int
	reason string
}

func (e *MediaError) Error() string {
	return fmt.Sprintf("WhatsApp can't send %s: %s", e.Name, e.reason)
}

// RejectMedia returns a *MediaError when WhatsApp won't take the file.
func RejectMedia(name, contentType string, size int) error {
	mime := normalizeMIME(contentType)
	if mime == "image/webp" {
		return &MediaError{Key: "conversation.whatsapp.error.webp", Name: name, reason: "WebP images aren't supported. Convert to JPEG or PNG"}
	}
	if _, ok := supportedMediaMIMETypes[mime]; !ok {
		return &MediaError{Key: "conversation.whatsapp.error.fileType", Name: name, reason: "unsupported type " + contentType}
	}
	mediaType := mediaTypeForAttachment(attachment.Attachment{ContentType: contentType})
	if max := maxMediaBytes(mediaType); size > max {
		return &MediaError{
			Key:    "conversation.whatsapp.fileSizeExceeded",
			Name:   name,
			MaxMB:  max / (1024 * 1024),
			reason: fmt.Sprintf("%s exceeds the %s %s limit", humanBytes(size), humanBytes(max), mediaType),
		}
	}
	return nil
}

func parseSendMeta(raw json.RawMessage) (SendMeta, error) {
	var meta SendMeta
	if len(raw) == 0 {
		return meta, nil
	}
	// SendMeta lives under a "whatsapp" key in message.meta to avoid colliding with email's to/cc keys.
	var envelope struct {
		WhatsApp json.RawMessage `json:"whatsapp"`
	}
	if err := json.Unmarshal(raw, &envelope); err == nil && len(envelope.WhatsApp) > 0 {
		if err := json.Unmarshal(envelope.WhatsApp, &meta); err != nil {
			return meta, fmt.Errorf("decoding whatsapp meta envelope: %w", err)
		}
		return meta, nil
	}
	if err := json.Unmarshal(raw, &meta); err != nil {
		return meta, err
	}
	return meta, nil
}

// textBody renders HTML replies with WhatsApp formatting markers. Raw HTML must never reach WhatsApp verbatim.
func textBody(m models.OutboundMessage) string {
	if m.ContentType == models.ContentTypeHTML && m.Content != "" {
		return stringutil.HTML2WhatsApp(m.Content)
	}
	if m.TextContent != "" {
		return m.TextContent
	}
	return m.Content
}

func maxMediaBytes(mediaType string) int {
	switch mediaType {
	case "image":
		return effectiveLimit(maxImageBytes)
	case "video":
		return effectiveLimit(maxVideoBytes)
	case "audio":
		return effectiveLimit(maxAudioBytes)
	}
	return effectiveLimit(maxDocumentBytes)
}

func humanBytes(n int) string {
	switch {
	case n >= 1024*1024:
		return fmt.Sprintf("%.1f MB", float64(n)/(1024*1024))
	case n >= 1024:
		return fmt.Sprintf("%.0f KB", float64(n)/1024)
	}
	return fmt.Sprintf("%d B", n)
}

func normalizeMIME(contentType string) string {
	mime := strings.ToLower(strings.TrimSpace(contentType))
	if i := strings.Index(mime, ";"); i >= 0 {
		mime = strings.TrimSpace(mime[:i])
	}
	return mime
}

func mediaTypeForAttachment(att attachment.Attachment) string {
	switch normalizeMIME(att.ContentType) {
	case "image/jpeg", "image/png":
		return "image"
	case "video/mp4", "video/3gpp", "video/3gp":
		return "video"
	case "audio/aac", "audio/mp4", "audio/mpeg", "audio/amr", "audio/ogg", "audio/opus":
		return "audio"
	}
	return "document"
}

// effectiveLimit keeps 2% headroom below Meta's hard caps to absorb size-measurement skew at the boundary.
func effectiveLimit(n int) int {
	return n * 98 / 100
}
