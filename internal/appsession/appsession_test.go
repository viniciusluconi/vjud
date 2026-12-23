package appsession

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/appsession/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/zerodha/logf"
)

func newTestManager(t *testing.T, name string, lifetime time.Duration) (*Manager, *sqlx.DB) {
	t.Helper()
	db := testutil.NewDB(t, "appsession_"+name)
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t), Lifetime: lifetime})
	require.NoError(t, err)
	return m, db
}

func addAgent(t *testing.T, db *sqlx.DB, email string) int {
	t.Helper()
	var id int
	require.NoError(t, db.Get(&id, `INSERT INTO users (type, email, first_name) VALUES ('agent', $1, 'Ana') RETURNING id`, email))
	return id
}

func TestSessionLifecycle(t *testing.T) {
	m, db := newTestManager(t, "lifecycle", 0)
	ana, bruno := addAgent(t, db, "ana@example.com"), addAgent(t, db, "bruno@example.com")

	token, session, err := m.Create(ana, models.Device{Platform: "ios", Name: " iPhone da Ana ", Model: "iPhone 17", AppVersion: "1.0.0"})
	require.NoError(t, err)
	assert.True(t, strings.HasPrefix(token, tokenPrefix))
	assert.Equal(t, "iPhone da Ana", session.DeviceName)
	assert.WithinDuration(t, time.Now().Add(DefaultLifetime), session.ExpiresAt, time.Minute)

	var stored string
	require.NoError(t, db.Get(&stored, `SELECT row_to_json(s)::TEXT FROM app_sessions s`))
	assert.NotContains(t, stored, token, "the database never sees the token")

	got, err := m.Validate(token)
	require.NoError(t, err)
	assert.Equal(t, ana, got.UserID)

	other, _, err := m.Create(bruno, models.Device{Platform: "ios", Name: "iPhone"})
	require.NoError(t, err)
	assert.NotEqual(t, token, other)

	// Nobody ends the session of someone else.
	err = m.Delete(session.ID, bruno)
	var envErr envelope.Error
	require.True(t, errors.As(err, &envErr))
	assert.Equal(t, envelope.NotFoundError, envErr.ErrorType)
	_, err = m.Validate(token)
	require.NoError(t, err)

	require.NoError(t, m.Delete(session.ID, ana))
	_, err = m.Validate(token)
	require.ErrorIs(t, err, ErrInvalid)

	require.NoError(t, m.DeleteByUser(bruno))
	_, err = m.Validate(other)
	require.ErrorIs(t, err, ErrInvalid)
}

func TestSessionExpiresWhenUnusedAndRenewsWhenUsed(t *testing.T) {
	m, db := newTestManager(t, "expiry", 48*time.Hour)
	ana := addAgent(t, db, "ana@example.com")
	token, session, err := m.Create(ana, models.Device{Platform: "ios", Name: "iPhone"})
	require.NoError(t, err)

	db.MustExec(`UPDATE app_sessions SET last_used_at = now() - INTERVAL '2 hours', expires_at = now() + INTERVAL '1 minute'`)
	_, err = m.Validate(token)
	require.NoError(t, err)
	sessions, err := m.GetByUser(ana)
	require.NoError(t, err)
	require.Len(t, sessions, 1)
	assert.WithinDuration(t, time.Now().Add(48*time.Hour), sessions[0].ExpiresAt, time.Minute)
	assert.WithinDuration(t, time.Now(), sessions[0].LastUsedAt, time.Minute)

	db.MustExec(`UPDATE app_sessions SET expires_at = now() - INTERVAL '1 second' WHERE id = $1`, session.ID)
	_, err = m.Validate(token)
	require.ErrorIs(t, err, ErrInvalid)
	sessions, err = m.GetByUser(ana)
	require.NoError(t, err)
	assert.Empty(t, sessions)

	// Signing in clears what has expired.
	_, _, err = m.Create(ana, models.Device{Platform: "ios", Name: strings.Repeat("á", 300)})
	require.NoError(t, err)
	var count, length int
	require.NoError(t, db.Get(&count, `SELECT COUNT(*) FROM app_sessions`))
	require.NoError(t, db.Get(&length, `SELECT LENGTH(device_name) FROM app_sessions`))
	assert.Equal(t, 1, count)
	assert.Equal(t, maxText, length)
}

func TestShortLifetimeIsRenewedWhileInUse(t *testing.T) {
	m, db := newTestManager(t, "short", 30*time.Minute)
	token, _, err := m.Create(addAgent(t, db, "ana@example.com"), models.Device{Platform: "ios", Name: "iPhone"})
	require.NoError(t, err)

	db.MustExec(`UPDATE app_sessions SET last_used_at = now() - INTERVAL '20 minutes', expires_at = now() + INTERVAL '10 minutes'`)
	_, err = m.Validate(token)
	require.NoError(t, err)
	var expiresAt time.Time
	require.NoError(t, db.Get(&expiresAt, `SELECT expires_at FROM app_sessions`))
	assert.WithinDuration(t, time.Now().Add(30*time.Minute), expiresAt, time.Minute)
}

func TestTokenFromHeader(t *testing.T) {
	for header, want := range map[string]string{
		"Bearer vja_abc":   "vja_abc",
		"bearer  vja_abc ": "vja_abc",
		"Bearer abc":       "",
		"token key:secret": "",
		"Basic vja_abc":    "",
		"vja_abc":          "",
		"":                 "",
	} {
		assert.Equal(t, want, TokenFromHeader(header), "%q", header)
	}
}
