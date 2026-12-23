package notifier

import (
	"encoding/hex"
	"strings"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/jmoiron/sqlx"
)

const maxDeviceToken = 200

type deviceQueries struct {
	List    *sqlx.Stmt `query:"get-notification-devices"`
	Release *sqlx.Stmt `query:"release-notification-device"`
	Upsert  *sqlx.Stmt `query:"upsert-notification-device"`
	Delete  *sqlx.Stmt `query:"delete-notification-device"`
	Forget  *sqlx.Stmt `query:"forget-notification-device"`
}

// NotificationDevice is a phone where the app is installed and signed in.
type NotificationDevice struct {
	ID          int    `db:"id" json:"-"`
	Token       string `db:"token" json:"token"`
	Environment string `db:"environment" json:"environment"`
}

type deviceStore interface {
	List(userID int) ([]NotificationDevice, error)
	Upsert(sessionID int, device NotificationDevice) error
	Delete(sessionID int) error
	Forget(device NotificationDevice) error
}

type sqlDeviceStore struct {
	db *sqlx.DB
	q  deviceQueries
}

func (s *sqlDeviceStore) List(userID int) ([]NotificationDevice, error) {
	var devices []NotificationDevice
	if err := s.q.List.Select(&devices, userID); err != nil {
		return nil, err
	}
	return devices, nil
}

func (s *sqlDeviceStore) Upsert(sessionID int, device NotificationDevice) error {
	tx, err := s.db.Beginx()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// The same phone may have been signed in before, by this agent or by another.
	if _, err := tx.Stmtx(s.q.Release).Exec(device.Token, sessionID); err != nil {
		return err
	}
	if _, err := tx.Stmtx(s.q.Upsert).Exec(sessionID, device.Token, device.Environment); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *sqlDeviceStore) Delete(sessionID int) error {
	_, err := s.q.Delete.Exec(sessionID)
	return err
}

// Forget deletes a phone that Apple no longer reaches, unless it has registered a new token meanwhile.
func (s *sqlDeviceStore) Forget(device NotificationDevice) error {
	_, err := s.q.Forget.Exec(device.ID, device.Token)
	return err
}

// DevicesEnabled tells whether this server can deliver notifications to phones.
func (m *PushManager) DevicesEnabled() bool {
	return m.apns != nil
}

// UpsertDevice registers the phone of an app session, replacing its previous token.
func (m *PushManager) UpsertDevice(sessionID int, device NotificationDevice) error {
	// The same token written in another way would be another phone.
	device.Token = strings.ToLower(device.Token)
	if !validDevice(device) {
		return envelope.NewError(envelope.InputError, m.i18n.T("globals.messages.badRequest"), nil)
	}
	if err := m.devices.Upsert(sessionID, device); err != nil {
		m.lo.Error("error saving notification device", "app_session_id", sessionID, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return nil
}

// DeleteDevice silences the phone of an app session.
func (m *PushManager) DeleteDevice(sessionID int) error {
	if err := m.devices.Delete(sessionID); err != nil {
		m.lo.Error("error deleting notification device", "app_session_id", sessionID, "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return nil
}

// validDevice checks the token too, since it becomes part of the address of the request to Apple.
func validDevice(device NotificationDevice) bool {
	if device.Token == "" || len(device.Token) > maxDeviceToken {
		return false
	}
	if _, err := hex.DecodeString(device.Token); err != nil {
		return false
	}
	return device.Environment == EnvironmentProduction || device.Environment == EnvironmentSandbox
}
