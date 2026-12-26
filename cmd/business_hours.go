package main

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	amodels "github.com/abhinavxd/libredesk/internal/aiagent/models"
	businessHours "github.com/abhinavxd/libredesk/internal/business_hours"
	models "github.com/abhinavxd/libredesk/internal/business_hours/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/inbox/channel/livechat"
	"github.com/abhinavxd/libredesk/internal/inbox/channel/livechat/proactive"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	"github.com/knadh/go-i18n"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// handleGetBusinessHours returns all business hours.
func handleGetBusinessHours(r *fastglue.Request) error {
	var (
		app = r.Context.(*App)
	)
	businessHours, err := app.businessHours.GetAll()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(businessHours)
}

// handleGetBusinessHour returns the business hour with the given id.
func handleGetBusinessHour(r *fastglue.Request) error {
	var (
		app = r.Context.(*App)
	)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil || id == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.InputError)
	}
	businessHour, err := app.businessHours.Get(id)
	if err != nil {
		if err == businessHours.ErrBusinessHoursNotFound {
			return r.SendErrorEnvelope(fasthttp.StatusNotFound, app.i18n.T("globals.messages.notFound"), nil, envelope.NotFoundError)
		}
		return r.SendErrorEnvelope(fasthttp.StatusInternalServerError, app.i18n.T("globals.messages.somethingWentWrong"), nil, "")
	}
	return r.SendEnvelope(businessHour)
}

// handleCreateBusinessHours creates a new business hour.
func handleCreateBusinessHours(r *fastglue.Request) error {
	var (
		app           = r.Context.(*App)
		businessHours = models.BusinessHours{}
	)
	if err := r.Decode(&businessHours, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}

	if businessHours.Name == "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("globals.messages.empty", "name", "`name`"), nil, envelope.InputError)
	}

	createdBusinessHours, err := app.businessHours.Create(businessHours.Name, businessHours.Description, businessHours.IsAlwaysOpen, businessHours.Hours, businessHours.Holidays)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	return r.SendEnvelope(createdBusinessHours)
}

// handleDeleteBusinessHour deletes the business hour with the given id, unless something still goes by it: without
// its hours an assistant would answer at any time, and no deadline would be counted.
func handleDeleteBusinessHour(r *fastglue.Request) error {
	var (
		app = r.Context.(*App)
	)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil || id == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.InputError)
	}
	general, err := app.setting.GetByPrefix("app")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var settings map[string]any
	if err := json.Unmarshal(general, &settings); err != nil {
		app.lo.Error("error reading the default business hours", "error", err)
	}
	assistants, err := app.aiAgent.GetAssistants()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	inboxes, err := app.inbox.GetAll()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if places := businessHoursPlaces(app.i18n, id, settings, assistants, inboxes); len(places) > 0 {
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.Ts("businessHour.inUse", "places", strings.Join(places, "; ")), nil, envelope.ConflictError)
	}
	if err = app.businessHours.Delete(id); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// handleUpdateBusinessHours updates the business hour with the given id.
func handleUpdateBusinessHours(r *fastglue.Request) error {
	var (
		app           = r.Context.(*App)
		businessHours = models.BusinessHours{}
	)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil || id == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.InputError)
	}
	if err := r.Decode(&businessHours, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), err.Error(), envelope.InputError)
	}
	if businessHours.Name == "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.InputError)
	}
	updatedBusinessHours, err := app.businessHours.Update(id, businessHours.Name, businessHours.Description, businessHours.IsAlwaysOpen, businessHours.Hours, businessHours.Holidays)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(updatedBusinessHours)
}

// businessHoursPlaces names what goes by the given business hours. A team is left out: it falls back to the default.
func businessHoursPlaces(i18n *i18n.I18n, id int, settings map[string]any, assistants []amodels.Assistant, inboxes []imodels.Inbox) []string {
	var places []string
	if fmt.Sprint(settings["app.business_hours_id"]) == strconv.Itoa(id) {
		places = append(places, i18n.T("businessHour.usedAsDefault"))
	}
	for _, assistant := range assistants {
		if assistant.HumanPaced && assistant.Pacing.BusinessHoursID == id {
			places = append(places, i18n.Ts("businessHour.usedByAssistant", "name", assistant.Name))
		}
	}
	for _, inbox := range inboxes {
		if inbox.Channel != livechat.ChannelLiveChat {
			continue
		}
		var config struct {
			Campaigns []proactive.Campaign `json:"campaigns"`
		}
		if json.Unmarshal(inbox.Config, &config) != nil {
			continue
		}
		for _, campaign := range config.Campaigns {
			if campaign.BusinessHours != "any" && campaign.BusinessHoursID == id {
				places = append(places, i18n.Ts("businessHour.usedByCampaign", "name", campaign.Name))
			}
		}
	}
	return places
}
