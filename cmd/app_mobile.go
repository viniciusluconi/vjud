package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"strconv"
	"strings"
	"time"

	appmodels "github.com/abhinavxd/libredesk/internal/appsession/models"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/conversation"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/httputil"
	notifier "github.com/abhinavxd/libredesk/internal/notification"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

const (
	// appReturnURL is where the phone's sign-in window sends the agent back to the app.
	appReturnURL = "vjud://entrar"
	// appAuthorizePath is the `next` of a sign-in with an identity provider started by the app.
	appAuthorizePath = "/api/v1/app/oidc/authorize"

	appCodeKeyPrefix = "app_login_code:"
	// appCutKeyPrefix holds when an agent was last signed out of everywhere: earlier codes no longer count.
	appCutKeyPrefix = "app_login_cut:"
	appCodeLifetime = 2 * time.Minute
	// appChallengeLength is a SHA-256 in base64url, without padding.
	appChallengeLength = 43
	maxAppStateLength  = 100

	// maxLastMessages is how many conversations the app asks about at once.
	maxLastMessages = 50
)

// appLoginRequest is a sign-in with email and password, with the phone it comes from.
type appLoginRequest struct {
	loginRequest
	appmodels.Device
}

// appExchangeRequest trades the code of a sign-in with an identity provider for a session.
type appExchangeRequest struct {
	appmodels.Device
	Code     string `json:"code"`
	Verifier string `json:"verifier"`
}

// appLoginCode is what the server remembers between the browser's sign-in and the app's request.
type appLoginCode struct {
	UserID    int    `json:"user_id"`
	Challenge string `json:"challenge"`
	IssuedAt  int64  `json:"issued_at"`
}

// initAppHandlers registers the routes of the mobile app, documented in docs/app-movel.md. Everything else
// the app does goes through the same routes as the web.
func initAppHandlers(g *fastglue.Fastglue) {
	g.GET("/api/v1/app/info", rateLimit(handleGetAppInfo, "public"))
	g.POST("/api/v1/app/sessions", rateLimit(sessionLogin(handleCreateAppSession), "auth"))
	g.GET("/api/v1/app/sessions", auth(handleGetAppSessions))
	g.DELETE("/api/v1/app/sessions/{id}", auth(handleDeleteAppSession))
	g.GET(appAuthorizePath, rateLimit(sessionLogin(handleAppAuthorize), "auth"))
	g.POST("/api/v1/app/oidc/exchange", rateLimit(sessionLogin(handleAppExchange), "auth"))
	g.GET("/api/v1/app/last-messages", perm(handleGetLastMessages, "messages:read"))
	g.PUT("/api/v1/notifications/devices", auth(handleUpsertNotificationDevice))
	g.DELETE("/api/v1/notifications/devices", auth(handleDeleteNotificationDevice))
}

// handleGetAppInfo tells the app what this server offers to it.
func handleGetAppInfo(r *fastglue.Request) error {
	app := r.Context.(*App)
	return r.SendEnvelope(map[string]bool{
		"session":       true,
		"oidc":          true,
		"push":          app.pushNotification.DevicesEnabled(),
		"last_messages": true,
	})
}

// handleCreateAppSession signs a phone in with email and password.
func handleCreateAppSession(r *fastglue.Request) error {
	var (
		app = r.Context.(*App)
		req appLoginRequest
	)
	if err := checkLocalLogin(app); err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	user, err := verifyPasswordLogin(app, req.loginRequest)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	session, err := openAppSession(r, user, req.Device)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := app.user.UpdateLastLoginAt(user.ID); err != nil {
		app.lo.Error("error updating last login at for app login", "user_id", user.ID, "error", err)
	}
	app.user.InvalidateAgentCache(user.ID)
	if err := app.activityLog.Login(user.ID, user.Email.String, httputil.ClientIP(r.RequestCtx, app.clientIPHeader)); err != nil {
		app.lo.Error("error creating login activity log", "error", err)
	}
	return r.SendEnvelope(session)
}

// openAppSession creates the phone's session. Its token is only shown now, in this answer.
func openAppSession(r *fastglue.Request, user umodels.User, device appmodels.Device) (map[string]any, error) {
	app := r.Context.(*App)
	token, session, err := app.appSession.Create(user.ID, device)
	if err != nil {
		return nil, err
	}
	r.RequestCtx.Response.Header.Set("Cache-Control", "no-store")
	return map[string]any{"token": token, "expires_at": session.ExpiresAt, "user": user}, nil
}

