package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	activitylog "github.com/abhinavxd/libredesk/internal/activity_log"
	"github.com/abhinavxd/libredesk/internal/appsession"
	auth_ "github.com/abhinavxd/libredesk/internal/auth"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/helpcenter"
	notifier "github.com/abhinavxd/libredesk/internal/notification"
	"github.com/abhinavxd/libredesk/internal/setting"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/abhinavxd/libredesk/internal/user"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/alicebob/miniredis/v2"
	"github.com/jmoiron/sqlx"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
	"golang.org/x/crypto/bcrypt"
)

const appTestPassword = "SenhaDeTeste!123"

type appTest struct {
	*App
	t     *testing.T
	db    *sqlx.DB
	redis *miniredis.Miniredis
	agent int
}

func newAppTest(t *testing.T, name string) *appTest {
	t.Helper()
	db := testutil.NewDB(t, "cmd_app_"+name)
	app := newValidatorTestApp(t)
	mr := miniredis.RunT(t)
	rd := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { rd.Close() })
	app.redis = rd

	var err error
	app.helpcenter, err = helpcenter.New(helpcenter.Opts{DB: db, Lo: app.lo, I18n: app.i18n})
	require.NoError(t, err)
	app.user, err = user.New(app.i18n, user.Opts{DB: db, Lo: app.lo})
	require.NoError(t, err)
	app.auth, err = auth_.New(auth_.Config{SessionLifetime: time.Hour}, app.i18n, rd, app.lo, nil /** dialControl **/)
	require.NoError(t, err)
	app.appSession, err = appsession.New(appsession.Opts{DB: db, Lo: app.lo, I18n: app.i18n})
	require.NoError(t, err)
	app.activityLog, err = activitylog.New(activitylog.Opts{DB: db, Lo: app.lo, I18n: app.i18n})
	require.NoError(t, err)
	settings, err := setting.New(setting.Opts{DB: db, Lo: app.lo, EncryptionKey: strings.Repeat("0", 32)})
	require.NoError(t, err)
	app.pushNotification, err = notifier.NewPushManager(notifier.PushManagerOpts{DB: db, Settings: settings, Lo: app.lo, I18n: app.i18n, QueueSize: 1})
	require.NoError(t, err)
	app.wsHub = ws.NewHub(app.lo, nil /** userStore **/)

	hash, err := bcrypt.GenerateFromPassword([]byte(appTestPassword), bcrypt.MinCost)
	require.NoError(t, err)
	e := &appTest{App: app, t: t, db: db, redis: mr}
	require.NoError(t, db.Get(&e.agent, `INSERT INTO users (type, email, first_name, last_name, enabled, password) VALUES ('agent', 'ana@example.com', 'Ana', 'Teste', true, $1) RETURNING id`, string(hash)))
	return e
}

type appCall struct {
	method, path, body, token, cookie, origin string
	params                                    map[string]string
}

// do runs a handler as the router would, and returns the status, the data and the Location.
func (e *appTest) do(h fastglue.FastRequestHandler, c appCall) (int, json.RawMessage, *fasthttp.RequestCtx) {
	e.t.Helper()
	ctx := &fasthttp.RequestCtx{}
	ctx.Init(&fasthttp.Request{}, nil /** remoteAddr **/, nil /** logger **/)
	ctx.Request.SetRequestURI(cmp.Or(c.origin, testAppBaseURL) + c.path)
	ctx.Request.Header.SetMethod(c.method)
	if c.body != "" {
		ctx.Request.Header.SetContentType("application/json")
		ctx.Request.SetBodyString(c.body)
	}
	if c.token != "" {
		ctx.Request.Header.Set("Authorization", "Bearer "+c.token)
	}
	if c.cookie != "" {
		ctx.Request.Header.SetCookie("libredesk_session", c.cookie)
	}
	for name, value := range c.params {
		ctx.SetUserValue(name, value)
	}
	require.NoError(e.t, h(&fastglue.Request{RequestCtx: ctx, Context: e.App}))
	var answer struct {
		Data json.RawMessage `json:"data"`
	}
	_ = json.Unmarshal(ctx.Response.Body(), &answer)
	return ctx.Response.StatusCode(), answer.Data, ctx
}

