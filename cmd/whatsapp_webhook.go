package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/conversation"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	wtmodels "github.com/abhinavxd/libredesk/internal/whatsapp/template/models"
	"github.com/valyala/fasthttp"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/fastglue"
)

const (
	whatsAppDefaultContactName = "Contact"
	// Retry window for a status whose message row is missing. Older events reference a wamid that will never exist locally.
	// Must exceed whatsAppReclaimMinIdle, since an entry left by a run that stopped may wait that long.
	whatsAppStatusNotFoundGrace = 30 * time.Minute

	whatsAppMediaAttemptTimeout = 3 * time.Minute
	whatsAppMediaMaxAttempts    = 3
	// whatsAppMediaGiveUp is how long the queue keeps trying a download that fails. It must end before the queue
	// runs out of attempts, so the agents are told that the file will not come.
	whatsAppMediaGiveUp = 6 * time.Hour
	// whatsAppHistoryMediaAge is how old a message of the history sync may be for Meta to send its file: two weeks
	// at the request, and a day to spare.
	whatsAppHistoryMediaAge = 15 * 24 * time.Hour

	whatsAppLateAfter = 2 * time.Minute
)

// whatsAppMediaRetryDelay is shorter in the tests.
var whatsAppMediaRetryDelay = 2 * time.Second

// whatsAppMediaTypes are the message types that carry a file.
var whatsAppMediaTypes = []string{"image", "video", "audio", "voice", "document", "sticker"}

var (
	errNoEnabledWhatsAppInbox = errors.New("no enabled whatsapp inbox for event")

	// whatsAppConversationLocks serializes the open-conversation lookup + create per contact and inbox, across webhook ingest and agent-initiated creates.
	whatsAppConversationLocks = &keyedLock{entries: make(map[string]*keyedLockEntry)}
)

func lockWhatsAppConversation(contactID, inboxID int) func() {
	return whatsAppConversationLocks.lock(strconv.Itoa(contactID) + ":" + strconv.Itoa(inboxID))
}

func handleWhatsAppWebhookVerify(r *fastglue.Request) error {
	app := r.Context.(*App)

	inboxID, err := inboxIDFromPath(r)
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, "invalid inbox id", nil, envelope.InputError)
	}

	mode := string(r.RequestCtx.QueryArgs().Peek("hub.mode"))
	token := string(r.RequestCtx.QueryArgs().Peek("hub.verify_token"))
	challenge := string(r.RequestCtx.QueryArgs().Peek("hub.challenge"))

	if mode != "subscribe" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, "invalid hub.mode", nil, envelope.InputError)
	}

	cfg, err := whatsAppConfigForInbox(app, inboxID)
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusNotFound, "inbox not found", nil, envelope.NotFoundError)
	}

	if cfg.WebhookVerifyToken == "" || token != cfg.WebhookVerifyToken {
		return r.SendErrorEnvelope(fasthttp.StatusForbidden, "verify token mismatch", nil, envelope.PermissionError)
	}

	r.RequestCtx.SetStatusCode(fasthttp.StatusOK)
	r.RequestCtx.SetBodyString(challenge)
	return nil
}

func handleWhatsAppWebhookEvent(r *fastglue.Request) error {
	app := r.Context.(*App)

	inboxID, err := inboxIDFromPath(r)
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, "invalid inbox id", nil, envelope.InputError)
	}

	body := append([]byte(nil), r.RequestCtx.PostBody()...)

	cfg, err := whatsAppConfigForInbox(app, inboxID)
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusNotFound, "inbox not found", nil, envelope.NotFoundError)
	}
	appSecret := cfg.AppSecret
	if appSecret == "" {
		app.lo.Error("whatsapp webhook rejected: app secret not configured", "inbox_id", inboxID)
		return r.SendErrorEnvelope(fasthttp.StatusForbidden, "webhook app secret not configured", nil, envelope.PermissionError)
	}
	signature := string(r.RequestCtx.Request.Header.Peek("X-Hub-Signature-256"))
	if !whatsapp.VerifySignature(body, signature, appSecret) {
		app.lo.Warn("whatsapp webhook signature verification failed", "inbox_id", inboxID)
		if noticeOfAccount(body, cfg.WABAID) {
			app.inboxSecretErrors.Store(inboxID, time.Now())
		}
		return r.SendErrorEnvelope(fasthttp.StatusForbidden, "invalid signature", nil, envelope.PermissionError)
	}
	app.inboxSecretErrors.Delete(inboxID)

	ingester := app.ingester()
	if ingester == nil {
		// A webhook can arrive before the first inbox save has started the pipeline.
		if err := ensureWhatsAppIngester(app); err != nil {
			app.lo.Error("error starting whatsapp ingester on demand", "inbox_id", inboxID, "error", err)
		}
		ingester = app.ingester()
	}
	if ingester == nil {
		app.lo.Error("whatsapp ingester not initialized", "inbox_id", inboxID)
		return r.SendErrorEnvelope(fasthttp.StatusServiceUnavailable, "whatsapp ingester unavailable", nil, envelope.GeneralError)
	}
	if err := ingester.Enqueue(inboxID, body); err != nil {
		app.lo.Error("error enqueuing whatsapp webhook to durable stream, asking meta to retry", "inbox_id", inboxID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusServiceUnavailable, "busy, retry shortly", nil, envelope.GeneralError)
	}

	return r.SendEnvelope(map[string]string{"status": "ok"})
}

