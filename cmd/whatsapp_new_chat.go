package main

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/countries"
	"github.com/abhinavxd/libredesk/internal/envelope"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	smodels "github.com/abhinavxd/libredesk/internal/search/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// Starting a WhatsApp conversation as WhatsApp Web does: pick a contact or type a number, and write.
// The first message leaves through the inbox's linked device. Once the customer answers, the 24h
// window is open and Cloud API takes over.

const whatsAppLookupTimeout = 20 * time.Second

// whatsAppNumbers looks numbers up on WhatsApp. The linked devices do it.
type whatsAppNumbers interface {
	RegisteredNumber(ctx context.Context, inboxID int, phone string) (string, error)
}

type whatsAppLookupRequest struct {
	PhoneNumber            string `json:"phone_number"`
	PhoneNumberCountryCode string `json:"phone_number_country_code"`
}

type whatsAppLookupResponse struct {
	PhoneNumber string `json:"phone_number"`
	// The contact who already has the number, if any.
	Contact *smodels.WhatsAppContact `json:"contact"`
}

// handleGetWhatsAppContacts lists the contacts a WhatsApp conversation can start with. Agents who
// may not list every contact get only the results of a search.
func handleGetWhatsAppContacts(r *fastglue.Request) error {
	var (
		app            = r.Context.(*App)
		auser          = r.RequestCtx.UserValue("user").(amodels.User)
		term           = strings.TrimSpace(string(r.RequestCtx.QueryArgs().Peek("query")))
		page, pageSize = getPagination(r)
	)
	out := struct {
		Results []smodels.WhatsAppContact `json:"results"`
		HasMore bool                      `json:"has_more"`
	}{Results: []smodels.WhatsAppContact{}}
	if len([]rune(term)) < minSearchQueryLength {
		user, err := app.user.GetAgentCachedOrLoad(auser.ID)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		canListAll, err := app.authz.Enforce(user, "contacts", "read_all")
		if err != nil {
			app.lo.Error("error checking permission", "error", err)
			return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
		}
		if !canListAll {
			return r.SendEnvelope(out)
		}
	}
	var err error
	out.Results, out.HasMore, err = app.search.WhatsAppContacts(term, pageSize, (page-1)*pageSize)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(out)
}