func (e *appTest) signIn(name string) string {
	e.t.Helper()
	status, data, _ := e.do(handleCreateAppSession, appCall{method: "POST", path: "/api/v1/app/sessions",
		body: `{"email": "ana@example.com", "password": "` + appTestPassword + `", "platform": "ios", "device_name": "` + name + `", "app_version": "1.0.0"}`})
	require.Equal(e.t, fasthttp.StatusOK, status)
	var login struct {
		Token   string    `json:"token"`
		Expires time.Time `json:"expires_at"`
		User    struct {
			ID int `json:"id"`
		} `json:"user"`
	}
	require.NoError(e.t, json.Unmarshal(data, &login))
	assert.Equal(e.t, e.agent, login.User.ID)
	assert.True(e.t, login.Expires.After(time.Now().Add(24*time.Hour)), "it lasts longer than the web's session")
	return login.Token
}

// webSession signs in to the web, as the phone's sign-in window does with an identity provider.
func (e *appTest) webSession() string {
	e.t.Helper()
	ctx := &fasthttp.RequestCtx{}
	ctx.Init(&fasthttp.Request{}, nil /** remoteAddr **/, nil /** logger **/)
	require.NoError(e.t, e.auth.SaveSession(amodels.User{ID: e.agent, Email: "ana@example.com"}, &fastglue.Request{RequestCtx: ctx, Context: e.App}))
	var cookie fasthttp.Cookie
	cookie.SetKey("libredesk_session")
	require.True(e.t, ctx.Response.Header.Cookie(&cookie))
	return string(cookie.Value())
}

// endSessions is what a new password or a disabled account does.
func (e *appTest) endSessions() error {
	ctx := &fasthttp.RequestCtx{}
	ctx.Init(&fasthttp.Request{}, nil /** remoteAddr **/, nil /** logger **/)
	return endUserSessions(&fastglue.Request{RequestCtx: ctx, Context: e.App}, e.App, e.agent)
}

func (e *appTest) me(token string) int {
	e.t.Helper()
	status, _, _ := e.do(auth(handleGetCurrentAgent), appCall{method: "GET", path: "/api/v1/agents/me", token: token})
	return status
}

func TestAppSession(t *testing.T) {
	e := newAppTest(t, "session")
	token := e.signIn("iPhone da Ana")
	assert.Equal(t, fasthttp.StatusOK, e.me(token))
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token+"x"))
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me("vja_"))

	// The iPhone would keep the answers on disk.
	_, _, answer := e.do(auth(handleGetCurrentAgent), appCall{method: "GET", path: "/api/v1/agents/me", token: token})
	assert.Equal(t, "no-store", string(answer.Response.Header.Peek("Cache-Control")))
	_, _, answer = e.do(auth(handleGetCurrentAgent), appCall{method: "GET", path: "/api/v1/agents/me", cookie: e.webSession()})
	assert.Empty(t, answer.Response.Header.Peek("Cache-Control"), "nothing changes for the web")

	// A change needs no CSRF token: the browser never sends this header by itself.
	status, _, _ := e.do(auth(func(r *fastglue.Request) error { return r.SendEnvelope(true) }), appCall{method: "POST", path: "/x", token: token})
	assert.Equal(t, fasthttp.StatusOK, status)

	other := e.signIn("iPad da Ana")
	status, data, _ := e.do(auth(handleGetAppSessions), appCall{method: "GET", path: "/api/v1/app/sessions", token: token})
	require.Equal(t, fasthttp.StatusOK, status)
	var sessions []struct {
		ID      int    `json:"id"`
		Name    string `json:"device_name"`
		Current bool   `json:"current"`
	}
	require.NoError(t, json.Unmarshal(data, &sessions))
	require.Len(t, sessions, 2)
	for _, s := range sessions {
		assert.Equal(t, s.Name == "iPhone da Ana", s.Current)
		if !s.Current {
			status, _, _ = e.do(auth(handleDeleteAppSession), appCall{method: "DELETE", path: "/x", token: token, params: map[string]string{"id": strconv.Itoa(s.ID)}})
			assert.Equal(t, fasthttp.StatusOK, status)
		}
	}
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(other), "ended from the other phone")
	assert.Equal(t, fasthttp.StatusOK, e.me(token))

	status, _, _ = e.do(auth(handleDeleteAppSession), appCall{method: "DELETE", path: "/x", token: token, params: map[string]string{"id": "current"}})
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token))
	var logins, logouts int
	require.NoError(t, e.db.Get(&logins, `SELECT COUNT(*) FROM activity_logs WHERE activity_type = 'agent_login'`))
	require.NoError(t, e.db.Get(&logouts, `SELECT COUNT(*) FROM activity_logs WHERE activity_type = 'agent_logout'`))
	assert.Equal(t, 2, logins)
	assert.Equal(t, 1, logouts)

	token = e.signIn("iPhone da Ana")
	status, _, _ = e.do(auth(handleLogout), appCall{method: "POST", path: "/api/v1/auth/logout", token: token})
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token), "the web's way out ends it too")

	// The web has no app session to end.
	status, _, _ = e.do(auth(handleDeleteAppSession), appCall{method: "GET", path: "/x", cookie: e.webSession(), params: map[string]string{"id": "current"}})
	assert.Equal(t, fasthttp.StatusBadRequest, status)
}

