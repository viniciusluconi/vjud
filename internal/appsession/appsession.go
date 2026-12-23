// Package appsession keeps the sessions of the mobile app. They last longer than the web's, each phone has
// its own, and the agent can end any of them.
package appsession

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/appsession/models"
	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/jmoiron/sqlx"
	"github.com/knadh/go-i18n"
	"github.com/zerodha/logf"
)

const (
	// DefaultLifetime is how long a phone stays signed in without being used.
	DefaultLifetime = 30 * 24 * time.Hour

	// tokenPrefix tells the app's tokens apart from other bearer tokens, in code and in secret scanners.
	tokenPrefix = "vja_"
	tokenBytes  = 32
	// maxRenewAfter spares a write on every request.
	maxRenewAfter = time.Hour
	maxText       = 100
)

// ErrInvalid means the token is unknown, was ended or has expired.
var ErrInvalid = errors.New("invalid app session")

var (
	//go:embed queries.sql
	efs embed.FS
)

// Manager creates, checks and ends the app's sessions.
type Manager struct {
	q          queries
	lo         *logf.Logger
	i18n       *i18n.I18n
	lifetime   time.Duration
	renewAfter time.Duration
}

// Opts contains options for initializing the Manager.
type Opts struct {
	DB       *sqlx.DB
	Lo       *logf.Logger
	I18n     *i18n.I18n
	Lifetime time.Duration
}

type queries struct {
	Insert        *sqlx.Stmt `query:"insert-app-session"`
	GetByToken    *sqlx.Stmt `query:"get-app-session-by-token"`
	GetByUser     *sqlx.Stmt `query:"get-user-app-sessions"`
	Renew         *sqlx.Stmt `query:"renew-app-session"`
	Delete        *sqlx.Stmt `query:"delete-app-session"`
	DeleteByUser  *sqlx.Stmt `query:"delete-user-app-sessions"`
	DeleteExpired *sqlx.Stmt `query:"delete-expired-app-sessions"`
}

// New creates and returns a new instance of the Manager.
func New(opts Opts) (*Manager, error) {
	var q queries
	if err := dbutil.ScanSQLFile("queries.sql", &q, opts.DB, efs); err != nil {
		return nil, err
	}
	lifetime := opts.Lifetime
	if lifetime <= 0 {
		lifetime = DefaultLifetime
	}
	return &Manager{
		q:        q,
		lo:       opts.Lo,
		i18n:     opts.I18n,
		lifetime: lifetime,
		// A lifetime shorter than the interval would end while the phone is in use.
		renewAfter: min(maxRenewAfter, lifetime/2),
	}, nil
}

// Create signs a phone in and returns its token, which is not stored and cannot be read again.
func (m *Manager) Create(userID int, device models.Device) (string, models.Session, error) {
	var session models.Session
	raw := make([]byte, tokenBytes)
	if _, err := rand.Read(raw); err != nil {
		m.lo.Error("error generating app session token", "error", err)
		return "", session, m.generalError()
	}
	token := tokenPrefix + base64.RawURLEncoding.EncodeToString(raw)

	if _, err := m.q.DeleteExpired.Exec(); err != nil {
		m.lo.Error("error deleting expired app sessions", "error", err)
	}
	if err := m.q.Insert.Get(&session, userID, hashToken(token), clip(device.Platform), clip(device.Name), clip(device.Model),
		clip(device.AppVersion), time.Now().Add(m.lifetime)); err != nil {
		m.lo.Error("error creating app session", "user_id", userID, "error", err)
		return "", session, m.generalError()
	}
	session.Current = true
	return token, session, nil
}

// Validate returns the session of a token, and keeps it alive while it is used.
func (m *Manager) Validate(token string) (models.Session, error) {
	var session models.Session
	if err := m.q.GetByToken.Get(&session, hashToken(token)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return session, ErrInvalid
		}
		m.lo.Error("error fetching app session", "error", err)
		return session, err
	}
	if time.Since(session.LastUsedAt) > m.renewAfter {
		if _, err := m.q.Renew.Exec(session.ID, time.Now().Add(m.lifetime)); err != nil {
			m.lo.Error("error renewing app session", "session_id", session.ID, "error", err)
		}
	}
	return session, nil
}

// GetByUser returns the phones an agent is signed in on, the most recently used first.
func (m *Manager) GetByUser(userID int) ([]models.Session, error) {
	sessions := make([]models.Session, 0)
	if err := m.q.GetByUser.Select(&sessions, userID); err != nil {
		m.lo.Error("error fetching app sessions", "user_id", userID, "error", err)
		return nil, m.generalError()
	}
	return sessions, nil
}

// Delete ends one of the agent's sessions.
func (m *Manager) Delete(id, userID int) error {
	if err := m.q.Delete.Get(&id, id, userID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return envelope.NewError(envelope.NotFoundError, m.i18n.T("auth.invalidOrExpiredSession"), nil)
		}
		m.lo.Error("error deleting app session", "session_id", id, "user_id", userID, "error", err)
		return m.generalError()
	}
	return nil
}

// DeleteByUser ends all of the agent's sessions, such as when the password changes.
func (m *Manager) DeleteByUser(userID int) error {
	if _, err := m.q.DeleteByUser.Exec(userID); err != nil {
		m.lo.Error("error deleting app sessions of user", "user_id", userID, "error", err)
		return m.generalError()
	}
	return nil
}

func (m *Manager) generalError() error {
	return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
}

// DeleteUserSessions ends all of an agent's app sessions where there is no Manager, as in the command line.
func DeleteUserSessions(db *sqlx.DB, userID int) error {
	_, err := db.Exec(`DELETE FROM app_sessions WHERE user_id = $1`, userID)
	return err
}

// TokenFromHeader takes an app token out of an Authorization header, or returns an empty string when the
// header carries something else.
func TokenFromHeader(header string) string {
	scheme, token, ok := strings.Cut(strings.TrimSpace(header), " ")
	token = strings.TrimSpace(token)
	if !ok || !strings.EqualFold(scheme, "Bearer") || !strings.HasPrefix(token, tokenPrefix) {
		return ""
	}
	return token
}

// hashToken is what the database keeps. The token is random and long, so a plain hash is enough.
func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func clip(text string) string {
	runes := []rune(strings.TrimSpace(text))
	return string(runes[:min(len(runes), maxText)])
}
