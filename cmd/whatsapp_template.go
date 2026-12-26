package main

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"time"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	wtmodels "github.com/abhinavxd/libredesk/internal/whatsapp/template/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

const (
	whatsAppTemplateSyncInterval = 6 * time.Hour
	whatsAppTemplateSyncTimeout  = 2 * time.Minute
	// Covers uploading the sample file before the submission itself.
	whatsAppTemplateSampleTimeout = 2 * time.Minute
)

type whatsAppTemplateReq struct {
	wtmodels.Template
	// HeaderMediaID is the uploaded PDF Meta reviews a document header with.
	HeaderMediaID int `json:"header_media_id"`
}

func whatsappTemplateSyncWorker(ctx context.Context, app *App) {
	initial := time.NewTimer(2 * time.Minute)
	defer initial.Stop()
	select {
	case <-ctx.Done():
		return
	case <-initial.C:
		syncAllWhatsAppTemplates(ctx, app)
	}

	ticker := time.NewTicker(whatsAppTemplateSyncInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			syncAllWhatsAppTemplates(ctx, app)
		}
	}
}

func syncAllWhatsAppTemplates(ctx context.Context, app *App) {
	if app.whatsappTemplate == nil {
		return
	}
	inboxes, err := app.inbox.GetAll()
	if err != nil {
		return
	}
	for _, rec := range inboxes {
		if rec.Channel != whatsappChannel.ChannelWhatsApp || !rec.Enabled {
			continue
		}
		syncCtx, cancel := context.WithTimeout(ctx, whatsAppTemplateSyncTimeout)
		if _, err := app.whatsappTemplate.SyncFromMeta(syncCtx, rec.ID); err != nil {
			app.lo.Warn("periodic whatsapp template sync failed", "inbox_id", rec.ID, "error", err)
			cancel()
			continue
		}
		cancel()
		// Must follow the sync: an edit skipped during review only applies once the status is fresh.
		ensureWhatsAppCSATTemplate(app, rec.ID)
	}
}

// makeWhatsAppAuthErrorHook flags the matching inbox when Meta rejects its token.
func makeWhatsAppAuthErrorHook(app *App) func(acc whatsapp.Account) {
	return func(acc whatsapp.Account) {
		inboxes, err := app.inbox.GetAll()
		if err != nil {
			return
		}
		for _, rec := range inboxes {
			if rec.Channel != whatsappChannel.ChannelWhatsApp {
				continue
			}
			var cfg whatsappChannel.Config
			if err := json.Unmarshal(rec.Config, &cfg); err != nil || cfg.PhoneNumberID != acc.PhoneNumberID {
				continue
			}
			if _, flagged := app.inboxAuthErrors.LoadOrStore(rec.ID, time.Now()); !flagged {
				app.lo.Error("whatsapp access token rejected by meta, sends and media downloads will fail until the token is replaced", "inbox_id", rec.ID)
			}
			return
		}
	}
}

// handleListWhatsAppTemplates lists templates for a given inbox (?inbox_id=123).
func handleListWhatsAppTemplates(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	inboxIDRaw := string(r.RequestCtx.QueryArgs().Peek("inbox_id"))
	inboxID, err := strconv.Atoi(inboxIDRaw)
	if err != nil || inboxID == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("globals.messages.required", "name", "`inbox_id`"), nil, envelope.InputError)
	}
	templates, err := app.whatsappTemplate.GetByInbox(inboxID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(templates)
}

func handleGetWhatsAppTemplate(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	t, err := app.whatsappTemplate.GetByID(id)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(t)
}

// missingTemplateField names the first required field a template came without.
func missingTemplateField(t wtmodels.Template) string {
	switch {
	case t.InboxID <= 0:
		return "`inbox_id`"
	case t.Name == "":
		return "`name`"
	case t.Language == "":
		return "`language`"
	case t.Category == "":
		return "`category`"
	case t.BodyContent == "":
		return "`body_content`"
	}
	return ""
}