// noticeOfAccount tells whether a notice names the WhatsApp Business account, which a stranger's request does not know.
func noticeOfAccount(body []byte, wabaID string) bool {
	var notice struct {
		Entry []struct {
			ID string `json:"id"`
		} `json:"entry"`
	}
	if wabaID == "" || !bytes.Contains(body, []byte(wabaID)) || json.Unmarshal(body, &notice) != nil {
		return false
	}
	for _, e := range notice.Entry {
		if e.ID == wabaID {
			return true
		}
	}
	return false
}

// processWhatsAppPayload applies every message/status/template event in one delivery. Returning an error retries the whole delivery.
func processWhatsAppPayload(ctx context.Context, app *App, inboxID int, payload *whatsapp.WebhookPayload) error {
	var errs []error

	for _, msg := range payload.ExtractMessages() {
		if err := ingestWhatsAppMessage(ctx, app, inboxID, msg); err != nil {
			app.lo.Error("error ingesting whatsapp message", "inbox_id", inboxID, "wa_message_id", msg.ID, "error", err)
			errs = append(errs, err)
		}
	}

	for _, st := range payload.ExtractStatuses() {
		if err := applyWhatsAppStatus(app, st); err != nil {
			if errors.Is(err, conversation.ErrMessageNotFound) && time.Since(st.Timestamp) > whatsAppStatusNotFoundGrace {
				app.lo.Warn("dropping whatsapp status for unknown message", "wa_message_id", st.MessageID, "status", st.Status, "event_at", st.Timestamp)
			} else {
				app.lo.Error("error applying whatsapp status update", "wa_message_id", st.MessageID, "status", st.Status, "error", err)
				errs = append(errs, err)
			}
		}
	}

	errs = append(errs, processWhatsAppBusinessAppEvents(ctx, app, inboxID, payload)...)

	reportWhatsAppNumberHealth(app, inboxID, payload)

	templateUpdates := payload.ExtractTemplateStatusUpdates()
	if app.whatsappTemplate != nil && len(templateUpdates) > 0 {
		wabaInboxes, err := whatsAppInboxIDsByWABA(app)
		if err != nil {
			app.lo.Error("error listing inboxes for template status updates", "error", err)
			errs = append(errs, err)
			wabaInboxes = map[string][]int{}
		}
		for _, ts := range templateUpdates {
			ids := wabaInboxes[ts.WABAID]
			if ts.WABAID == "" {
				ids = []int{inboxID}
			}
			for _, ibID := range ids {
				if err := app.whatsappTemplate.HandleStatusUpdate(ibID, ts.MetaTemplateID, ts.TemplateName, ts.Language, ts.Event, ts.Reason); err != nil {
					app.lo.Error("error applying template status update", "inbox_id", ibID, "name", ts.TemplateName, "event", ts.Event, "error", err)
					errs = append(errs, err)
					continue
				}
				// An edit skipped while the template was under review can now be applied.
				if ts.TemplateName == wtmodels.CSATTemplateName(ibID) {
					go ensureWhatsAppCSATTemplate(app, ibID)
				}
			}
		}
	}

	return errors.Join(errs...)
}

// applyWhatsAppStatus records a delivery status. One of a message sent without an answer from Meta tells its WhatsApp ID.
func applyWhatsAppStatus(app *App, st whatsapp.ParsedStatus) error {
	apply := func() error {
		return app.conversation.ApplyWhatsAppStatus(st.MessageID, st.Status, st.Timestamp, st.UserMsg, st.ErrorCode)
	}
	err := apply()
	if !errors.Is(err, conversation.ErrMessageNotFound) || st.Status == conversation.WhatsAppStatusFailed {
		return err
	}
	claimed, claimErr := app.conversation.ClaimWhatsAppMessage(st.MessageUUID, st.MessageID)
	if claimErr != nil {
		return claimErr
	}
	if claimed {
		return apply()
	}
	return err
}

