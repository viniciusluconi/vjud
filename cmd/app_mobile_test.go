package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"maps"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	activitylog "github.com/abhinavxd/libredesk/internal/activity_log"
	"github.com/abhinavxd/libredesk/internal/appsession"
	auth_ "github.com/abhinavxd/libredesk/internal/auth"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/authz"
	"github.com/abhinavxd/libredesk/internal/conversation"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/helpcenter"
	notifier "github.com/abhinavxd/libredesk/internal/notification"
	"github.com/abhinavxd/libredesk/internal/setting"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/abhinavxd/libredesk/internal/user"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/alicebob/miniredis/v2"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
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
	app.setting, err = setting.New(setting.Opts{DB: db, Lo: app.lo, EncryptionKey: strings.Repeat("0", 32)})
	require.NoError(t, err)
	app.pushNotification, err = notifier.NewPushManager(notifier.PushManagerOpts{DB: db, Settings: app.setting, Lo: app.lo, I18n: app.i18n, QueueSize: 1})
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

func TestAppInfo(t *testing.T) {
	e := newAppTest(t, "info")
	status, data, _ := e.do(handleGetAppInfo, appCall{method: "GET", path: "/api/v1/app/info"})
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.JSONEq(t, `{"session": true, "oidc": true, "push": false, "last_messages": true}`, string(data))
}

var receivedMessage = cmodels.Message{Type: cmodels.MessageIncoming, Status: cmodels.MessageStatusReceived, SenderType: cmodels.SenderTypeContact}

// lastMessagesTest is Ana's phone asking for the last messages of the conversations in her list.
type lastMessagesTest struct {
	*appTest
	routes                                     *fastglue.Fastglue
	token                                      string
	colleague, contact, inbox, team, otherTeam int
}

func newLastMessagesTest(t *testing.T, name string) *lastMessagesTest {
	t.Helper()
	e := &lastMessagesTest{appTest: newAppTest(t, "last_messages_"+name)}
	var err error
	e.authz, err = authz.NewEnforcer(e.lo, e.i18n)
	require.NoError(t, err)
	e.conversation, err = conversation.New(
		nil /** wsHub **/, e.i18n, nil /** slaStore **/, nil, /** statusStore **/
		nil /** priorityStore **/, nil /** inboxStore **/, nil, /** userStore **/
		nil /** teamStore **/, nil /** mediaStore **/, e.setting,
		nil /** csatStore **/, nil /** automation **/, nil, /** template **/
		nil /** webhook **/, nil /** dispatcher **/, conversation.Opts{DB: e.db, Lo: e.lo},
	)
	require.NoError(t, err)
	for id, row := range map[*int]string{
		&e.colleague: `users (type, first_name, last_name) VALUES ('agent', 'Bia', '')`,
		&e.contact:   `users (type, first_name, last_name) VALUES ('contact', 'Caio', '')`,
		&e.inbox:     `inboxes (channel, name) VALUES ('whatsapp', 'WhatsApp')`,
		&e.team:      `teams (name, conversation_assignment_type) VALUES ('Cível', 'Manual')`,
		&e.otherTeam: `teams (name, conversation_assignment_type) VALUES ('Cobrança', 'Manual')`,
	} {
		require.NoError(t, e.db.Get(id, `INSERT INTO `+row+` RETURNING id`))
	}
	e.db.MustExec(`INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)`, e.team, e.agent)
	e.db.MustExec(`WITH role AS (INSERT INTO roles (name) VALUES ('Teste') RETURNING id) INSERT INTO user_roles (role_id, user_id) SELECT id, $1 FROM role`, e.agent)
	e.routes = fastglue.New()
	e.routes.SetContext(e.App)
	initAppHandlers(e.routes)
	e.token = e.signIn("iPhone")
	return e
}

// allow replaces Ana's permissions.
func (e *lastMessagesTest) allow(permissions ...string) {
	e.db.MustExec(`UPDATE roles SET permissions = $1 WHERE name = 'Teste'`, pq.Array(permissions))
	e.user.InvalidateAgentCache(e.agent)
}

// chat starts a conversation assigned to an agent and to a team, or to nobody when they are 0.
func (e *lastMessagesTest) chat(agent, team int) (id string) {
	e.t.Helper()
	require.NoError(e.t, e.db.Get(&id, `INSERT INTO conversations (contact_id, inbox_id, status_id, assigned_user_id, assigned_team_id, contact_last_seen_at)
		VALUES ($1, $2, (SELECT id FROM conversation_statuses WHERE name = 'Open'), NULLIF($3, 0), NULLIF($4, 0), NULL) RETURNING uuid`, e.contact, e.inbox, agent, team))
	return id
}