func TestAppSignInRefusals(t *testing.T) {
	e := newAppTest(t, "refusals")
	for body, want := range map[string]int{
		`{"email": "ana@example.com", "password": "errada"}`:                    fasthttp.StatusBadRequest,
		`{"email": "outra@example.com", "password": "` + appTestPassword + `"}`: fasthttp.StatusBadRequest,
		`{"email": "", "password": ""}`:                                         fasthttp.StatusBadRequest,
		`{`:                                                                     fasthttp.StatusBadRequest,
	} {
		status, _, _ := e.do(handleCreateAppSession, appCall{method: "POST", path: "/x", body: body})
		assert.Equal(t, want, status, body)
	}
	e.db.MustExec(`UPDATE users SET enabled = false WHERE id = $1`, e.agent)
	status, _, _ := e.do(handleCreateAppSession, appCall{method: "POST", path: "/x", body: `{"email": "ana@example.com", "password": "` + appTestPassword + `"}`})
	assert.Equal(t, fasthttp.StatusInternalServerError, status)
	var count int
	require.NoError(t, e.db.Get(&count, `SELECT COUNT(*) FROM app_sessions`))
	assert.Zero(t, count)
}

func TestAppSessionEndsWithTheAgentsAccess(t *testing.T) {
	e := newAppTest(t, "access")

	token := e.signIn("iPhone")
	require.NoError(t, e.endSessions())
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token), "a new password signs every phone out")

	token = e.signIn("iPhone")
	e.redis.SetError("LOADING")
	assert.Error(t, e.endSessions())
	e.redis.SetError("")
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token), "even when the web's sessions cannot be ended")

	token = e.signIn("iPhone")
	require.Equal(t, fasthttp.StatusOK, e.me(token))
	e.db.MustExec(`UPDATE users SET enabled = false WHERE id = $1`, e.agent)
	e.user.InvalidateAgentCache(e.agent)
	assert.Equal(t, fasthttp.StatusForbidden, e.me(token))
	e.db.MustExec(`UPDATE users SET enabled = true WHERE id = $1`, e.agent)
	e.user.InvalidateAgentCache(e.agent)
	assert.Equal(t, fasthttp.StatusUnauthorized, e.me(token), "enabling the account again does not bring the phone back")

	token = e.signIn("iPhone")
	e.db.MustExec(`INSERT INTO help_centers (name, slug, custom_domain) VALUES ('Docs', 'docs', 'https://help.example.com')`)
	request := &fasthttp.RequestCtx{}
	request.Init(&fasthttp.Request{}, nil /** remoteAddr **/, nil /** logger **/)
	request.Request.SetRequestURI("https://help.example.com/api/v1/agents/me")
	request.Request.Header.Set("Authorization", "Bearer "+token)
	_, err := authenticateUser(&fastglue.Request{RequestCtx: request, Context: e.App}, e.App)
	require.Error(t, err, "the help center's domain runs custom code")

	// The phone forgets its session on a 401, so a database failure must answer something else.
	require.NoError(t, e.db.Close())
	assert.Equal(t, fasthttp.StatusInternalServerError, e.me(token))
}