// handleGetAppSessions lists the phones the agent is signed in on.
func handleGetAppSessions(r *fastglue.Request) error {
	var (
		app     = r.Context.(*App)
		auser   = r.RequestCtx.UserValue("user").(amodels.User)
		current = currentAppSession(r)
	)
	sessions, err := app.appSession.GetByUser(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	for i := range sessions {
		sessions[i].Current = sessions[i].ID == current
	}
	return r.SendEnvelope(sessions)
}

// handleDeleteAppSession signs a phone out: the one that asks ("current") or another of the agent's.
func handleDeleteAppSession(r *fastglue.Request) error {
	var (
		app     = r.Context.(*App)
		auser   = r.RequestCtx.UserValue("user").(amodels.User)
		current = currentAppSession(r)
		id      = current
	)
	if param := r.RequestCtx.UserValue("id").(string); param != "current" {
		id, _ = strconv.Atoi(param)
	}
	if id <= 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	if err := app.appSession.Delete(id, auser.ID); err != nil {
		return sendErrorEnvelope(r, err)
	}
	if id == current {
		if err := app.activityLog.Logout(auser.ID, auser.Email, httputil.ClientIP(r.RequestCtx, app.clientIPHeader)); err != nil {
			app.lo.Error("error creating logout activity log", "error", err)
		}
	}
	// The phone may still be listening. The agent's other screens come back by themselves.
	app.wsHub.KickUser(auser.ID)
	return r.SendEnvelope(true)
}

// handleAppAuthorize ends a sign-in with an identity provider that the app started in the phone's sign-in
// window. The window is now signed in to the web: it hands the app a short-lived code, which only the app
// that asked can use (PKCE, RFC 7636), and forgets the web session.
func handleAppAuthorize(r *fastglue.Request) error {
	var (
		app       = r.Context.(*App)
		args      = r.RequestCtx.QueryArgs()
		state     = string(args.Peek("state"))
		challenge = string(args.Peek("challenge"))
	)
	if len(state) > maxAppStateLength {
		state = ""
	}
	fail := func(code string) error {
		return redirectToApp(r, url.Values{"error": {code}, "state": {state}})
	}
	if code := string(args.Peek("error")); code != "" {
		return fail(code)
	}
	if len(challenge) != appChallengeLength || state == "" {
		return fail(oidcErrLoginFailed)
	}
	// As in authenticateUser, an agent's session does not count on a domain that runs custom code.
	if isHelpCenter, err := isHelpCenterHost(app, r); err != nil || isHelpCenter {
		return fail(oidcErrLoginFailed)
	}
	// Only a sign-in that has just happened counts: a link must not turn an old web session into the app's.
	if !app.auth.SignedInWithin(r, appCodeLifetime) {
		return fail(oidcErrSessionExpired)
	}
	user, err := validatePageSession(r, app)
	if err != nil || user.ID <= 0 {
		return fail(oidcErrSessionExpired)
	}

	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		app.lo.Error("error generating app login code", "error", err)
		return fail(oidcErrLoginFailed)
	}
	code := base64.RawURLEncoding.EncodeToString(raw)
	value, err := json.Marshal(appLoginCode{UserID: user.ID, Challenge: challenge, IssuedAt: time.Now().UnixNano()})
	if err != nil {
		return fail(oidcErrLoginFailed)
	}
	if err := app.redis.Set(r.RequestCtx, appCodeKey(code), value, appCodeLifetime).Err(); err != nil {
		app.lo.Error("error saving app login code", "error", err)
		return fail(oidcErrLoginFailed)
	}
	if err := app.auth.DestroySession(r); err != nil {
		app.lo.Error("error destroying session after app login", "error", err)
	}
	return redirectToApp(r, url.Values{"code": {code}, "state": {state}})
}