// write puts a message in a conversation, as its last one.
func (e *lastMessagesTest) write(chat string, m cmodels.Message) cmodels.Message {
	e.t.Helper()
	m.SenderID = e.agent
	if m.SenderType == cmodels.SenderTypeContact {
		m.SenderID = e.contact
	}
	if m.Meta == nil {
		m.Meta = json.RawMessage(`{}`)
	}
	require.NoError(e.t, e.db.QueryRow(`INSERT INTO conversation_messages (conversation_id, type, status, private, sender_id, sender_type, meta)
		SELECT id, $2, $3, $4, $5, $6, $7 FROM conversations WHERE uuid = $1 RETURNING id, uuid, created_at`,
		chat, m.Type, m.Status, m.Private, m.SenderID, m.SenderType, m.Meta).Scan(&m.ID, &m.UUID, &m.CreatedAt))
	require.NoError(e.t, e.conversation.UpdateConversationLastMessage(0, chat, "", m.SenderType, m.Type, m.Private, m.CreatedAt, m.SenderID))
	return m
}

// ask returns what the server says of each conversation. It goes through the router, which checks the permission.
func (e *lastMessagesTest) ask(chats ...string) (int, map[string]json.RawMessage) {
	e.t.Helper()
	status, data, ctx := e.do(func(r *fastglue.Request) error { e.routes.Handler()(r.RequestCtx); return nil },
		appCall{method: "GET", path: "/api/v1/app/last-messages?uuids=" + strings.Join(chats, ","), token: e.token})
	if status == fasthttp.StatusBadRequest {
		assert.JSONEq(e.t, `{"status": "error", "message": "Bad request", "data": null, "error_type": "InputException"}`, string(ctx.Response.Body()))
	}
	if status != fasthttp.StatusOK {
		return status, nil
	}
	var list []json.RawMessage
	require.NoError(e.t, json.Unmarshal(data, &list))
	answer := map[string]json.RawMessage{}
	for _, item := range list {
		var message conversation.LastMessage
		require.NoError(e.t, json.Unmarshal(item, &message))
		answer[message.ConversationUUID] = item
	}
	require.Len(e.t, answer, len(list), "one for each conversation")
	return status, answer
}

func TestAppLastMessages(t *testing.T) {
	e := newLastMessagesTest(t, "kinds")
	e.allow("messages:read", "conversations:read", "conversations:read_all")

	// check compares the whole answer, so a field cannot come or go unnoticed.
	check := func(name, chat string, m cmodels.Message, details map[string]any) {
		t.Helper()
		want := map[string]any{
			"conversation_uuid": chat, "uuid": m.UUID, "type": m.Type, "private": m.Private, "status": m.Status, "provider_status": "",
			"sender_id": m.SenderID, "sender_type": m.SenderType, "content_type": "", "file_name": "", "files": 0,
			"created_at": m.CreatedAt, "contact_last_seen_at": nil,
		}
		maps.Copy(want, details)
		wantJSON, err := json.Marshal(want)
		require.NoError(t, err)
		status, got := e.ask(chat)
		require.Equal(t, fasthttp.StatusOK, status, name)
		assert.JSONEq(t, string(wantJSON), string(got[chat]), name)
	}

	sent := cmodels.Message{Type: cmodels.MessageOutgoing, Status: cmodels.MessageStatusSent, SenderType: cmodels.SenderTypeAgent}
	note, activity, failed, delivered := sent, sent, sent, sent
	note.Private = true
	activity.Type, activity.Private = cmodels.MessageActivity, true
	failed.Status, failed.Meta = cmodels.MessageStatusFailed, json.RawMessage(`{"provider_status": "failed"}`)
	delivered.Meta = json.RawMessage(`{"provider_status": "delivered"}`)
	for name, tc := range map[string]struct {
		message  cmodels.Message
		provider string
	}{
		"received":  {receivedMessage, ""},
		"sent":      {sent, ""},
		"note":      {note, ""},
		"failed":    {failed, "failed"},
		"delivered": {delivered, "delivered"},
	} {
		chat := e.chat(0, 0)
		e.write(chat, receivedMessage)
		check(name, chat, e.write(chat, tc.message), map[string]any{"provider_status": tc.provider})
	}

	// What the team does with a conversation shows in the list only while nothing was written in it.
	chat := e.chat(0, 0)
	check("activity alone", chat, e.write(chat, activity), nil)
	m := e.write(chat, receivedMessage)
	e.write(chat, activity)
	check("activity after a message", chat, m, nil)

	chat = e.chat(0, 0)
	m = e.write(chat, receivedMessage)
	for _, file := range [][3]string{
		{"assinatura.png", "image/png", "inline"}, // in the body of an email
		{"contrato.pdf", "application/pdf", "attachment"},
		{"anexo.jpg", "image/jpeg", "attachment"},
	} {
		e.db.MustExec(`INSERT INTO media (store, model_type, model_id, filename, content_type, disposition) VALUES ('fs', 'messages', $1, $2, $3, $4)`, m.ID, file[0], file[1], file[2])
	}
	check("files", chat, m, map[string]any{"content_type": "application/pdf", "file_name": "contrato.pdf", "files": 2})

	var seen time.Time
	require.NoError(t, e.db.Get(&seen, `UPDATE conversations SET contact_last_seen_at = now() WHERE uuid = $1 RETURNING contact_last_seen_at`, chat))
	check("read in the live chat", chat, e.write(chat, sent), map[string]any{"contact_last_seen_at": seen})
}

