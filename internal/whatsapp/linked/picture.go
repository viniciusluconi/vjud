package linked

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

// Cloud API does not give the contacts' profile pictures. The linked device sees them, as WhatsApp Web does.

const pictureSchema = `
CREATE TABLE IF NOT EXISTS whatsapp_profile_pictures (
	contact_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
	inbox_id INT NOT NULL,
	picture_id TEXT NOT NULL DEFAULT '',
	-- The avatar that came from WhatsApp. Any other one was chosen by the office, and stays.
	avatar_url TEXT NOT NULL DEFAULT '',
	asked_at TIMESTAMPTZ NOT NULL,
	next_check_at TIMESTAMPTZ NOT NULL
);
`

const (
	maxPictureBytes = 5 << 20
	pictureTimeout  = 30 * time.Second
)

// ErrNoPicture means the contact has no profile picture, and ErrPictureHidden that they do not show it to the number.
var (
	ErrNoPicture     = errors.New("the contact has no profile picture")
	ErrPictureHidden = errors.New("the contact hides their profile picture")
	// ErrSlowDown means WhatsApp refused a request for going too fast.
	ErrSlowDown = errors.New("whatsapp asked to slow down")
)

// Picture is a contact's profile picture.
type Picture struct {
	ID   string
	Data []byte
}

// PictureContact is a contact whose picture is to be looked at.
type PictureContact struct {
	ID    int    `db:"contact_id"`
	Phone string `db:"phone"`
	// PictureID and AvatarURL are the picture taken from WhatsApp before.
	PictureID string `db:"picture_id"`
	AvatarURL string `db:"avatar_url"`
}

// PictureInboxes lists the enabled inboxes with a linked device.
func (m *Manager) PictureInboxes(ctx context.Context) ([]int, error) {
	var ids []int
	err := m.db.SelectContext(ctx, &ids, `SELECT d.inbox_id FROM whatsapp_linked_devices d JOIN inboxes i ON i.id = d.inbox_id
		WHERE i.enabled AND i.deleted_at IS NULL ORDER BY d.inbox_id`)
	return ids, err
}

// NextPictureContact picks the contact with the latest conversation whose picture was never looked at, then the ones due
// again. A contact with a picture chosen by the office is left out. ok is false when nobody is due.
func (m *Manager) NextPictureContact(ctx context.Context, inboxID int) (c PictureContact, ok bool, err error) {
	err = m.db.GetContext(ctx, &c, `
		SELECT c.contact_id, i.identifier AS phone, COALESCE(p.picture_id, '') AS picture_id, COALESCE(p.avatar_url, '') AS avatar_url
		FROM conversations c
		JOIN users u ON u.id = c.contact_id AND u.type = 'contact' AND u.deleted_at IS NULL
		JOIN LATERAL (SELECT identifier FROM contact_channel_identities i
			WHERE i.contact_id = c.contact_id AND i.channel = 'whatsapp' AND i.identifier ~ '^[0-9]{8,15}$' ORDER BY id LIMIT 1) i ON true
		LEFT JOIN whatsapp_profile_pictures p ON p.contact_id = c.contact_id
		WHERE c.inbox_id = $1 AND (p.contact_id IS NULL OR p.next_check_at <= NOW())
			AND COALESCE(u.avatar_url, '') IN ('', p.avatar_url)
		ORDER BY p.contact_id IS NOT NULL, c.last_message_at DESC NULLS LAST, c.id DESC LIMIT 1`, inboxID)
	if errors.Is(err, sql.ErrNoRows) {
		return c, false, nil
	}
	if err != nil {
		return c, false, fmt.Errorf("choosing the next profile picture: %w", err)
	}
	return c, true, nil
}