func ingestWhatsAppMessage(ctx context.Context, app *App, inboxID int, m whatsapp.ParsedMessage) error {
	if m.ID == "" || m.ContactID() == "" {
		return fmt.Errorf("missing message id or sender")
	}

	// Sync/welcome events would otherwise land as placeholder rows and reset the 24h window. A reaction is kept on the message it reacts to, and does not open the window either.
	switch m.Type {
	case "ephemeral", "request_welcome":
		return nil
	case "reaction":
		return applyWhatsAppContactReaction(app, m)
	case "system":
		return applyWhatsAppSystemEvent(app, m)
	case "revoke":
		return applyWhatsAppRevoke(app, m)
	case "edit":
		// An edit of a message that never arrived is kept as a message of its own, so its text is not lost.
		if found, err := applyWhatsAppEdit(app, m); err != nil || found || m.Text == "" {
			return err
		}
	}

	if ing := app.ingester(); ing != nil {
		unlock := ing.lockSender(m.ContactID())
		defer unlock()
	}

	// Meta posts all events of an app to one callback URL, so the URL's inbox ID is not authoritative.
	inbRec, cfg, err := resolveWhatsAppInbox(app, inboxID, m.PhoneNumberID)
	if errors.Is(err, errNoEnabledWhatsAppInbox) {
		// Retrying cannot fix a disabled/unmatched inbox, so drop instead of poisoning the delivery.
		app.lo.Warn("dropping whatsapp message: no enabled inbox for event", "url_inbox_id", inboxID, "phone_number_id", m.PhoneNumberID, "wa_message_id", m.ID)
		return nil
	}
	if err != nil {
		return fmt.Errorf("resolving inbox: %w", err)
	}
	inboxID = inbRec.ID

	app.lo.Debug("ingesting whatsapp message", "wa_message_id", m.ID, "type", m.Type, "media_id", m.MediaID, "mime", m.MediaMimeType, "context_id", m.ContextID)

	contactID, err := upsertWhatsAppContact(app, m)
	if err != nil {
		return fmt.Errorf("resolving contact: %w", err)
	}
	contact, err := app.user.GetContactOrVisitor(contactID, "" /** email **/)
	if err != nil {
		return fmt.Errorf("checking contact: %w", err)
	}
	if !contact.Enabled {
		return nil
	}

	// Skip the media download up front when the message is already ingested (retries, Meta redeliveries).
	if exists, err := app.conversation.AdvanceWhatsAppWindowForMessage(m.ID, m.Timestamp); err != nil {
		return fmt.Errorf("repairing duplicate: %w", err)
	} else if exists {
		return fetchAwaitedWhatsAppMedia(ctx, app, cfg, m)
	}

	attachments, missing, mediaErr := fetchWhatsAppAttachments(ctx, app, cfg, m)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	content := whatsAppContent(app, m, missing)
	// A voice message is stored as awaiting its transcript, which the transcriber adds in the background.
	transcript := inboundTranscriptMeta(app, attachments)

	defer lockWhatsAppConversation(contactID, inboxID)()

	isNewConversation := false
	// One conversation per contact: every message joins it, and only a first contact creates one.
	conversationID, conversationUUID, err := app.conversation.GetLatestOpenConversationForContact(contactID, inboxID)
	if errors.Is(err, sql.ErrNoRows) {
		conversationID, conversationUUID, err = app.conversation.CreateConversation(
			contactID,
			inboxID,
			content,    /** last_message **/
			time.Now(), /** last_message_at **/
			"",         /** subject **/
			false,      /** append_ref_num_to_subject **/
			nil,        /** meta **/
			nil,        /** custom_attributes **/
			0,          /** max_conversations **/
			0,          /** rate_limit_window **/
		)
		if err != nil {
			return fmt.Errorf("creating conversation: %w", err)
		}
		isNewConversation = true
	} else if err != nil {
		return fmt.Errorf("looking up conversation: %w", err)
	}

	msg := cmodels.Message{
		Channel:          whatsappChannel.ChannelWhatsApp,
		ConversationID:   conversationID,
		ConversationUUID: conversationUUID,
		SenderID:         contactID,
		SenderType:       cmodels.SenderTypeContact,
		Type:             cmodels.MessageIncoming,
		Status:           cmodels.MessageStatusReceived,
		InboxID:          inboxID,
		Content:          content,
		ContentType:      cmodels.ContentTypeText,
		SourceID:         null.StringFrom(m.ID),
		Attachments:      attachments,
		Meta:             withMetaPatch(withMetaPatch(buildInboundMeta(app, m), transcript), missingMediaPatch(missing)),
	}

	stored, err := app.conversation.ProcessIncomingWhatsAppMessage(msg, isNewConversation, m.Timestamp)
	// A stored message is transcribed even when a later step failed and the ingest will be retried.
	queueInboundTranscript(app, transcript, stored.UUID)
	if err != nil {
		return fmt.Errorf("processing whatsapp message: %w", err)
	}
	if mediaErr != nil {
		// The agents have the message, and the delivery stays in the queue for its file.
		return fmt.Errorf("downloading whatsapp media: %w", mediaErr)
	}
	return nil
}