func TestAppLastMessagesAccess(t *testing.T) {
	e := newLastMessagesTest(t, "access")
	chats := map[string]string{
		"own":        e.chat(e.agent, 0),
		"team":       e.chat(0, e.team),
		"colleague":  e.chat(e.colleague, e.team),
		"other team": e.chat(0, e.otherTeam),
		"unassigned": e.chat(0, 0),
	}
	all := slices.Collect(maps.Values(chats))
	for _, chat := range all {
		e.write(chat, receivedMessage)
	}
	empty, unknown := e.chat(e.agent, 0), uuid.NewString()

	for scope, want := range map[string][]string{
		"conversations:read_assigned":   {"own"},
		"conversations:read_team_inbox": {"team"},
		"conversations:read_team_all":   {"team", "colleague"},
		"conversations:read_unassigned": {"unassigned"},
		"conversations:read_all":        {"own", "team", "colleague", "other team", "unassigned"},
		"conversations:write":           nil,
	} {
		e.allow("messages:read", "conversations:read", scope)
		agent, err := e.user.GetAgent(e.agent, "")
		require.NoError(t, err)
		status, got := e.ask(append(all, empty, unknown)...)
		require.Equal(t, fasthttp.StatusOK, status, scope)
		assert.Len(t, got, len(want), scope)
		for name, chat := range chats {
			assert.Equal(t, slices.Contains(want, name), got[chat] != nil, "%s, %s", scope, name)
			_, err := enforceConversationAccess(e.App, chat, agent)
			assert.Equal(t, err == nil, got[chat] != nil, "%s, %s: the same as opening it", scope, name)
		}

		status, data, _ := e.do(func(r *fastglue.Request) error {
			r.RequestCtx.SetUserValue("user", amodels.User{ID: e.agent})
			return handleGetAllConversations(r)
		}, appCall{method: "GET", path: "/api/v1/conversations/all?unread=true"})
		if want == nil {
			assert.Equal(t, fasthttp.StatusForbidden, status, scope)
			continue
		}
		require.Equal(t, fasthttp.StatusOK, status, scope)
		var list struct {
			Results []struct {
				UUID string `json:"uuid"`
			} `json:"results"`
		}
		require.NoError(t, json.Unmarshal(data, &list))
		var names []string
		for name, chat := range chats {
			if slices.ContainsFunc(list.Results, func(row struct {
				UUID string `json:"uuid"`
			}) bool {
				return row.UUID == chat
			}) {
				names = append(names, name)
			}
		}
		assert.ElementsMatch(t, want, names, "%s: the list has the same ones", scope)
		assert.Len(t, list.Results, len(want), scope)
	}

	e.allow("conversations:read", "conversations:read_all")
	status, _ := e.ask(all...)
	assert.Equal(t, fasthttp.StatusForbidden, status, "it says what is in the messages")
	e.token = ""
	status, _ = e.ask(all...)
	assert.Equal(t, fasthttp.StatusUnauthorized, status)
}

func TestAppLastMessagesLimits(t *testing.T) {
	e := newLastMessagesTest(t, "limits")
	e.allow("messages:read", "conversations:read", "conversations:read_all")
	chat := e.chat(0, 0)
	e.write(chat, receivedMessage)

	many := []string{chat}
	for len(many) < maxLastMessages {
		many = append(many, uuid.NewString())
	}
	status, got := e.ask(many...)
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.Len(t, got, 1)
	status, got = e.ask(chat, strings.ToUpper(chat), "urn:uuid:"+chat)
	assert.Equal(t, fasthttp.StatusOK, status)
	assert.Len(t, got, 1, "the same one, however it is written")

	for name, chats := range map[string][]string{
		"none":     nil,
		"too many": append(many, chat),
		"invalid":  {chat, "1"},
		"empty":    {chat, ""},
	} {
		status, _ = e.ask(chats...)
		assert.Equal(t, fasthttp.StatusBadRequest, status, name)
	}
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