// PicturesAskedSince counts the contacts looked at since a moment.
func (m *Manager) PicturesAskedSince(ctx context.Context, inboxID int, since time.Time) (int, error) {
	var n int
	err := m.db.GetContext(ctx, &n, `SELECT COUNT(*) FROM whatsapp_profile_pictures WHERE inbox_id = $1 AND asked_at >= $2`, inboxID, since)
	return n, err
}

// RecordPicture notes what is known of a contact's picture and when to look at it again.
func (m *Manager) RecordPicture(inboxID int, c PictureContact, next time.Time) error {
	_, err := m.db.ExecContext(m.ctx, `INSERT INTO whatsapp_profile_pictures (contact_id, inbox_id, picture_id, avatar_url, asked_at, next_check_at)
		VALUES ($1, $2, $3, $4, NOW(), $5) ON CONFLICT (contact_id) DO UPDATE SET inbox_id = EXCLUDED.inbox_id, picture_id = EXCLUDED.picture_id,
			avatar_url = EXCLUDED.avatar_url, asked_at = EXCLUDED.asked_at, next_check_at = EXCLUDED.next_check_at`,
		c.ID, inboxID, c.PictureID, c.AvatarURL, next)
	return err
}

// ProfilePicture fetches a contact's picture. It is nil when it is still the one named knownID.
func (m *Manager) ProfilePicture(ctx context.Context, inboxID int, phone, knownID string) (*Picture, error) {
	s, err := m.readySession(inboxID)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, pictureTimeout)
	defer cancel()
	who := types.NewJID(normalizePhone(phone), types.DefaultUserServer)
	// The hidden ID when the device knows it. WhatsApp is not asked for the others: the number does too.
	if lid, err := s.client.Store.LIDs.GetLIDForPN(ctx, who); err == nil && !lid.IsEmpty() {
		who = lid
	}
	pic, err := s.profilePicture(ctx, who, knownID)
	if isRateLimit(err) {
		m.health.report(inboxID, SignalRateLimited, err.Error(), time.Time{})
		return nil, fmt.Errorf("%w: %w", ErrSlowDown, err)
	}
	return pic, err
}

func (s *session) profilePicture(ctx context.Context, who types.JID, knownID string) (*Picture, error) {
	info, err := s.picture(ctx, who, &whatsmeow.GetProfilePictureParams{ExistingID: knownID})
	switch {
	case errors.Is(err, whatsmeow.ErrProfilePictureNotSet):
		return nil, ErrNoPicture
	case errors.Is(err, whatsmeow.ErrProfilePictureUnauthorized):
		return nil, ErrPictureHidden
	case err != nil:
		return nil, fmt.Errorf("asking whatsapp for a profile picture: %w", err)
	case info == nil || info.ID == knownID:
		return nil, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, info.URL, nil)
	if err != nil {
		return nil, fmt.Errorf("downloading a profile picture: %w", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("downloading a profile picture: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("downloading a profile picture: status %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxPictureBytes+1))
	if err != nil {
		return nil, fmt.Errorf("downloading a profile picture: %w", err)
	}
	if len(data) > maxPictureBytes {
		return nil, errors.New("the profile picture is too large")
	}
	return &Picture{ID: info.ID, Data: data}, nil
}

// pictureChanged makes a known contact's picture due, when WhatsApp tells that it changed.
func (m *Manager) pictureChanged(e *events.Picture) {
	who := e.JID.ToNonAD()
	if who.Server == types.HiddenUserServer {
		number, err := m.container.LIDMap.GetPNForLID(m.ctx, who)
		if err != nil || number.IsEmpty() {
			return
		}
		who = number
	}
	if who.Server != types.DefaultUserServer {
		return
	}
	if _, err := m.db.ExecContext(m.ctx, `UPDATE whatsapp_profile_pictures p SET next_check_at = NOW() FROM contact_channel_identities i
		WHERE i.contact_id = p.contact_id AND i.channel = 'whatsapp' AND i.identifier = $1`, who.User); err != nil {
		m.lo.Error("error noting a changed whatsapp profile picture", "error", err)
	}
}
