package main

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
	smodels "github.com/abhinavxd/libredesk/internal/setting/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// Connecting numbers of the portfolio that owns the Meta app, which Embedded Signup refuses.

const (
	// portfolioSystemUser is the system user of the portfolio whose permanent token the inbox uses.
	portfolioSystemUser = "Atende"
	// Listing portfolios, accounts and numbers takes one call to Meta for each.
	portfolioTimeout = 60 * time.Second
)

type portfolioNumberRequest struct {
	// AccessToken is the person's, from Meta's login window. It is used for this request only, never stored or logged.
	AccessToken   string `json:"access_token"`
	PhoneNumberID string `json:"phone_number_id"`
	Name          string `json:"name"`
	SyncContacts  bool   `json:"sync_contacts"`
	SyncHistory   bool   `json:"sync_history"`
}

// readPortfolioNumbers checks the person's token and returns the numbers it reaches.
func readPortfolioNumbers(ctx context.Context, app *App, req portfolioNumberRequest) (smodels.WhatsAppEmbeddedSignup, whatsapp.Account, []whatsapp.PortfolioNumber, error) {
	s, err := getEmbeddedSignupSettings(app)
	if err != nil {
		return s, whatsapp.Account{}, nil, err
	}
	if req.AccessToken == "" {
		return s, whatsapp.Account{}, nil, envelope.NewError(envelope.InputError, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.incomplete"), nil)
	}
	if s.AppID == "" || s.AppSecret == "" || s.LoginConfigID == "" || app.whatsappClient == nil {
		return s, whatsapp.Account{}, nil, envelope.NewError(envelope.InputError, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.notConfigured"), nil)
	}
	if err := app.whatsappClient.CheckLoginToken(ctx, whatsapp.DefaultAPIVersion, s.AppID, s.AppSecret, req.AccessToken); err != nil {
		app.lo.Error("error checking facebook login token", "error", err)
		if errors.Is(err, whatsapp.ErrLoginToken) {
			return s, whatsapp.Account{}, nil, envelope.NewError(envelope.InputError, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.loginToken"), nil)
		}
		return s, whatsapp.Account{}, nil, envelope.NewError(envelope.InputError, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil)
	}
	acc := whatsapp.Account{AccessToken: req.AccessToken, AppSecret: s.AppSecret, APIVersion: whatsapp.DefaultAPIVersion}
	numbers, err := app.whatsappClient.ListPortfolioNumbers(ctx, acc)
	if err != nil {
		app.lo.Error("error listing portfolio whatsapp numbers", "error", err)
		return s, acc, nil, envelope.NewError(envelope.InputError, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil)
	}
	return s, acc, numbers, nil
}

// handleListPortfolioNumbers returns the WhatsApp numbers of the portfolios of the person who signed in with Facebook.
func handleListPortfolioNumbers(r *fastglue.Request) error {
	app := r.Context.(*App)
	var req portfolioNumberRequest
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	ctx, cancel := context.WithTimeout(context.Background(), portfolioTimeout)
	defer cancel()
	_, _, numbers, err := readPortfolioNumbers(ctx, app, req)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if numbers == nil {
		numbers = []whatsapp.PortfolioNumber{}
	}
	return r.SendEnvelope(numbers)
}

// handleConnectPortfolioNumber turns a number of the person's portfolios into an inbox, with a permanent token of its own.
func handleConnectPortfolioNumber(r *fastglue.Request) error {
	app := r.Context.(*App)
	var req portfolioNumberRequest
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	ctx, cancel := context.WithTimeout(context.Background(), portfolioTimeout)
	defer cancel()
	// Read again instead of trusting the browser for the number's account and portfolio.
	s, acc, numbers, err := readPortfolioNumbers(ctx, app, req)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var number *whatsapp.PortfolioNumber
	for i := range numbers {
		if numbers[i].ID == req.PhoneNumberID {
			number = &numbers[i]
			break
		}
	}
	if number == nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("admin.inbox.whatsapp.embeddedSignup.error.phoneNotFound"), nil, envelope.InputError)
	}
	acc.WABAID = number.WABAID
	token, err := app.whatsappClient.SystemUserToken(ctx, acc, s.AppID, number.BusinessID, portfolioSystemUser)
	if err != nil {
		app.lo.Error("error generating whatsapp system user token", "waba_id", number.WABAID, "business_id", number.BusinessID, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil, envelope.InputError)
	}
	// Access just given can take a few seconds to work at Meta.
	acc.AccessToken, acc.PhoneNumberID = token, number.ID
	for try := 0; ; try++ {
		if err = app.whatsappClient.ValidateCredentials(ctx, acc); err == nil {
			break
		}
		if try == 3 || ctx.Err() != nil {
			app.lo.Error("error checking new whatsapp system user token", "waba_id", number.WABAID, "error", err)
			return r.SendErrorEnvelope(fasthttp.StatusBadRequest, metaRefusal(app, "admin.inbox.whatsapp.embeddedSignup.error.metaFailed", err), nil, envelope.InputError)
		}
		time.Sleep(2 * time.Second)
	}
	return saveSignupNumber(r, app, signupNumber{
		phone:         number.PhoneNumber,
		wabaID:        number.WABAID,
		token:         token,
		appSecret:     s.AppSecret,
		name:          strings.TrimSpace(req.Name),
		businessApp:   number.IsOnBizApp,
		numberWebhook: true,
		syncContacts:  req.SyncContacts,
		syncHistory:   req.SyncHistory,
	})
}