// handleAppExchange opens the phone's session with the code of handleAppAuthorize.
func handleAppExchange(r *fastglue.Request) error {
	var (
		app     = r.Context.(*App)
		req     appExchangeRequest
		pending appLoginCode
		expired = envelope.NewError(envelope.UnauthorizedError, app.i18n.T("auth.invalidOrExpiredSession"), nil)
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	// The code works once, even when the verifier is wrong.
	value, err := app.redis.GetDel(r.RequestCtx, appCodeKey(req.Code)).Bytes()
	if err != nil {
		if !errors.Is(err, redis.Nil) {
			app.lo.Error("error reading app login code", "error", err)
		}
		return sendErrorEnvelope(r, expired)
	}
	if err := json.Unmarshal(value, &pending); err != nil {
		return sendErrorEnvelope(r, expired)
	}
	sum := sha256.Sum256([]byte(req.Verifier))
	if subtle.ConstantTimeCompare([]byte(base64.RawURLEncoding.EncodeToString(sum[:])), []byte(pending.Challenge)) != 1 {
		return sendErrorEnvelope(r, expired)
	}
	// A new password or a disabled account, since the code was made, ends it as it ends the sessions.
	cut, err := app.redis.Get(r.RequestCtx, appCutKey(pending.UserID)).Int64()
	if err != nil && !errors.Is(err, redis.Nil) {
		app.lo.Error("error reading when the agent was signed out", "user_id", pending.UserID, "error", err)
		return sendErrorEnvelope(r, expired)
	}
	if pending.IssuedAt <= cut {
		return sendErrorEnvelope(r, expired)
	}
	user, err := app.user.GetAgent(pending.UserID, "")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if !user.Enabled {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("user.accountDisabled"), nil))
	}
	// The sign-in itself was recorded when the identity provider sent the agent back.
	session, err := openAppSession(r, user, req.Device)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(session)
}

// handleGetLastMessages tells the app's list how far the last message of each conversation got and what kind of
// file it has. A conversation the agent cannot read is left out, as one that does not exist.
func handleGetLastMessages(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		uuids = make([]string, 0, maxLastMessages)
	)
	for param := range strings.SplitSeq(string(r.RequestCtx.QueryArgs().Peek("uuids")), ",") {
		id, err := uuid.Parse(param)
		if err != nil || len(uuids) == maxLastMessages {
			return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
		}
		uuids = append(uuids, id.String())
	}

	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	messages, err := app.conversation.GetLastMessages(uuids)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	readable := make([]conversation.LastMessage, 0, len(messages))
	for _, message := range messages {
		allowed, err := app.authz.EnforceConversationAccess(user, cmodels.Conversation{
			AssignedUserID: message.AssignedUserID,
			AssignedTeamID: message.AssignedTeamID,
		})
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		if allowed {
			readable = append(readable, message)
		}
	}
	return r.SendEnvelope(readable)
}

// handleUpsertNotificationDevice makes the phone that asks receive the agent's notifications.
func handleUpsertNotificationDevice(r *fastglue.Request) error {
	var (
		app    = r.Context.(*App)
		device notifier.NotificationDevice
	)
	if err := r.Decode(&device, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	session := currentAppSession(r)
	if session == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("globals.messages.badRequest"), nil, envelope.InputError)
	}
	if err := app.pushNotification.UpsertDevice(session, device); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// handleDeleteNotificationDevice silences the phone that asks.
func handleDeleteNotificationDevice(r *fastglue.Request) error {
	app := r.Context.(*App)
	if err := app.pushNotification.DeleteDevice(currentAppSession(r)); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// currentAppSession is the session of the phone that makes the request, or 0 when it comes from the web.
func currentAppSession(r *fastglue.Request) int {
	id, _ := r.RequestCtx.UserValue(appSessionKey).(int)
	return id
}

// endUserSessions signs an agent out of every browser and phone.
func endUserSessions(r *fastglue.Request, app *App, userID int) error {
	// The access has already changed, so one of them failing does not keep the others.
	phones := app.appSession.DeleteByUser(userID)
	if err := app.redis.Set(r.RequestCtx, appCutKey(userID), time.Now().UnixNano(), appCodeLifetime).Err(); err != nil {
		app.lo.Error("error ending app login codes", "user_id", userID, "error", err)
	}
	if err := app.auth.DestroyUserSessions(r.RequestCtx, userID); err != nil {
		return err
	}
	return phones
}

func redirectToApp(r *fastglue.Request, args url.Values) error {
	r.RequestCtx.Response.Header.Set("Cache-Control", "no-store")
	r.RequestCtx.Response.Header.Set("Location", appReturnURL+"?"+args.Encode())
	r.RequestCtx.SetStatusCode(fasthttp.StatusFound)
	return nil
}

func appCodeKey(code string) string {
	sum := sha256.Sum256([]byte(code))
	return appCodeKeyPrefix + hex.EncodeToString(sum[:])
}

func appCutKey(userID int) string {
	return appCutKeyPrefix + strconv.Itoa(userID)
}