// applyWhatsAppSystemEvent repoints a contact's wa_id and user ID when the customer moves to a new number, so their replies keep threading to the same contact.
func applyWhatsAppSystemEvent(app *App, m whatsapp.ParsedMessage) error {
	if m.SystemType != "user_changed_number" && m.SystemType != "user_changed_user_id" {
		return nil
	}
	if m.SystemPreviousUserID != "" && m.SystemNewUserID != "" {
		contactID, err := app.user.UpdateChannelIdentity(whatsappChannel.ChannelWhatsApp, m.SystemPreviousUserID, m.SystemNewUserID)
		if err != nil {
			return fmt.Errorf("repointing whatsapp user id: %w", err)
		}
		if contactID > 0 && m.SystemNewWAID == "" {
			// The new number is hidden, and the old one no longer reaches them.
			if err := app.user.DeleteWhatsAppNumbers(contactID); err != nil {
				return fmt.Errorf("dropping the old whatsapp number: %w", err)
			}
			app.lo.Info("whatsapp contact changed to a hidden number", "contact_id", contactID)
		}
	}
	if m.From == "" || m.SystemNewWAID == "" || m.SystemNewWAID == m.From {
		return nil
	}
	contactID, err := app.user.UpdateChannelIdentity(whatsappChannel.ChannelWhatsApp, m.From, m.SystemNewWAID)
	if err != nil {
		return fmt.Errorf("repointing whatsapp identity: %w", err)
	}
	if contactID == 0 {
		app.lo.Warn("whatsapp number change not applied, new number already belongs to a contact", "old_wa_id", m.From, "new_wa_id", m.SystemNewWAID)
		return nil
	}
	app.lo.Info("whatsapp contact changed number", "contact_id", contactID, "old_wa_id", m.From, "new_wa_id", m.SystemNewWAID)
	return nil
}

// buildInboundMeta returns nil when there's nothing to record.
func buildInboundMeta(app *App, m whatsapp.ParsedMessage) json.RawMessage {
	patch := map[string]any{}

	addWhatsAppContextMeta(app, m, patch)

	if len(patch) == 0 {
		return nil
	}
	raw, err := json.Marshal(patch)
	if err != nil {
		app.lo.Error("error marshalling whatsapp inbound meta", "wa_message_id", m.ID, "error", err)
		return nil
	}
	return raw
}

// addWhatsAppContextMeta keeps what WhatsApp shows around a message: the message it quotes, the forwarded or edited label, or that its content cannot be shown.
func addWhatsAppContextMeta(app *App, m whatsapp.ParsedMessage, patch map[string]any) {
	if unsupportedWhatsAppMessage(m) {
		patch["wa_unsupported"] = true
	}
	if m.Type == "edit" {
		patch["edited_at"] = m.Timestamp.UTC().Format(time.RFC3339)
	}
	if m.ContextID != "" && app.conversation != nil {
		patch["reply_to"] = app.conversation.ReplyRefForSourceID(m.ContextID)
	}
	if m.Forwarded {
		patch["forwarded"] = true
	}
	if m.FrequentlyForwarded {
		patch["frequently_forwarded"] = true
	}
	// Messages are stored, and ordered, by their arrival. One that took long to get here also keeps when it was sent.
	if m.Source != whatsapp.MessageSourceHistory && !m.Timestamp.IsZero() && time.Since(m.Timestamp) > whatsAppLateAfter {
		patch["sent_at"] = m.Timestamp.UTC().Format(time.RFC3339)
	}
}

// applyWhatsAppContactReaction keeps the contact's reaction on the message it names. An empty emoji takes it back.
func applyWhatsAppContactReaction(app *App, m whatsapp.ParsedMessage) error {
	if m.ReactionToID == "" {
		return nil
	}
	if ing := app.ingester(); ing != nil {
		defer ing.lockSender(m.ContactID())()
	}
	return app.conversation.ApplyWhatsAppReaction(m.ReactionToID, cmodels.ParticipantContact, m.ReactionEmoji, m.Timestamp)
}

// whatsAppMessageType is the type of the messages the event's sender can delete or edit: their own.
func whatsAppMessageType(m whatsapp.ParsedMessage) string {
	if m.Outgoing {
		return cmodels.MessageOutgoing
	}
	return cmodels.MessageIncoming
}

