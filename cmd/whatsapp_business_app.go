package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"runtime/debug"
	"strings"
	"time"

	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	smodels "github.com/abhinavxd/libredesk/internal/setting/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/valyala/fasthttp"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/fastglue"
)

// Connecting WhatsApp numbers through Meta's Embedded Signup, including numbers
// that stay on the WhatsApp Business app (coexistence): the business scans the QR
// code Meta shows in the signup window from the app's Business platform screen.

const embeddedSignupPrefix = "whatsapp.embedded_signup."

// Meta reports this code when the business turned history sharing off in the app.
const historySharingOffCode = 2593109

func getEmbeddedSignupSettings(app *App) (smodels.WhatsAppEmbeddedSignup, error) {
	var out smodels.WhatsAppEmbeddedSignup
	raw, err := app.setting.GetByPrefix(embeddedSignupPrefix)
	if err != nil {
		return out, err
	}
	if len(raw) == 0 || string(raw) == "null" {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		app.lo.Error("error decoding whatsapp embedded signup settings", "error", err)
		return out, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return out, nil
}

// handleGetEmbeddedSignupSettings returns the Meta app settings with the secret masked.
func handleGetEmbeddedSignupSettings(r *fastglue.Request) error {
	app := r.Context.(*App)
	s, err := getEmbeddedSignupSettings(app)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if s.AppSecret != "" {
		s.AppSecret = strings.Repeat(stringutil.PasswordDummy, 10)
	}
	return r.SendEnvelope(s)
}

// handleUpdateEmbeddedSignupSettings saves the Meta app settings. An empty or masked secret keeps the stored one.
func handleUpdateEmbeddedSignupSettings(r *fastglue.Request) error {
	app := r.Context.(*App)
	var req smodels.WhatsAppEmbeddedSignup
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	req.AppID = strings.TrimSpace(req.AppID)
	req.ConfigID = strings.TrimSpace(req.ConfigID)
	req.LoginConfigID = strings.TrimSpace(req.LoginConfigID)
	req.AppSecret = strings.TrimSpace(req.AppSecret)
	if req.AppSecret == "" || strings.Contains(req.AppSecret, stringutil.PasswordDummy) {
		cur, err := getEmbeddedSignupSettings(app)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		req.AppSecret = cur.AppSecret
	}
	if err := app.setting.Upsert(req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// handleGetEmbeddedSignupConfig returns what the browser needs to open Meta's signup window.
func handleGetEmbeddedSignupConfig(r *fastglue.Request) error {
	app := r.Context.(*App)
	s, err := getEmbeddedSignupSettings(app)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(map[string]any{
		"app_id":          s.AppID,
		"config_id":       s.ConfigID,
		"login_config_id": s.LoginConfigID,
		"api_version":     whatsapp.DefaultAPIVersion,
		"configured":      s.AppID != "" && s.ConfigID != "" && s.AppSecret != "",
	})
}

type embeddedSignupRequest struct {
	Code          string `json:"code"`
	WABAID        string `json:"waba_id"`
	PhoneNumberID string `json:"phone_number_id"`
	Name          string `json:"name"`
	// Set when Meta reported FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING.
	BusinessApp  bool `json:"business_app"`
	SyncContacts bool `json:"sync_contacts"`
	SyncHistory  bool `json:"sync_history"`
}

// handleEmbeddedSignup turns a finished Embedded Signup session into a WhatsApp inbox.
func handleEmbeddedSignup(r *fastglue.Request) error {
	app := r.Context.(*App)
	var req embeddedSignupRequest
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	req.Code = strings.TrimSpace(req.Code)
	req.WABAID = strings.TrimSpace(req.WABAID)
	req.PhoneNumberID = strings.TrimSpace(req.PhoneNumberID)
	req.Name = strings.TrimSpace(req.Name)
	if req.Code == "" || req.WABAID == "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.incomplete"), nil, envelope.InputError)
	}
	if app.whatsappClient == nil {
		return r.SendErrorEnvelope(fasthttp.StatusServiceUnavailable, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError)
	}

	s, err := getEmbeddedSignupSettings(app)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if s.AppID == "" || s.AppSecret == "" || s.ConfigID == "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.notConfigured"), nil, envelope.InputError)
	}

	ctx, cancel := context.WithTimeout(context.Background(), whatsappChannel.MetaCallTimeout)
	defer cancel()

	token, err := app.whatsappClient.ExchangeCode(ctx, whatsapp.DefaultAPIVersion, s.AppID, s.AppSecret, req.Code)
	if err != nil {
		app.lo.Error("error exchanging whatsapp embedded signup code", "waba_id", req.WABAID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil, envelope.InputError)
	}
	acc := whatsapp.Account{WABAID: req.WABAID, AccessToken: token, AppSecret: s.AppSecret}

	phone, err := resolveSignupPhoneNumber(ctx, app, acc, req.PhoneNumberID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return saveSignupNumber(r, app, signupNumber{
		phone:        phone,
		wabaID:       req.WABAID,
		token:        token,
		appSecret:    s.AppSecret,
		name:         req.Name,
		businessApp:  req.BusinessApp || phone.IsOnBizApp,
		syncContacts: req.SyncContacts,
		syncHistory:  req.SyncHistory,
	})
}

