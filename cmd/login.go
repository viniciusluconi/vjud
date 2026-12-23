package main

import (
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/httputil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// handleLogin logs in the user and returns the user.
func handleLogin(r *fastglue.Request) error {
	var (
		app      = r.Context.(*App)
		ip       = httputil.ClientIP(r.RequestCtx, app.clientIPHeader)
		loginReq loginRequest
	)

	if err := checkLocalLogin(app); err != nil {
		return sendErrorEnvelope(r, err)
	}

	// Decode JSON request.
	if err := r.Decode(&loginReq, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}

	user, err := verifyPasswordLogin(app, loginReq)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	if err := app.auth.SaveSession(amodels.User{
		ID:        user.ID,
		Email:     user.Email.String,
		FirstName: user.FirstName,
		LastName:  user.LastName,
	}, r); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	// Set CSRF cookie if not already set.
	if err := app.auth.SetCSRFCookie(r); err != nil {
		app.lo.Error("error setting csrf cookie", "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}

	// Update last login time.
	if err := app.user.UpdateLastLoginAt(user.ID); err != nil {
		return sendErrorEnvelope(r, err)
	}

	app.user.InvalidateAgentCache(user.ID)

	// Insert activity log.
	if err := app.activityLog.Login(user.ID, user.Email.String, ip); err != nil {
		app.lo.Error("error creating login activity log", "error", err)
	}

	return r.SendEnvelope(user)
}

// checkLocalLogin refuses the login by password when only the identity provider may be used.
func checkLocalLogin(app *App) error {
	if !localLoginDisabledInConfig() {
		return nil
	}
	oidcProviders, err := app.oidc.GetAll()
	if err != nil {
		return err
	}
	if !isLocalLoginEnabled(oidcProviders) {
		return envelope.NewError(envelope.PermissionError, app.i18n.T("auth.localLoginDisabled"), nil)
	}
	app.lo.Warn("local login is disabled in config but no OIDC provider is enabled, allowing password login")
	return nil
}

// verifyPasswordLogin returns the enabled agent with this email and password.
func verifyPasswordLogin(app *App, req loginRequest) (umodels.User, error) {
	if req.Email == "" || req.Password == "" {
		return umodels.User{}, envelope.NewError(envelope.InputError, app.i18n.T("globals.messages.badRequest"), nil)
	}
	user, err := app.user.VerifyPassword(req.Email, []byte(req.Password))
	if err != nil {
		return user, err
	}
	if !user.Enabled {
		return user, envelope.NewError(envelope.GeneralError, app.i18n.T("user.accountDisabled"), nil)
	}
	return user, nil
}

// handleLogout logs out the user and redirects to the dashboard.
func handleLogout(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		ip    = httputil.ClientIP(r.RequestCtx, app.clientIPHeader)
	)

	// Insert activity log.
	if err := app.activityLog.Logout(auser.ID, auser.Email, ip); err != nil {
		app.lo.Error("error creating logout activity log", "error", err)
	}

	// The mobile app has a session of its own.
	if session := currentAppSession(r); session != 0 {
		if err := app.appSession.Delete(session, auser.ID); err != nil {
			return sendErrorEnvelope(r, err)
		}
	}

	if err := app.auth.DestroySession(r); err != nil {
		app.lo.Error("error destroying session", "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	return r.SendEnvelope(true)
}