func TestAppSignInWithIdentityProvider(t *testing.T) {
	e := newAppTest(t, "oidc")
	const verifier = "um-verificador-bem-comprido-feito-pelo-telefone"
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	origin := ""
	authorize := func(query, cookie string) url.Values {
		status, _, ctx := e.do(handleAppAuthorize, appCall{method: "GET", path: appAuthorizePath + "?" + query, cookie: cookie, origin: origin})
		require.Equal(t, fasthttp.StatusFound, status)
		location := string(ctx.Response.Header.Peek("Location"))
		require.True(t, strings.HasPrefix(location, appReturnURL+"?"), location)
		u, err := url.Parse(location)
		require.NoError(t, err)
		return u.Query()
	}
	exchange := func(code, verifier string) (int, string) {
		status, data, _ := e.do(handleAppExchange, appCall{method: "POST", path: "/x",
			body: `{"code": "` + code + `", "verifier": "` + verifier + `", "platform": "ios", "device_name": "iPhone"}`})
		var login struct {
			Token string `json:"token"`
		}
		_ = json.Unmarshal(data, &login)
		return status, login.Token
	}
	query := "state=abc&challenge=" + challenge

	cookie := e.webSession()
	got := authorize(query, cookie)
	require.NotEmpty(t, got.Get("code"))
	assert.Equal(t, "abc", got.Get("state"))
	assert.Equal(t, oidcErrSessionExpired, authorize(query, cookie).Get("error"), "the window's web session ends")

	status, token := exchange(got.Get("code"), verifier)
	require.Equal(t, fasthttp.StatusOK, status)
	assert.Equal(t, fasthttp.StatusOK, e.me(token))
	status, _ = exchange(got.Get("code"), verifier)
	assert.Equal(t, fasthttp.StatusUnauthorized, status, "a code works once")

	code := authorize(query, e.webSession()).Get("code")
	status, _ = exchange(code, "outro")
	assert.Equal(t, fasthttp.StatusUnauthorized, status, "only the app that asked has the verifier")
	status, _ = exchange(code, verifier)
	assert.Equal(t, fasthttp.StatusUnauthorized, status)

	code = authorize(query, e.webSession()).Get("code")
	e.redis.FastForward(appCodeLifetime + time.Second)
	status, _ = exchange(code, verifier)
	assert.Equal(t, fasthttp.StatusUnauthorized, status, "a code expires")

	code = authorize(query, e.webSession()).Get("code")
	require.NoError(t, e.endSessions())
	status, _ = exchange(code, verifier)
	assert.Equal(t, fasthttp.StatusUnauthorized, status, "a new password ends the codes made before it")
	status, _ = exchange(authorize(query, e.webSession()).Get("code"), verifier)
	assert.Equal(t, fasthttp.StatusOK, status)

	// An old web session is not a sign-in: a link could open this address by itself.
	old := e.webSession()
	require.NoError(t, e.App.redis.HSet(t.Context(), "session:"+old, "login_at", time.Now().Add(-time.Hour).Unix()).Err())
	assert.Equal(t, oidcErrSessionExpired, authorize(query, old).Get("error"))
	assert.Equal(t, oidcErrSessionExpired, authorize(query, "").Get("error"))
	assert.Equal(t, oidcErrLoginFailed, authorize("state=abc&challenge=curto", e.webSession()).Get("error"))
	assert.Equal(t, oidcErrLoginFailed, authorize("challenge="+challenge, e.webSession()).Get("error"))

	e.db.MustExec(`INSERT INTO help_centers (name, slug, custom_domain) VALUES ('Docs', 'docs', 'https://help.example.com')`)
	origin = "https://help.example.com"
	assert.Equal(t, oidcErrLoginFailed, authorize(query, e.webSession()).Get("error"), "the help center's domain runs custom code")

	var logins int
	require.NoError(t, e.db.Get(&logins, `SELECT COUNT(*) FROM activity_logs WHERE activity_type = 'agent_login'`))
	assert.Zero(t, logins, "the return from the identity provider already records the sign-in")
}