// handleCreateWhatsAppTemplate stores a new template and submits it to Meta.
func handleCreateWhatsAppTemplate(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	var req whatsAppTemplateReq
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	t := req.Template
	if field := missingTemplateField(t); field != "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("globals.messages.required", "name", field), nil, envelope.InputError)
	}
	timeout := whatsappChannel.MetaCallTimeout
	if t.HasDocumentHeader() {
		sample, err := templateHeaderSample(r, app, req.HeaderMediaID)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		t.HeaderSample = sample
		timeout = whatsAppTemplateSampleTimeout
	}
	ctx, cancel := context.WithTimeout(r.RequestCtx, timeout)
	defer cancel()
	created, err := app.whatsappTemplate.Create(ctx, t)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(created)
}

func handleUpdateWhatsAppTemplate(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil || id <= 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	var req whatsAppTemplateReq
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	t := req.Template
	if field := missingTemplateField(t); field != "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("globals.messages.required", "name", field), nil, envelope.InputError)
	}
	timeout := whatsappChannel.MetaCallTimeout
	if t.HasDocumentHeader() {
		sample, err := templateHeaderSample(r, app, req.HeaderMediaID)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		t.HeaderSample = sample
		timeout = whatsAppTemplateSampleTimeout
	}
	ctx, cancel := context.WithTimeout(r.RequestCtx, timeout)
	defer cancel()
	updated, err := app.whatsappTemplate.Update(ctx, id, t)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(updated)
}

func handleDeleteWhatsAppTemplate(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	ctx, cancel := context.WithTimeout(r.RequestCtx, whatsappChannel.MetaCallTimeout)
	defer cancel()
	if err := app.whatsappTemplate.Delete(ctx, id); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(map[string]string{"status": "deleted"})
}

func handleSyncWhatsAppTemplates(r *fastglue.Request) error {
	app := r.Context.(*App)
	if whatsAppTemplateUnavailable(r, app) {
		return nil
	}
	inboxIDRaw := string(r.RequestCtx.QueryArgs().Peek("inbox_id"))
	inboxID, err := strconv.Atoi(inboxIDRaw)
	if err != nil || inboxID == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("globals.messages.required", "name", "`inbox_id`"), nil, envelope.InputError)
	}
	ctx, cancel := context.WithTimeout(r.RequestCtx, whatsAppTemplateSyncTimeout)
	defer cancel()
	count, err := app.whatsappTemplate.SyncFromMeta(ctx, inboxID)
	if err != nil {
		app.lo.Error("error syncing whatsapp templates", "inbox_id", inboxID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusBadGateway, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError)
	}
	return r.SendEnvelope(map[string]int{"synced": count})
}

// templateHeaderSample loads the sample PDF the agent uploaded for a document header.
func templateHeaderSample(r *fastglue.Request, app *App, mediaID int) (*wtmodels.HeaderSample, error) {
	required := envelope.NewError(envelope.InputError, app.i18n.T("admin.whatsappTemplates.error.documentRequired"), nil)
	if mediaID <= 0 {
		return nil, required
	}
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	media, err := getUnassociatedMedia(app, []int{mediaID}, auser.ID)
	if err != nil {
		return nil, err
	}
	if len(media) != 1 || !strings.EqualFold(media[0].ContentType, mmodels.ContentTypePDF) {
		return nil, required
	}
	content, err := app.media.GetBlob(media[0].UUID)
	if err != nil {
		app.lo.Error("error reading whatsapp template sample", "media_id", mediaID, "error", err)
		return nil, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return &wtmodels.HeaderSample{Filename: media[0].Filename, ContentType: mmodels.ContentTypePDF, Content: content}, nil
}

func whatsAppTemplateUnavailable(r *fastglue.Request, app *App) bool {
	if app.whatsappTemplate != nil {
		return false
	}
	r.SendErrorEnvelope(fasthttp.StatusServiceUnavailable, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError)
	return true
}