// applyWhatsAppRevoke shows the message its sender deleted for everyone as deleted.
func applyWhatsAppRevoke(app *App, m whatsapp.ParsedMessage) error {
	if ing := app.ingester(); ing != nil {
		defer ing.lockSender(m.ContactID())()
	}
	return app.conversation.RevokeWhatsAppMessage(m.RevokeOfID, whatsAppMessageType(m), m.Timestamp)
}

// applyWhatsAppEdit puts the edited text on the message it names, and reports whether Libredesk has that message.
func applyWhatsAppEdit(app *App, m whatsapp.ParsedMessage) (bool, error) {
	if m.Text == "" {
		app.lo.Warn("skipping whatsapp edit without text", "wa_message_id", m.ID, "edit_of", m.EditOfID)
		return false, nil
	}
	if ing := app.ingester(); ing != nil {
		defer ing.lockSender(m.ContactID())()
	}
	return app.conversation.EditWhatsAppMessage(m.EditOfID, whatsAppMessageType(m), m.Text, m.Timestamp)
}

// fetchAwaitedWhatsAppMedia downloads again the file that a stored message still waits for.
func fetchAwaitedWhatsAppMedia(ctx context.Context, app *App, cfg whatsappChannel.Config, m whatsapp.ParsedMessage) error {
	if !slices.Contains(whatsAppMediaTypes, m.Type) {
		return nil
	}
	messageUUID, awaited, err := app.conversation.WhatsAppAwaitedMedia(m.ID)
	if err != nil || messageUUID == "" {
		return err
	}
	// The history sync says that there was a file, and only the file's own notice brings the caption.
	if awaited.Notice && m.Caption != "" {
		if err := app.conversation.SetWhatsAppCaption(messageUUID, m.Caption); err != nil {
			return err
		}
	}
	attachments, missing, mediaErr := fetchWhatsAppAttachments(ctx, app, cfg, m)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if mediaErr != nil {
		// No download failed before this one: the retries count from now.
		if awaited.Since.IsZero() {
			if err := app.conversation.SetWhatsAppMissingMedia(messageUUID, *missing); err != nil {
				return err
			}
			return fmt.Errorf("downloading whatsapp media: %w", mediaErr)
		}
		if time.Since(awaited.Since) < whatsAppMediaGiveUp {
			return fmt.Errorf("downloading whatsapp media: %w", mediaErr)
		}
		app.lo.Error("giving up on the file of a whatsapp message", "message_uuid", messageUUID, "media_id", m.MediaID, "since", awaited.Since, "error", mediaErr)
		missing.Reason, missing.Since = cmodels.MissingMediaUnavailable, time.Time{}
	}
	if missing != nil {
		return app.conversation.SetWhatsAppMissingMedia(messageUUID, *missing)
	}
	transcript := map[string]any(nil)
	if !m.Outgoing {
		transcript = inboundTranscriptMeta(app, attachments)
	}
	if err := app.conversation.AttachWhatsAppMedia(messageUUID, attachments, transcript); err != nil {
		return err
	}
	queueInboundTranscript(app, transcript, messageUUID)
	return nil
}

// missingMediaPatch is the meta that says a message's file is missing, and why.
func missingMediaPatch(missing *cmodels.MissingMedia) map[string]any {
	if missing == nil {
		return nil
	}
	return map[string]any{cmodels.MetaMissingMedia: missing}
}

