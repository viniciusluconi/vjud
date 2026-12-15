package main

import (
	"context"
	"errors"
	"strconv"
	"time"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/conversation"
	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/jmoiron/sqlx"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// A linked device of a coexistence number's WhatsApp Business app sends the
// messages Cloud API refuses outside the 24h window, as WhatsApp Web would.

// initWhatsAppLinked starts the linked devices. On error the 24h window stays strict.
func initWhatsAppLinked(ctx context.Context, db *sqlx.DB, conv *conversation.Manager) (*linked.Manager, whatsappChannel.LinkedSender) {
	lo := initLogger("whatsapp_linked")
	m, err := linked.New(ctx, db, lo)
	if err != nil {
		lo.Error("error starting whatsapp linked devices, messages outside the 24h window need a template", "error", err)
		return nil, nil
	}
	m.SetStatusFunc(func(messageUUID, status string, at time.Time) {
		if err := conv.ApplyWhatsAppStatusByUUID(messageUUID, status, at); err != nil {
			lo.Warn("error applying linked device receipt", "message_uuid", messageUUID, "status", status, "error", err)
		}
	})
	conv.SetWhatsAppLinkedDevices(m)
	return m, m
}

// matchLinkedEcho reports whether a Business app echo is the copy of a message
// the linked device sent, and if so gives that message the echo's WhatsApp ID.
func matchLinkedEcho(app *App, m whatsapp.ParsedMessage) bool {
	if app.whatsappLinked == nil || !m.Outgoing || m.Source != whatsapp.MessageSourceEcho {
		return false
	}
	uuid, err := app.whatsappLinked.MatchEcho(m.ID, m.From, firstNonEmpty(m.Text, m.Caption))
	if err != nil {
		app.lo.Error("error matching whatsapp echo with a linked device send", "wa_message_id", m.ID, "error", err)
		return false
	}
	if uuid == "" {
		return false
	}
	if err := app.conversation.UpdateMessageSourceID(uuid, m.ID); err != nil {
		return false
	}
	// Broadcasts the WhatsApp ID, so the message can be quoted and reacted to.
	if err := app.conversation.ApplyWhatsAppStatusByUUID(uuid, conversation.WhatsAppStatusSent, m.Timestamp); err != nil {
		app.lo.Warn("error refreshing linked device message after its echo", "message_uuid", uuid, "error", err)
	}
	return true
}

func linkedInboxID(r *fastglue.Request, key string) (int, error) {
	app := r.Context.(*App)
	id, err := strconv.Atoi(r.RequestCtx.UserValue(key).(string))
	if err != nil || id <= 0 {
		return 0, envelope.NewError(envelope.InputError, app.i18n.T("globals.messages.badRequest"), nil)
	}
	rec, err := app.inbox.GetDBRecord(id)
	if err != nil {
		return 0, err
	}
	if rec.Channel != whatsappChannel.ChannelWhatsApp {
		return 0, envelope.NewError(envelope.InputError, app.i18n.T("globals.messages.badRequest"), nil)
	}
	if app.whatsappLinked == nil {
		return 0, envelope.NewError(envelope.GeneralError, app.i18n.T("admin.inbox.whatsapp.linkedDevice.unavailable"), nil)
	}
	return id, nil
}

// linkedDeviceResponse is the inbox's linked device with the number's health.
type linkedDeviceResponse struct {
	linked.Status
	Health linked.Health `json:"health"`
}

func linkedDevice(app *App, inboxID int, st linked.Status) linkedDeviceResponse {
	return linkedDeviceResponse{Status: st, Health: app.whatsappLinked.Health(inboxID)}
}

// handleGetWhatsAppLinkedDevice returns the inbox's linked device, with the QR code while pairing.
func handleGetWhatsAppLinkedDevice(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := linkedInboxID(r, "id")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(linkedDevice(app, id, app.whatsappLinked.Status(id)))
}

// handleResumeWhatsAppLinkedDevice is an admin confirming that the linked device
// may send again once the number's restrictions are over.
func handleResumeWhatsAppLinkedDevice(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
	)
	id, err := linkedInboxID(r, "id")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	by := "user " + strconv.Itoa(auser.ID)
	if u, err := app.user.GetAgentCachedOrLoad(auser.ID); err == nil {
		by = u.FullName() + " (user " + strconv.Itoa(auser.ID) + ")"
	}
	if err := app.whatsappLinked.ConfirmResume(id, by); err != nil {
		if errors.Is(err, linked.ErrRestrictionInForce) {
			return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("admin.inbox.whatsapp.linkedDevice.health.stillInForce"), nil, envelope.ConflictError)
		}
		return sendErrorEnvelope(r, err)
	}
	app.lo.Warn("whatsapp linked device sends resumed by an admin", "inbox_id", id, "by", by)
	return r.SendEnvelope(linkedDevice(app, id, app.whatsappLinked.Status(id)))
}

// handleLinkWhatsAppDevice starts pairing a linked device.
func handleLinkWhatsAppDevice(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := linkedInboxID(r, "id")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	st, err := app.whatsappLinked.StartPairing(id)
	if err != nil {
		app.lo.Error("error starting whatsapp linked device pairing", "inbox_id", id, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusBadGateway, app.i18n.T("admin.inbox.whatsapp.linkedDevice.pairFailed"), nil, envelope.GeneralError)
	}
	return r.SendEnvelope(linkedDevice(app, id, st))
}

// handleUnlinkWhatsAppDevice logs the linked device out of the WhatsApp account.
func handleUnlinkWhatsAppDevice(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := linkedInboxID(r, "id")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := app.whatsappLinked.Unlink(id); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(linkedDevice(app, id, app.whatsappLinked.Status(id)))
}

// handleWhatsAppLinkedReady tells the reply box whether the inbox sends outside
// the 24h window, and if not, why and whether that ends on its own.
func handleWhatsAppLinkedReady(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("inbox_id").(string))
	if err != nil || id <= 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	v := app.conversation.WhatsAppLinkedStatus(id)
	return r.SendEnvelope(struct {
		Ready bool `json:"ready"`
		linked.Verdict
	}{Ready: v.Allowed, Verdict: v})
}

// reportWhatsAppNumberHealth passes what Meta's webhook says about the number to the linked devices.
func reportWhatsAppNumberHealth(app *App, inboxID int, payload *whatsapp.WebhookPayload) {
	if app.whatsappLinked == nil {
		return
	}
	for _, st := range payload.ExtractStatuses() {
		if st.Status == conversation.WhatsAppStatusFailed && st.ErrorCode != 0 {
			app.whatsappLinked.ReportCloudAPIError(inboxID, st.ErrorCode, st.UserMsg)
		}
	}
	for _, ev := range payload.ExtractNumberHealthEvents() {
		app.lo.Warn("whatsapp number health event", "inbox_id", inboxID, "field", ev.Field, "event", ev.Event, "detail", ev.Detail, "until", ev.Until)
		app.whatsappLinked.ReportWebhook(inboxID, ev.Field, ev.Event, ev.Detail, ev.Until)
	}
}
