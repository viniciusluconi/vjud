package notifier

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/golang-jwt/jwt/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/logf"
)

const (
	testDeviceToken = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
	testAPNsTopic   = "com.example.app"
)

func testAPNsKey(t *testing.T) ([]byte, *ecdsa.PublicKey) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	require.NoError(t, err)
	der, err := x509.MarshalPKCS8PrivateKey(key)
	require.NoError(t, err)
	return pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}), &key.PublicKey
}

type apnsRequest struct {
	path   string
	proto  int
	header http.Header
	body   string
}

// fakeAPNs stands in for Apple. answers are used in order, and the last one repeats.
type fakeAPNs struct {
	mu       sync.Mutex
	requests []apnsRequest
	answers  []string
	statuses []int
}

func (f *fakeAPNs) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	f.mu.Lock()
	defer f.mu.Unlock()
	index := min(len(f.requests), len(f.statuses)-1)
	f.requests = append(f.requests, apnsRequest{r.URL.Path, r.ProtoMajor, r.Header.Clone(), string(body)})
	w.WriteHeader(f.statuses[index])
	_, _ = io.WriteString(w, f.answers[index])
}

type fakeDeviceStore struct {
	devices []NotificationDevice
	deleted []int
}

func (s *fakeDeviceStore) List(int) ([]NotificationDevice, error) { return s.devices, nil }
func (s *fakeDeviceStore) Upsert(int, NotificationDevice) error   { return nil }
func (s *fakeDeviceStore) Delete(int) error                       { return nil }
func (s *fakeDeviceStore) DeleteByID(id int) error                { s.deleted = append(s.deleted, id); return nil }

func newAPNsTest(t *testing.T, apple *fakeAPNs) (*PushManager, *fakeDeviceStore, *ecdsa.PublicKey) {
	t.Helper()
	srv := httptest.NewUnstartedServer(apple)
	srv.EnableHTTP2 = true
	srv.StartTLS()
	t.Cleanup(srv.Close)
	key, public := testAPNsKey(t)
	client, err := newAPNsClient(APNsConfig{KeyID: "KEY1234567", TeamID: "TEAM123456", Topic: testAPNsTopic, Key: key}, testutil.NewI18n(t))
	require.NoError(t, err)
	client.client = srv.Client()
	client.hosts = map[string]string{EnvironmentProduction: srv.URL, EnvironmentSandbox: srv.URL}
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	devices := &fakeDeviceStore{devices: []NotificationDevice{{ID: 5, Token: testDeviceToken, Environment: EnvironmentProduction}}}
	return &PushManager{
		store:   &fakePushStore{},
		devices: devices,
		apns:    client,
		unread:  func(int) (int, error) { return 3, nil },
		checker: &replyDeliveryStub{},
		lo:      &lo,
	}, devices, public
}

func TestAPNsRequest(t *testing.T) {
	apple := &fakeAPNs{statuses: []int{http.StatusOK}, answers: []string{""}}
	m, devices, public := newAPNsTest(t, apple)
	delivery := pushDelivery{UserID: 7,
		Payload:   nmodels.PushPayload{Title: "2 novas intimações", Body: "Projudi (TJPR) · prazo mais próximo em 10/12/2099", Tag: "court_notice_/viajud/intimacoes/projudi", URL: "/viajud/intimacoes/projudi"},
		Reference: nmodels.NotificationReference{Type: nmodels.NotificationTypeCourtNotice}}
	require.NoError(t, m.deliver(t.Context(), delivery))
	require.NoError(t, m.deliver(t.Context(), delivery))
	require.Len(t, apple.requests, 2)
	assert.Empty(t, devices.deleted)

	r := apple.requests[0]
	assert.Equal(t, 2, r.proto, "Apple only answers over HTTP/2")
	assert.Equal(t, "/3/device/"+testDeviceToken, r.path)
	assert.Equal(t, testAPNsTopic, r.header.Get("apns-topic"))
	assert.Equal(t, "alert", r.header.Get("apns-push-type"))
	assert.LessOrEqual(t, len(r.header.Get("apns-collapse-id")), 64)
	assert.JSONEq(t, `{"aps": {"alert": {"title": "2 novas intimações", "body": "Projudi (TJPR) · prazo mais próximo em 10/12/2099"}, "sound": "default", "badge": 3}, "url": "/viajud/intimacoes/projudi"}`, r.body)

	raw := strings.TrimPrefix(r.header.Get("Authorization"), "bearer ")
	claims := jwt.MapClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(*jwt.Token) (any, error) { return public, nil }, jwt.WithValidMethods([]string{"ES256"}))
	require.NoError(t, err)
	assert.Equal(t, "KEY1234567", token.Header["kid"])
	assert.Equal(t, "TEAM123456", claims["iss"])
	assert.Equal(t, r.header.Get("Authorization"), apple.requests[1].header.Get("Authorization"), "Apple refuses a token renewed on every request")
}