// fetchWhatsAppAttachments downloads a message's file. When it cannot, it returns what to tell the agents about the
// missing file, and an error only when the queue should try again.
func fetchWhatsAppAttachments(ctx context.Context, app *App, cfg whatsappChannel.Config, m whatsapp.ParsedMessage) (attachment.Attachments, *cmodels.MissingMedia, error) {
	if m.Type == whatsapp.MessageTypeMediaPlaceholder {
		reason := cmodels.MissingMediaPending
		if time.Since(m.Timestamp) > whatsAppHistoryMediaAge {
			reason = cmodels.MissingMediaUnavailable
		}
		return nil, &cmodels.MissingMedia{Type: cmodels.MissingMediaUnknownType, Reason: reason, Notice: true}, nil
	}
	if !slices.Contains(whatsAppMediaTypes, m.Type) {
		return nil, nil, nil
	}
	missing := &cmodels.MissingMedia{
		Type:     m.Type,
		Filename: m.Filename,
		Reason:   cmodels.MissingMediaUnavailable,
		Notice:   m.Text == "" && m.Caption == "",
	}
	if m.Type == "voice" {
		missing.Type = "audio"
	}
	if m.MediaID == "" || app.whatsappClient == nil {
		app.lo.Warn("whatsapp message came without its media", "wa_message_id", m.ID, "type", m.Type)
		return nil, missing, nil
	}
	acc := cfg.Account()

	var (
		info whatsapp.MediaInfo
		body []byte
		err  error
	)
	maxBytes := int64(app.consts.Load().(*constants).MaxFileUploadSizeMB) * 1024 * 1024
	for attempt := 1; ; attempt++ {
		dlCtx, cancel := context.WithTimeout(ctx, whatsAppMediaAttemptTimeout)
		info, err = app.whatsappClient.GetMediaURL(dlCtx, acc, m.MediaID)
		if err == nil {
			// Meta will not send a smaller file on a retry, so store a notice rather than retrying.
			if whatsapp.MediaExceedsCap(info, maxBytes) {
				cancel()
				app.lo.Warn("whatsapp media exceeds the configured upload limit, inserting notice",
					"media_id", m.MediaID, "file_size", info.FileSize, "max_bytes", maxBytes)
				missing.Reason, missing.Size = cmodels.MissingMediaTooLarge, info.FileSize
				return nil, missing, nil
			}
			body, err = app.whatsappClient.DownloadMedia(dlCtx, acc, info.URL, maxBytes)
		}
		cancel()
		if err == nil {
			break
		}
		if errors.Is(err, whatsapp.ErrMediaTooLarge) {
			app.lo.Warn("whatsapp media exceeds the configured upload limit, inserting notice", "media_id", m.MediaID, "max_bytes", maxBytes)
			missing.Reason, missing.Size = cmodels.MissingMediaTooLarge, info.FileSize
			return nil, missing, nil
		}
		if ctx.Err() != nil {
			return nil, nil, ctx.Err()
		}
		if attempt >= whatsAppMediaMaxAttempts {
			if isPermanentMediaError(err) {
				app.lo.Warn("whatsapp media permanently unavailable, inserting notice", "media_id", m.MediaID, "attempts", attempt, "error", err)
				return nil, missing, nil
			}
			app.lo.Warn("error downloading whatsapp media, will retry job", "media_id", m.MediaID, "attempts", attempt, "error", err)
			missing.Reason, missing.Since = cmodels.MissingMediaPending, time.Now().UTC().Truncate(time.Second)
			return nil, missing, err
		}
		app.lo.Warn("error downloading whatsapp media, retrying", "media_id", m.MediaID, "attempt", attempt, "error", err)
		select {
		case <-ctx.Done():
			return nil, nil, ctx.Err()
		case <-time.After(whatsAppMediaRetryDelay):
		}
	}

	if len(body) == 0 {
		app.lo.Warn("whatsapp media downloaded empty, inserting notice", "media_id", m.MediaID, "type", m.Type)
		return nil, missing, nil
	}

	contentType := info.MimeType
	if contentType == "" {
		contentType = m.MediaMimeType
	}
	filename := m.Filename
	if filename == "" {
		filename = defaultMediaFilename(m.Type, contentType)
	}

	return attachment.Attachments{
		attachment.Attachment{
			Name:        filename,
			ContentType: contentType,
			Content:     body,
			Size:        len(body),
			Disposition: attachment.DispositionAttachment,
		},
	}, nil, nil
}

func isPermanentMediaError(err error) bool {
	var me *whatsapp.MetaAPIError
	if errors.As(err, &me) {
		// 408 and 429 are 4xx but retryable. 401/403 recover once the operator replaces the token. 5xx are transient.
		if me.StatusCode == http.StatusRequestTimeout || me.StatusCode == http.StatusTooManyRequests ||
			me.StatusCode == http.StatusUnauthorized || me.StatusCode == http.StatusForbidden {
			return false
		}
		return me.StatusCode >= 400 && me.StatusCode < 500
	}
	var netErr net.Error
	if errors.As(err, &netErr) || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, io.ErrUnexpectedEOF) {
		return false
	}
	return true
}

func defaultMediaFilename(messageType, mime string) string {
	if i := strings.Index(mime, ";"); i >= 0 {
		mime = strings.TrimSpace(mime[:i])
	}
	ext := "bin"
	if i := strings.LastIndex(mime, "/"); i >= 0 && i+1 < len(mime) {
		ext = mime[i+1:]
	}
	switch messageType {
	case "image":
		return "image." + ext
	case "video":
		return "video." + ext
	case "audio", "voice":
		return "audio." + ext
	case "document":
		return "document." + ext
	case "sticker":
		return "sticker." + ext
	}
	return "attachment." + ext
}