// A refusal at the identity provider goes back to the app instead of the web's login page.
func TestOIDCErrorReturnsToTheApp(t *testing.T) {
	e := newAppTest(t, "oidc_error")
	next := appAuthorizePath + "?state=abc&challenge=x"
	_, _, ctx := e.do(func(r *fastglue.Request) error { return redirectLoginError(r, oidcErrNoAccount, next) }, appCall{method: "GET", path: "/x"})
	u, err := url.Parse(string(ctx.Response.Header.Peek("Location")))
	require.NoError(t, err)
	require.Equal(t, appAuthorizePath, u.Path)
	_, _, ctx = e.do(handleAppAuthorize, appCall{method: "GET", path: u.RequestURI()})
	assert.Equal(t, appReturnURL+"?error="+oidcErrNoAccount+"&state=abc", string(ctx.Response.Header.Peek("Location")))

	_, _, ctx = e.do(func(r *fastglue.Request) error { return redirectLoginError(r, oidcErrNoAccount, "/viajud/inicio") }, appCall{method: "GET", path: "/x"})
	u, err = url.Parse(string(ctx.Response.Header.Peek("Location")))
	require.NoError(t, err)
	assert.Equal(t, "/", u.Path, "the web keeps its own page")
	assert.Equal(t, oidcErrNoAccount, u.Query().Get("error"))
	assert.Equal(t, "/viajud/inicio", u.Query().Get("next"))
}

func TestNotificationDevice(t *testing.T) {
	e := newAppTest(t, "device")
	token := e.signIn("iPhone")
	device := `{"token": "` + strings.Repeat("ab", 32) + `", "environment": "production"}`
	put := func(c appCall) int {
		c.method, c.path = "PUT", "/api/v1/notifications/devices"
		status, _, _ := e.do(auth(handleUpsertNotificationDevice), c)
		return status
	}
	count := func() (n int) {
		require.NoError(t, e.db.Get(&n, `SELECT COUNT(*) FROM notification_devices`))
		return
	}
	assert.Equal(t, fasthttp.StatusOK, put(appCall{token: token, body: device}))
	other := strings.Replace(device, strings.Repeat("ab", 32), strings.Repeat("AB", 32), 1)
	assert.Equal(t, fasthttp.StatusOK, put(appCall{token: e.signIn("iPhone"), body: other}))
	assert.Equal(t, 1, count(), "the same phone, whatever the case of its token")
	assert.Equal(t, fasthttp.StatusOK, put(appCall{token: token, body: device}))
	assert.Equal(t, fasthttp.StatusBadRequest, put(appCall{token: token, body: `{"token": "../x", "environment": "production"}`}))
	assert.Equal(t, 1, count())

	status, _, _ := e.do(auth(handleDeleteNotificationDevice), appCall{method: "DELETE", path: "/x", token: token})
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.Zero(t, count())

	require.Equal(t, fasthttp.StatusOK, put(appCall{token: token, body: device}))
	status, _, _ = e.do(auth(handleDeleteAppSession), appCall{method: "DELETE", path: "/x", token: token, params: map[string]string{"id": "current"}})
	require.Equal(t, fasthttp.StatusOK, status)
	assert.Zero(t, count(), "signing out silences the phone")
}

// The key goes in the setting next to it by mistake, and the error goes to the log.
func TestAPNsKeyStaysOutOfTheError(t *testing.T) {
	ko.Set("notification.apns.key_file", "-----BEGIN PRIVATE KEY-----\nMIGTAgEAMBMGByqGSM49")
	t.Cleanup(func() { ko.Delete("notification.apns.key_file") })
	_, err := loadAPNsConfig()
	require.Error(t, err)
	assert.NotContains(t, err.Error(), "MIGT")
}