// The lock screen must not say which case, who, or what was written.
func TestAPNsKeepsPrivateDataOffTheLockScreen(t *testing.T) {
	const caseNumber, party, content = "0001234-56.2024.8.16.0021", "Fulano de Tal", "Segue a minha senha"
	types := append([]nmodels.NotificationType{nmodels.NotificationTypeAutomation, nmodels.NotificationTypeSLAWarning, nmodels.NotificationTypeSLABreach, "something_new"}, nmodels.AgentNotificationTypes...)
	for _, nType := range types {
		if nType == nmodels.NotificationTypeCourtNotice {
			continue // Its text is made for locked screens: see TestNewNoticesNotifyOnce in internal/viajud.
		}
		t.Run(string(nType), func(t *testing.T) {
			apple := &fakeAPNs{statuses: []int{http.StatusOK}, answers: []string{""}}
			m, _, _ := newAPNsTest(t, apple)
			m.checker.(*replyDeliveryStub).allowed.Store(true)
			require.NoError(t, m.deliver(t.Context(), pushDelivery{UserID: 7,
				Payload:   nmodels.PushPayload{Title: party + " mencionou você em #" + caseNumber, Body: content, Tag: "t_" + caseNumber, URL: "/inboxes/assigned/conversation/1b4e28ba"},
				Reference: nmodels.NotificationReference{Type: nType, ConversationID: null.IntFrom(1)}}))
			require.Len(t, apple.requests, 1)
			for _, private := range []string{caseNumber, party, content} {
				assert.NotContains(t, apple.requests[0].body, private)
				for name := range apple.requests[0].header {
					assert.NotContains(t, apple.requests[0].header.Get(name), private)
				}
			}
			var payload apnsPayload
			require.NoError(t, json.Unmarshal([]byte(apple.requests[0].body), &payload))
			assert.NotEmpty(t, payload.APS.Alert.Title)
			assert.NotContains(t, payload.APS.Alert.Title, "notification.", "the text is missing from i18n")
			assert.NotContains(t, payload.APS.Alert.Title, "|")
			assert.Empty(t, payload.APS.Alert.Body)
		})
	}
}

func TestAPNsForgetsAPhoneThatIsGone(t *testing.T) {
	for name, tt := range map[string]struct {
		status int
		answer string
		gone   bool
	}{
		"app removed":     {http.StatusGone, `{"reason": "Unregistered"}`, true},
		"token not valid": {http.StatusBadRequest, `{"reason": "BadDeviceToken"}`, true},
		"another app":     {http.StatusBadRequest, `{"reason": "DeviceTokenNotForTopic"}`, true},
		"too many":        {http.StatusTooManyRequests, `{"reason": "TooManyRequests"}`, false},
		"apple is down":   {http.StatusServiceUnavailable, ``, false},
		"wrong key":       {http.StatusForbidden, `{"reason": "InvalidProviderToken"}`, false},
	} {
		t.Run(name, func(t *testing.T) {
			apple := &fakeAPNs{statuses: []int{tt.status}, answers: []string{tt.answer}}
			m, devices, _ := newAPNsTest(t, apple)
			require.NoError(t, m.deliver(t.Context(), pushDelivery{UserID: 7, Reference: nmodels.NotificationReference{Type: nmodels.NotificationTypeMention}}))
			assert.Equal(t, tt.gone, len(devices.deleted) == 1)
			assert.Len(t, apple.requests, 1, "a failure is not repeated")
		})
	}
}

func TestAPNsRenewsAnExpiredToken(t *testing.T) {
	apple := &fakeAPNs{statuses: []int{http.StatusForbidden, http.StatusOK}, answers: []string{`{"reason": "ExpiredProviderToken"}`, ""}}
	m, devices, _ := newAPNsTest(t, apple)
	require.NoError(t, m.deliver(t.Context(), pushDelivery{UserID: 7, Reference: nmodels.NotificationReference{Type: nmodels.NotificationTypeMention}}))
	require.Len(t, apple.requests, 2)
	assert.NotEqual(t, apple.requests[0].header.Get("Authorization"), apple.requests[1].header.Get("Authorization"))
	assert.Empty(t, devices.deleted)
}