func upsertWhatsAppContact(app *App, m whatsapp.ParsedMessage) (int, error) {
	first, last := splitName(m.ContactName)
	contact := umodels.User{
		Type:      umodels.UserTypeContact,
		FirstName: first,
		LastName:  last,
	}
	// The office may have written first to a Brazilian mobile with (or without) the ninth digit the
	// account is registered under: the reply belongs to that contact, not to a new one.
	if variant := stringutil.BrazilMobileVariant(m.From); variant != "" {
		if _, err := app.user.UpdateChannelIdentity(whatsappChannel.ChannelWhatsApp, variant, m.From); err != nil {
			return 0, err
		}
	}
	bothIDs := m.From != "" && m.ContactUserID != ""
	if bothIDs {
		// Someone known only by the user ID, who now shows the number, is the same contact.
		if _, err := app.user.UpdateChannelIdentity(whatsappChannel.ChannelWhatsApp, m.ContactUserID, m.From); err != nil {
			return 0, err
		}
	}
	id, err := app.user.UpsertContactByChannelIdentity(whatsappChannel.ChannelWhatsApp, m.ContactID(), &contact)
	if err != nil {
		return 0, err
	}
	if bothIDs {
		// Once WhatsApp hides the number, the contact's messages come with the user ID alone.
		if err := app.user.MoveChannelIdentity(id, whatsappChannel.ChannelWhatsApp, m.ContactUserID); err != nil {
			return 0, err
		}
	}
	if err := app.user.SetContactPhoneIfMissing(id, m.From, ""); err != nil {
		app.lo.Error("error setting whatsapp contact phone", "user_id", id, "error", err)
	}
	// A contact created without a name, by a message or by an agent writing first, picks the real name up later.
	if m.ContactName != "" {
		if err := app.user.UpdateContactNameIfDefault(id, first, last, whatsAppDefaultContactName, stringutil.FormatWhatsAppNumber(m.From)); err != nil {
			app.lo.Error("error updating whatsapp contact name", "user_id", id, "error", err)
		}
	}
	return id, nil
}

func splitName(name string) (string, string) {
	if name == "" {
		return whatsAppDefaultContactName, ""
	}
	first, last, _ := strings.Cut(name, " ")
	return first, last
}

// whatsAppContent is the text kept for a message: its own, none when it is only a file, or a notice when there is nothing to show.
func whatsAppContent(app *App, m whatsapp.ParsedMessage, missing *cmodels.MissingMedia) string {
	switch {
	case m.Text != "" || m.Caption != "":
		return firstNonEmpty(m.Text, m.Caption)
	case missing != nil:
		return app.i18n.T("conversation.whatsapp.missingMediaPreview")
	case unsupportedWhatsAppMessage(m):
		// The type is logged because nothing else tells what the contact sent.
		app.lo.Warn("whatsapp message without content to show", "wa_message_id", m.ID, "type", m.Type)
		return app.i18n.T("conversation.whatsapp.unsupportedPreview")
	}
	return ""
}

// unsupportedWhatsAppMessage reports whether a message has nothing to show: types Meta does not deliver to the Cloud API
// (e.g. polls) and types Libredesk does not read.
func unsupportedWhatsAppMessage(m whatsapp.ParsedMessage) bool {
	return m.Text == "" && m.Caption == "" && m.Type != whatsapp.MessageTypeMediaPlaceholder && !slices.Contains(whatsAppMediaTypes, m.Type)
}

func inboxIDFromPath(r *fastglue.Request) (int, error) {
	raw, ok := r.RequestCtx.UserValue("inbox_id").(string)
	if !ok || raw == "" {
		return 0, fmt.Errorf("missing inbox_id")
	}
	return strconv.Atoi(raw)
}

// whatsAppInboxIDsByWABA maps each non-empty WABA id to its enabled WhatsApp inbox IDs.
func whatsAppInboxIDsByWABA(app *App) (map[string][]int, error) {
	out := map[string][]int{}
	if err := forEachEnabledWhatsAppInbox(app, func(rec imodels.Inbox, cfg whatsappChannel.Config) bool {
		if cfg.WABAID != "" {
			out[cfg.WABAID] = append(out[cfg.WABAID], rec.ID)
		}
		return true
	}); err != nil {
		return nil, err
	}
	return out, nil
}