// signupNumber is a number Meta gave access to, ready to become an inbox.
type signupNumber struct {
	phone         whatsapp.PhoneNumber
	wabaID        string
	token         string
	appSecret     string
	name          string
	businessApp   bool
	numberWebhook bool
	syncContacts  bool
	syncHistory   bool
}

// saveSignupNumber creates the inbox of a number, or reconnects the one it already has.
func saveSignupNumber(r *fastglue.Request, app *App, n signupNumber) error {
	// A number that already has an inbox is reconnected in place, so its
	// conversations stay in the same inbox.
	if existing, ok := whatsAppInboxForPhone(app, n.phone.ID); ok {
		return reconnectWhatsAppInbox(r, app, existing, n)
	}

	phone := n.phone
	name := n.name
	if name == "" {
		name = strings.TrimSpace(firstNonEmpty(phone.VerifiedName, phone.DisplayPhoneNumber, "WhatsApp"))
	}
	verifyToken, err := randomHex(24)
	if err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	cfg, err := json.Marshal(whatsappChannel.Config{
		PhoneNumberID:      phone.ID,
		WABAID:             n.wabaID,
		AccessToken:        n.token,
		AppSecret:          n.appSecret,
		WebhookVerifyToken: verifyToken,
		APIVersion:         whatsapp.DefaultAPIVersion,
		BusinessApp:        n.businessApp,
		NumberWebhook:      n.numberWebhook,
	})
	if err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	inb := imodels.Inbox{
		Name:              name,
		Channel:           whatsappChannel.ChannelWhatsApp,
		Enabled:           true,
		ReopenWindowHours: 48,
		From:              phone.DisplayPhoneNumber,
		Config:            cfg,
	}
	if err := validateInbox(app, inb, false); err != nil {
		return sendErrorEnvelope(r, err)
	}
	created, err := app.inbox.Create(inb)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := reloadInbox(app, created.ID); err != nil {
		app.lo.Error("error reloading inbox", "id", created.ID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusInternalServerError, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError)
	}
	app.lo.Info("whatsapp number connected through embedded signup", "inbox_id", created.ID, "phone_number_id", phone.ID,
		"waba_id", n.wabaID, "business_app", n.businessApp)

	go finishEmbeddedSignup(app, created.ID, n.businessApp && n.syncContacts, n.businessApp && n.syncHistory)

	if err := created.ClearPasswords(); err != nil {
		app.lo.Error("error clearing inbox passwords from response", "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	setComputedInboxFields(app, &created)
	return r.SendEnvelope(created)
}

// whatsAppInboxForPhone finds the WhatsApp inbox, not deleted, of a phone number ID.
func whatsAppInboxForPhone(app *App, phoneNumberID string) (imodels.Inbox, bool) {
	inboxes, err := app.inbox.GetAll()
	if err != nil {
		return imodels.Inbox{}, false
	}
	for _, inb := range inboxes {
		if inb.Channel != whatsappChannel.ChannelWhatsApp {
			continue
		}
		if cfg, err := whatsAppConfigFromRecord(inb); err == nil && cfg.PhoneNumberID == phoneNumberID {
			return inb, true
		}
	}
	return imodels.Inbox{}, false
}

// reconnectWhatsAppInbox gives an existing inbox the token and account of a new
// Embedded Signup session, keeping its webhook verify token and CSAT settings.
func reconnectWhatsAppInbox(r *fastglue.Request, app *App, inb imodels.Inbox, n signupNumber) error {
	cfg, err := whatsAppConfigFromRecord(inb)
	if err != nil {
		app.lo.Error("error decoding whatsapp inbox config for reconnect", "inbox_id", inb.ID, "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	cfg.WABAID = n.wabaID
	cfg.AccessToken = n.token
	cfg.AppSecret = n.appSecret
	cfg.APIVersion = whatsapp.DefaultAPIVersion
	cfg.BusinessApp = n.businessApp
	cfg.NumberWebhook = n.numberWebhook
	if cfg.WebhookVerifyToken == "" {
		if cfg.WebhookVerifyToken, err = randomHex(24); err != nil {
			return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
		}
	}
	raw, err := json.Marshal(cfg)
	if err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	// Merge onto the stored config so fields this struct does not know survive.
	merged := map[string]json.RawMessage{}
	if err := json.Unmarshal(inb.Config, &merged); err != nil {
		merged = map[string]json.RawMessage{}
	}
	// Left out of the new config when false, so the old values must not survive.
	delete(merged, "business_app")
	delete(merged, "number_webhook")
	var fresh map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fresh); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	for k, v := range fresh {
		merged[k] = v
	}
	if raw, err = json.Marshal(merged); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	if err := app.inbox.UpdateConfig(inb.ID, raw); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	if err := reloadInbox(app, inb.ID); err != nil {
		app.lo.Error("error reloading inbox", "id", inb.ID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusInternalServerError, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError)
	}
	app.lo.Info("whatsapp number reconnected through embedded signup", "inbox_id", inb.ID, "phone_number_id", cfg.PhoneNumberID,
		"waba_id", n.wabaID, "business_app", n.businessApp)

	go finishEmbeddedSignup(app, inb.ID, n.businessApp && n.syncContacts, n.businessApp && n.syncHistory)

	updated, err := app.inbox.GetDBRecord(inb.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := updated.ClearPasswords(); err != nil {
		app.lo.Error("error clearing inbox passwords from response", "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	setComputedInboxFields(app, &updated)
	return r.SendEnvelope(updated)
}

// resolveSignupPhoneNumber picks the number the business connected. Meta's
// session event does not always carry phone_number_id for coexistence.
func resolveSignupPhoneNumber(ctx context.Context, app *App, acc whatsapp.Account, phoneNumberID string) (whatsapp.PhoneNumber, error) {
	numbers, err := app.whatsappClient.ListPhoneNumbers(ctx, acc)
	if err != nil {
		app.lo.Error("error listing whatsapp phone numbers after embedded signup", "waba_id", acc.WABAID, "error", err)
		return whatsapp.PhoneNumber{}, envelope.NewError(envelope.InputError, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil)
	}
	if phoneNumberID != "" {
		for _, n := range numbers {
			if n.ID == phoneNumberID {
				return n, nil
			}
		}
		return whatsapp.PhoneNumber{}, envelope.NewError(envelope.InputError, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.phoneNotFound"), nil)
	}
	var onApp []whatsapp.PhoneNumber
	for _, n := range numbers {
		if n.IsOnBizApp {
			onApp = append(onApp, n)
		}
	}
	switch {
	case len(onApp) == 1:
		return onApp[0], nil
	case len(numbers) == 1:
		return numbers[0], nil
	}
	return whatsapp.PhoneNumber{}, envelope.NewError(envelope.InputError, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.phoneNotFound"), nil)
}

// finishEmbeddedSignup points the WABA's webhooks at the new inbox and, for
// coexistence numbers, asks Meta for the app's contacts and chat history. Meta
// accepts each sync once, within 24 hours, so it runs right after onboarding.
func finishEmbeddedSignup(app *App, inboxID int, syncContacts, syncHistory bool) {
	defer func() {
		if r := recover(); r != nil {
			app.lo.Error("recovered from panic in whatsapp embedded signup tasks", "inbox_id", inboxID, "panic", r, "stack", string(debug.Stack()))
		}
	}()
	subscribeWhatsAppWebhook(app, inboxID)

	if syncContacts || syncHistory {
		cfg, err := whatsAppConfigForInbox(app, inboxID)
		if err != nil {
			app.lo.Error("error loading inbox for whatsapp business app sync", "inbox_id", inboxID, "error", err)
			return
		}
		for _, sync := range []struct {
			on   bool
			kind string
		}{{syncContacts, whatsapp.SyncTypeContacts}, {syncHistory, whatsapp.SyncTypeHistory}} {
			if !sync.on {
				continue
			}
			ctx, cancel := context.WithTimeout(context.Background(), whatsappChannel.MetaCallTimeout)
			reqID, err := app.whatsappClient.RequestSMBAppSync(ctx, cfg.Account(), sync.kind)
			cancel()
			if err != nil {
				app.lo.Error("error requesting whatsapp business app sync", "inbox_id", inboxID, "sync_type", sync.kind, "error", err)
				continue
			}
			app.lo.Info("requested whatsapp business app sync", "inbox_id", inboxID, "sync_type", sync.kind, "request_id", reqID)
		}
	}
	ensureWhatsAppCSATTemplate(app, inboxID)
}

// processWhatsAppBusinessAppEvents applies the coexistence webhooks of a delivery.
func processWhatsAppBusinessAppEvents(ctx context.Context, app *App, inboxID int, payload *whatsapp.WebhookPayload) []error {
	var errs []error

	for _, c := range payload.ExtractContactSyncs() {
		if err := applyWhatsAppContactSync(app, c); err != nil {
			app.lo.Error("error applying whatsapp business app contact", "inbox_id", inboxID, "error", err)
			errs = append(errs, err)
		}
	}

	for _, msg := range payload.ExtractEchoes() {
		if err := ingestWhatsAppCopy(ctx, app, inboxID, msg); err != nil {
			app.lo.Error("error ingesting whatsapp business app echo", "inbox_id", inboxID, "wa_message_id", msg.ID, "error", err)
			errs = append(errs, err)
		}
	}

	history, historyErrs := payload.ExtractHistory()
	for _, he := range historyErrs {
		if he.Code == historySharingOffCode {
			app.lo.Warn("whatsapp business app history not imported: history sharing is off in the app", "inbox_id", inboxID, "phone_number_id", he.PhoneNumberID)
			continue
		}
		app.lo.Warn("whatsapp business app history sync error", "inbox_id", inboxID, "phone_number_id", he.PhoneNumberID, "code", he.Code, "title", he.Title)
	}
	for _, msg := range history {
		if err := ingestWhatsAppCopy(ctx, app, inboxID, msg); err != nil {
			app.lo.Error("error importing whatsapp business app history message", "inbox_id", inboxID, "wa_message_id", msg.ID, "error", err)
			errs = append(errs, err)
		}
	}

	for _, u := range payload.ExtractAccountUpdates() {
		if u.Event == "PARTNER_REMOVED" {
			app.lo.Warn("whatsapp business disconnected this app from the WhatsApp Business app, messages will stop arriving", "inbox_id", inboxID, "waba_id", u.WABAID)
			continue
		}
		app.lo.Info("whatsapp account update", "inbox_id", inboxID, "waba_id", u.WABAID, "event", u.Event)
	}
	return errs
}

// ingestWhatsAppCopy stores an echo or history message from the WhatsApp Business app.
func ingestWhatsAppCopy(ctx context.Context, app *App, inboxID int, m whatsapp.ParsedMessage) error {
	if m.ID == "" {
		return nil
	}
	if m.ContactID() == "" {
		app.lo.Warn("skipping whatsapp business app message without a contact", "wa_message_id", m.ID, "source", m.Source)
		return nil
	}
	switch m.Type {
	case "ephemeral", "request_welcome", "system":
		return nil
	case "revoke":
		return applyWhatsAppRevoke(app, m)
	case "edit":
		_, err := applyWhatsAppEdit(app, m)
		return err
	case "reaction":
		// A reaction sent from the WhatsApp Business app is the business's own; a synced one may be the contact's.
		if m.ReactionToID == "" {
			return nil
		}
		from := cmodels.ParticipantContact
		if m.Outgoing {
			from = cmodels.ParticipantAgent
		}
		return app.conversation.ApplyWhatsAppReaction(m.ReactionToID, from, m.ReactionEmoji, m.Timestamp)
	}

	if ing := app.ingester(); ing != nil {
		defer ing.lockSender(m.ContactID())()
	}

	inbRec, cfg, err := resolveWhatsAppInbox(app, inboxID, m.PhoneNumberID)
	if errors.Is(err, errNoEnabledWhatsAppInbox) {
		app.lo.Warn("dropping whatsapp business app message: no enabled inbox for event", "url_inbox_id", inboxID, "phone_number_id", m.PhoneNumberID, "wa_message_id", m.ID)
		return nil
	}
	if err != nil {
		return fmt.Errorf("resolving inbox: %w", err)
	}
	inboxID = inbRec.ID

	if exists, err := app.conversation.MessageExists(m.ID); err != nil {
		return fmt.Errorf("checking duplicate: %w", err)
	} else if exists {
		return fetchAwaitedWhatsAppMedia(ctx, app, cfg, m)
	}
	// A message the linked device sent comes back as an echo: it is stored already.
	if matchLinkedEcho(app, m) {
		return nil
	}

	contactID, err := upsertWhatsAppContact(app, m)
	if err != nil {
		return fmt.Errorf("resolving contact: %w", err)
	}

	attachments, missing, mediaErr := fetchWhatsAppAttachments(ctx, app, cfg, m)
	if ctx.Err() != nil {
		return ctx.Err()
	}

	defer lockWhatsAppConversation(contactID, inboxID)()

	content := whatsAppContent(app, m, missing)
	metaMap := map[string]any{"wa_business_app": true, "wa_business_app_source": m.Source}
	addWhatsAppContextMeta(app, m, metaMap)
	maps.Copy(metaMap, missingMediaPatch(missing))
	meta, _ := json.Marshal(metaMap)
	msg := cmodels.Message{
		Channel:     whatsappChannel.ChannelWhatsApp,
		InboxID:     inboxID,
		Content:     content,
		ContentType: cmodels.ContentTypeText,
		SourceID:    null.StringFrom(m.ID),
		Attachments: attachments,
		Meta:        meta,
	}
	if m.Outgoing {
		sys, err := app.user.GetSystemUser()
		if err != nil {
			return fmt.Errorf("fetching system user: %w", err)
		}
		msg.SenderID = sys.ID
		msg.SenderType = cmodels.SenderTypeAgent
		msg.Type = cmodels.MessageOutgoing
		msg.Status = cmodels.MessageStatusSent
	} else {
		msg.SenderID = contactID
		msg.SenderType = cmodels.SenderTypeContact
		msg.Type = cmodels.MessageIncoming
		msg.Status = cmodels.MessageStatusReceived
	}

	if m.Source == whatsapp.MessageSourceHistory {
		convID, convUUID, err := app.conversation.WhatsAppHistoryConversation(contactID, inboxID)
		if err != nil {
			return err
		}
		msg.ConversationID, msg.ConversationUUID = convID, convUUID
		return errors.Join(app.conversation.ImportWhatsAppMessage(&msg, m.Timestamp), mediaErr)
	}

	// An echo joins the contact's conversation.
	convID, convUUID, err := app.conversation.GetLatestOpenConversationForContact(contactID, inboxID)
	if errors.Is(err, sql.ErrNoRows) {
		convID, convUUID, err = app.conversation.CreateConversation(contactID, inboxID, content, time.Now(), "", false, nil, nil, 0, 0)
	}
	if err != nil {
		return fmt.Errorf("looking up conversation: %w", err)
	}
	msg.ConversationID, msg.ConversationUUID = convID, convUUID
	// With an error in the download, the message is stored and the delivery stays in the queue for its file.
	return errors.Join(app.conversation.InsertWhatsAppCopy(&msg), mediaErr)
}

// applyWhatsAppContactSync creates or names the contact of a WhatsApp Business app contact entry.
func applyWhatsAppContactSync(app *App, c whatsapp.ParsedContactSync) error {
	if c.Action != "add" {
		return nil
	}
	contact := whatsapp.ParsedMessage{From: digitsOnly(c.Phone), ContactUserID: c.UserID, ContactName: firstNonEmpty(c.FullName, c.FirstName)}
	if contact.ContactID() == "" {
		return nil
	}
	_, err := upsertWhatsAppContact(app, contact)
	return err
}

func digitsOnly(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