func TestAPNsConfiguration(t *testing.T) {
	key, _ := testAPNsKey(t)
	i18n := testutil.NewI18n(t)
	client, err := newAPNsClient(APNsConfig{Topic: testAPNsTopic}, i18n)
	require.NoError(t, err)
	assert.Nil(t, client, "off without a key")
	for name, cfg := range map[string]APNsConfig{
		"no team":  {KeyID: "K", Topic: testAPNsTopic, Key: key},
		"no key":   {KeyID: "K", TeamID: "T", Topic: testAPNsTopic},
		"bad key":  {KeyID: "K", TeamID: "T", Topic: testAPNsTopic, Key: []byte("x")},
		"no topic": {KeyID: "K", TeamID: "T", Key: key},
	} {
		_, err := newAPNsClient(cfg, i18n)
		assert.Error(t, err, name)
	}
}

func TestPushIsOffWithoutAnyKey(t *testing.T) {
	m := &PushManager{queue: make(chan pushDelivery, 1)}
	assert.False(t, m.Send(1, nmodels.PushPayload{}, nmodels.NotificationReference{Type: nmodels.NotificationTypeMention}))
	m.apns = &apnsClient{}
	assert.True(t, m.Send(1, nmodels.PushPayload{}, nmodels.NotificationReference{Type: nmodels.NotificationTypeMention}), "a phone is enough")
}

func TestDeviceStore(t *testing.T) {
	db := testutil.NewDB(t, "notification_devices")
	var q deviceQueries
	require.NoError(t, dbutil.ScanSQLFile("queries.sql", &q, db, queriesFS))
	store := &sqlDeviceStore{db: db, q: q}
	addSession := func(email, hash string) (userID, sessionID int) {
		require.NoError(t, db.Get(&userID, `INSERT INTO users (type, email, first_name) VALUES ('agent', $1, 'Ana') RETURNING id`, email))
		require.NoError(t, db.Get(&sessionID, `INSERT INTO app_sessions (user_id, token_hash, platform, device_name, expires_at) VALUES ($1, $2, 'ios', 'iPhone', now() + INTERVAL '1 day') RETURNING id`, userID, hash))
		return
	}
	ana, anaSession := addSession("ana@example.com", "a")
	bruno, brunoSession := addSession("bruno@example.com", "b")
	list := func(userID int) []NotificationDevice {
		devices, err := store.List(userID)
		require.NoError(t, err)
		return devices
	}

	require.NoError(t, store.Upsert(anaSession, NotificationDevice{Token: "aa", Environment: EnvironmentProduction}))
	require.NoError(t, store.Upsert(anaSession, NotificationDevice{Token: "bb", Environment: EnvironmentSandbox}))
	require.Len(t, list(ana), 1, "a session has one phone, and Apple may change its token")
	assert.Equal(t, "bb", list(ana)[0].Token)

	// The same phone, now with another agent: the first one's notices must not reach it any more.
	require.NoError(t, store.Upsert(brunoSession, NotificationDevice{Token: "bb", Environment: EnvironmentProduction}))
	assert.Empty(t, list(ana))
	require.Len(t, list(bruno), 1)

	db.MustExec(`UPDATE app_sessions SET expires_at = now() - INTERVAL '1 second' WHERE id = $1`, brunoSession)
	assert.Empty(t, list(bruno), "an expired session is silent")
	db.MustExec(`DELETE FROM app_sessions WHERE id = $1`, brunoSession)
	var count int
	require.NoError(t, db.Get(&count, `SELECT COUNT(*) FROM notification_devices`))
	assert.Zero(t, count, "the phone goes with its session")
}

func TestValidDevice(t *testing.T) {
	assert.True(t, validDevice(NotificationDevice{Token: testDeviceToken, Environment: EnvironmentProduction}))
	for name, device := range map[string]NotificationDevice{
		"empty":       {Environment: EnvironmentProduction},
		"path":        {Token: "../../3/device/aa", Environment: EnvironmentProduction},
		"long":        {Token: strings.Repeat("ab", 150), Environment: EnvironmentProduction},
		"environment": {Token: testDeviceToken, Environment: "x"},
	} {
		assert.False(t, validDevice(device), name)
	}
}