func resolveWhatsAppInbox(app *App, urlInboxID int, phoneNumberID string) (imodels.Inbox, whatsappChannel.Config, error) {
	rec, urlErr := app.inbox.GetDBRecord(urlInboxID)
	var cfg whatsappChannel.Config
	if urlErr == nil {
		cfg, urlErr = whatsAppConfigFromRecord(rec)
	}
	if urlErr == nil && rec.Enabled && (phoneNumberID == "" || cfg.PhoneNumberID == phoneNumberID) {
		return rec, cfg, nil
	}

	// A bad URL inbox must not block routing by the payload's phone_number_id.
	if phoneNumberID != "" {
		var (
			found    bool
			foundRec imodels.Inbox
			foundCfg whatsappChannel.Config
		)
		if err := forEachEnabledWhatsAppInbox(app, func(r imodels.Inbox, c whatsappChannel.Config) bool {
			if c.PhoneNumberID != phoneNumberID {
				return true
			}
			foundRec, foundCfg, found = r, c, true
			return false
		}); err != nil {
			return imodels.Inbox{}, whatsappChannel.Config{}, err
		}
		if found {
			if foundRec.ID != urlInboxID {
				app.lo.Info("routing whatsapp message by phone_number_id", "url_inbox_id", urlInboxID, "resolved_inbox_id", foundRec.ID)
			}
			return foundRec, foundCfg, nil
		}
	}

	if urlErr != nil {
		return imodels.Inbox{}, whatsappChannel.Config{}, urlErr
	}
	return imodels.Inbox{}, whatsappChannel.Config{}, errNoEnabledWhatsAppInbox
}

// forEachEnabledWhatsAppInbox invokes fn with each enabled WhatsApp inbox's record and decoded config. Returning false stops iteration.
func forEachEnabledWhatsAppInbox(app *App, fn func(rec imodels.Inbox, cfg whatsappChannel.Config) bool) error {
	inboxes, err := app.inbox.GetAll()
	if err != nil {
		// GetAll fails wholesale when any single row cannot be decoded, so an empty result here is not "no inboxes".
		return fmt.Errorf("listing inboxes: %w", err)
	}
	for _, rec := range inboxes {
		if rec.Channel != whatsappChannel.ChannelWhatsApp || !rec.Enabled {
			continue
		}
		var cfg whatsappChannel.Config
		if err := json.Unmarshal(rec.Config, &cfg); err != nil {
			app.lo.Warn("skipping whatsapp inbox with unparseable config", "inbox_id", rec.ID, "error", err)
			continue
		}
		if !fn(rec, cfg) {
			return nil
		}
	}
	return nil
}

// whatsAppConfigForInbox prefers the running inbox's in-memory config. The DB fallback covers disabled or unregistered inboxes.
func whatsAppConfigForInbox(app *App, inboxID int) (whatsappChannel.Config, error) {
	if inb, err := app.inbox.Get(inboxID); err == nil {
		if wa, ok := inb.(interface{ Config() whatsappChannel.Config }); ok {
			return wa.Config(), nil
		}
	}
	rec, err := app.inbox.GetDBRecord(inboxID)
	if err != nil {
		return whatsappChannel.Config{}, err
	}
	return whatsAppConfigFromRecord(rec)
}

func whatsAppConfigFromRecord(rec imodels.Inbox) (whatsappChannel.Config, error) {
	if rec.Channel != whatsappChannel.ChannelWhatsApp {
		return whatsappChannel.Config{}, fmt.Errorf("inbox %d is not a whatsapp inbox", rec.ID)
	}
	var cfg whatsappChannel.Config
	if err := json.Unmarshal(rec.Config, &cfg); err != nil {
		return whatsappChannel.Config{}, fmt.Errorf("decoding whatsapp inbox config: %w", err)
	}
	return cfg, nil
}

// markWhatsAppMessageRead sends a read receipt to Meta for an inbound message. Best-effort, logs and swallows failures.
func markWhatsAppMessageRead(app *App, inboxID int, sourceID string) {
	if app.whatsappClient == nil || sourceID == "" {
		return
	}
	cfg, err := whatsAppConfigForInbox(app, inboxID)
	if err != nil {
		app.lo.Error("error fetching inbox config for whatsapp read receipt", "inbox_id", inboxID, "error", err)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), whatsappChannel.MetaCallTimeout)
	defer cancel()
	if err := app.whatsappClient.MarkRead(ctx, cfg.Account(), sourceID); err != nil {
		app.lo.Warn("error marking whatsapp message read", "inbox_id", inboxID, "source_id", sourceID, "error", err)
	}
}

// sendWhatsAppTyping shows the typing indicator to the customer, tied to their inbound message.
// Meta shows it for up to 25 seconds or until the next message is sent. Best-effort.
func sendWhatsAppTyping(app *App, inboxID int, sourceID string) {
	if app.whatsappClient == nil || sourceID == "" {
		return
	}
	cfg, err := whatsAppConfigForInbox(app, inboxID)
	if err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), whatsappChannel.MetaCallTimeout)
	defer cancel()
	if err := app.whatsappClient.SendTyping(ctx, cfg.Account(), sourceID); err != nil {
		app.lo.Debug("error sending whatsapp typing indicator", "inbox_id", inboxID, "error", err)
	}
}
