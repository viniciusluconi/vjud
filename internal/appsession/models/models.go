package models

import "time"

// Session is one phone signed in to the mobile app. The token itself is only on the phone.
type Session struct {
	ID          int       `db:"id" json:"id"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
	UserID      int       `db:"user_id" json:"-"`
	Platform    string    `db:"platform" json:"platform"`
	DeviceName  string    `db:"device_name" json:"device_name"`
	DeviceModel string    `db:"device_model" json:"device_model"`
	AppVersion  string    `db:"app_version" json:"app_version"`
	LastUsedAt  time.Time `db:"last_used_at" json:"last_used_at"`
	ExpiresAt   time.Time `db:"expires_at" json:"expires_at"`
	// Current marks the session of the phone that is asking.
	Current bool `db:"-" json:"current"`
}

// Device describes the phone, as the app sends it when signing in.
type Device struct {
	Platform   string `json:"platform"`
	Name       string `json:"device_name"`
	Model      string `json:"device_model"`
	AppVersion string `json:"app_version"`
}