// handleLookupWhatsAppNumber says whether a typed number is on WhatsApp and who has it here.
func handleLookupWhatsAppNumber(r *fastglue.Request) error {
	var (
		app        = r.Context.(*App)
		inboxID, _ = strconv.Atoi(r.RequestCtx.UserValue("inbox_id").(string))
		req        = whatsAppLookupRequest{}
	)
	if inboxID <= 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	waID, _, err := internationalNumber(app, req.PhoneNumber, req.PhoneNumberCountryCode)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	contactID, number, err := findOnWhatsApp(r.RequestCtx, app, app.whatsappLinked, inboxID, waID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	resp := whatsAppLookupResponse{PhoneNumber: number}
	if contactID > 0 {
		contact, err := app.user.GetContactOrVisitor(contactID, "")
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		resp.Contact = &smodels.WhatsAppContact{
			ID: contact.ID, FirstName: contact.FirstName, LastName: contact.LastName,
			AvatarURL: contact.AvatarURL, PhoneNumber: number,
		}
	}
	return r.SendEnvelope(resp)
}

// internationalNumber returns a typed number as a wa_id, and the country's dial code.
func internationalNumber(app *App, phone, country string) (string, string, error) {
	dialCode := countries.DialCodeForISO(country)
	if dialCode == "" {
		return "", "", envelope.NewError(envelope.InputError, app.i18n.T("globals.messages.pickValidPhoneCountry"), nil)
	}
	local, err := localPhoneNumber(app, phone, dialCode)
	if err != nil {
		return "", "", err
	}
	return dialCode + local, dialCode, nil
}

// findOnWhatsApp returns the contact who has the number, or 0, and the number as WhatsApp registers
// it. Only a number no contact has is looked up on WhatsApp.
func findOnWhatsApp(ctx context.Context, app *App, numbers whatsAppNumbers, inboxID int, waID string) (int, string, error) {
	if id, number, err := contactWithNumber(app, waID); err != nil || id > 0 {
		return id, number, err
	}
	if v := app.conversation.WhatsAppLinkedStatus(inboxID); !v.Allowed {
		return 0, "", app.conversation.WhatsAppLinkedBlockedError(v)
	}
	ctx, cancel := context.WithTimeout(ctx, whatsAppLookupTimeout)
	defer cancel()
	number, err := numbers.RegisteredNumber(ctx, inboxID, waID)
	if errors.Is(err, linked.ErrNotOnWhatsApp) {
		return 0, "", envelope.NewError(envelope.InputError, app.i18n.Ts("conversation.whatsapp.error.notOnWhatsApp", "number", stringutil.FormatWhatsAppNumber(waID)), nil)
	}
	if err != nil {
		app.lo.Error("error looking a number up on whatsapp", "inbox_id", inboxID, "error", err)
		return 0, "", envelope.NewError(envelope.GeneralError, app.i18n.T("conversation.whatsapp.error.lookupFailed"), nil)
	}
	id, err := whatsAppContactID(app, number)
	return id, number, err
}

// contactWithNumber returns the contact who has the number, in either way WhatsApp may write it, or 0, and the number as saved.
func contactWithNumber(app *App, waID string) (int, string, error) {
	for _, number := range []string{waID, stringutil.BrazilMobileVariant(waID)} {
		if id, err := whatsAppContactID(app, number); err != nil || id > 0 {
			return id, number, err
		}
	}
	return 0, "", nil
}

// whatsAppContactID returns the contact with the wa_id, or 0.
func whatsAppContactID(app *App, waID string) (int, error) {
	if waID == "" {
		return 0, nil
	}
	id, err := app.user.GetContactIDByChannelIdentity(whatsappChannel.ChannelWhatsApp, waID)
	var notFound envelope.Error
	if errors.As(err, &notFound) && notFound.ErrorType == envelope.NotFoundError {
		return 0, nil
	}
	return id, err
}

// resolveLinkedContact returns the contact a first message through the linked device goes to, saved
// under the number WhatsApp registers, so the answer comes back to the same contact.
func resolveLinkedContact(ctx context.Context, app *App, numbers whatsAppNumbers, req createConversationRequest) (int, error) {
	if req.ContactID > 0 {
		contact, err := app.user.GetContactOrVisitor(req.ContactID, "")
		if err != nil {
			return 0, err
		}
		known, err := app.user.GetChannelIdentity(contact.ID, whatsappChannel.ChannelWhatsApp)
		if err != nil || known != "" {
			return contact.ID, err
		}
		if contact.PhoneNumber.String == "" {
			return 0, envelope.NewError(envelope.InputError, app.i18n.T("conversation.whatsapp.error.contactNoPhone"), nil)
		}
		if countries.DialCodeForISO(contact.PhoneNumberCountryCode.String) == "" {
			return 0, envelope.NewError(envelope.InputError, app.i18n.T("conversation.whatsapp.error.contactCountryCodeInvalid"), nil)
		}
		waID, _, err := internationalNumber(app, contact.PhoneNumber.String, contact.PhoneNumberCountryCode.String)
		if err != nil {
			return 0, err
		}
		owner, number, err := findOnWhatsApp(ctx, app, numbers, req.InboxID, waID)
		if err != nil {
			return 0, err
		}
		if owner == 0 {
			if owner, err = app.user.LinkChannelIdentity(contact.ID, whatsappChannel.ChannelWhatsApp, number); err != nil {
				return 0, err
			}
		}
		if owner != contact.ID {
			return 0, envelope.NewError(envelope.ConflictError, app.i18n.T("conversation.whatsapp.error.numberLinkedToAnotherContact"), nil)
		}
		return contact.ID, nil
	}

	waID, dialCode, err := internationalNumber(app, req.PhoneNumber, req.PhoneNumberCountryCode)
	if err != nil {
		return 0, err
	}
	id, number, err := findOnWhatsApp(ctx, app, numbers, req.InboxID, waID)
	if err != nil || id > 0 {
		return id, err
	}
	contact := umodels.User{
		Type:             umodels.UserTypeContact,
		FirstName:        strings.TrimSpace(req.FirstName),
		LastName:         strings.TrimSpace(req.LastName),
		CustomAttributes: json.RawMessage(`{}`),
	}
	if contact.FirstName == "" {
		contact.FirstName, contact.LastName = stringutil.FormatWhatsAppNumber(number), ""
	}
	if id, err = app.user.UpsertContactByChannelIdentity(whatsappChannel.ChannelWhatsApp, number, &contact); err != nil {
		return 0, err
	}
	if err := app.user.SetContactPhoneIfMissing(id, strings.TrimPrefix(number, dialCode), req.PhoneNumberCountryCode); err != nil {
		app.lo.Error("error setting whatsapp contact phone", "user_id", id, "error", err)
	}
	return id, nil
}
