package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakePictures keeps the queue in the database and answers in WhatsApp's place.
type fakePictures struct {
	*linked.Manager
	verdict linked.Verdict
	pic     *linked.Picture
	err     error
	asked   []string // number and known picture
}

func (p *fakePictures) SendCheck(int, string) linked.Verdict { return p.verdict }

func (p *fakePictures) ProfilePicture(_ context.Context, _ int, phone, knownID string) (*linked.Picture, error) {
	p.asked = append(p.asked, phone+" "+knownID)
	return p.pic, p.err
}

func TestWhatsAppPictures(t *testing.T) {
	e := newWhatsAppTest(t)
	device, err := linked.New(t.Context(), e.db, e.lo)
	require.NoError(t, err)
	src := &fakePictures{Manager: device, verdict: linked.Verdict{Allowed: true}}
	const ana, bia = "554566661111", "554566662222"
	for _, from := range []string{ana, bia} {
		require.NoError(t, ingestWhatsAppMessage(t.Context(), e.App, e.inbox, e.message(from, whatsapp.ParsedMessage{Type: "text", Text: "Oi"})))
	}
	// Only these two: the fixtures' own contacts are not in question.
	e.db.MustExec(`UPDATE users SET avatar_url = '/uploads/office' WHERE type = 'contact' AND id NOT IN
		(SELECT contact_id FROM contact_channel_identities WHERE identifier IN ($1, $2))`, ana, bia)
	step := func() bool {
		t.Helper()
		asked, err := syncWhatsAppPicture(t.Context(), e.App, src, time.Now())
		require.NoError(t, err)
		return asked
	}
	avatar := func(phone string) (url string) {
		require.NoError(t, e.db.Get(&url, `SELECT COALESCE(u.avatar_url, '') FROM users u JOIN contact_channel_identities i ON i.contact_id = u.id WHERE i.identifier = $1`, phone))
		return url
	}
	files := func() (n int) {
		require.NoError(t, e.db.Get(&n, `SELECT COUNT(*) FROM media WHERE model_type = 'users' AND private`))
		return n
	}
	due := func() { e.db.MustExec(`UPDATE whatsapp_profile_pictures SET next_check_at = NOW()`) }
	var photo bytes.Buffer
	require.NoError(t, jpeg.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 640, 640)), nil))

	assert.False(t, step(), "no linked device")
	e.db.MustExec(`INSERT INTO whatsapp_linked_devices (inbox_id, jid) VALUES ($1, 'x')`, e.inbox)
	src.verdict = linked.Verdict{Code: linked.BlockAwaitingConfirmation}
	assert.False(t, step(), "the number is restricted")
	src.verdict = linked.Verdict{Allowed: true}

	// The latest conversation first, each contact once.
	src.pic = &linked.Picture{ID: "1", Data: photo.Bytes()}
	require.True(t, step())
	src.pic, src.err = nil, linked.ErrPictureHidden
	require.True(t, step())
	assert.False(t, step())
	assert.Equal(t, []string{bia + " ", ana + " "}, src.asked)
	first := avatar(bia)
	assert.Contains(t, first, uploadsPath)
	assert.Empty(t, avatar(ana))
	assert.Equal(t, 1, files())

	// Looked at again later: the same, another, and then hidden or none.
	again := func(pic *linked.Picture, err error) string {
		t.Helper()
		e.db.MustExec(`UPDATE whatsapp_profile_pictures SET next_check_at = CASE WHEN avatar_url = '' THEN NOW() + interval '1 day' ELSE NOW() END`)
		src.pic, src.err = pic, err
		require.True(t, step())
		return avatar(bia)
	}
	assert.Equal(t, first, again(nil, nil))
	assert.Equal(t, bia+" 1", src.asked[len(src.asked)-1])
	second := again(&linked.Picture{ID: "2", Data: photo.Bytes()}, nil)
	assert.NotEqual(t, first, second)
	assert.Equal(t, 1, files(), "the old one is gone")
	assert.Equal(t, second, again(nil, linked.ErrPictureHidden))
	assert.Empty(t, again(nil, linked.ErrNoPicture))
	assert.Zero(t, files())

	// A picture the office chose stays.
	e.db.MustExec(`UPDATE users SET avatar_url = '/uploads/office' WHERE type = 'contact'`)
	due()
	assert.False(t, step())
	e.db.MustExec(`UPDATE users SET avatar_url = NULL WHERE type = 'contact' AND id = (SELECT contact_id FROM contact_channel_identities WHERE identifier = $1)`, ana)

	// What fails is left for the next day, and does not hold the others.
	src.err = errors.New("no network")
	_, err = syncWhatsAppPicture(t.Context(), e.App, src, time.Now())
	require.Error(t, err)
	assert.False(t, step())

	// The day's limit.
	due()
	e.db.MustExec(`INSERT INTO users (type, first_name) SELECT 'contact', 'Limite' FROM generate_series(1, $1)`, picturesPerDay)
	e.db.MustExec(`INSERT INTO whatsapp_profile_pictures (contact_id, inbox_id, asked_at, next_check_at) SELECT id, $1, NOW(), NOW() FROM users WHERE first_name = 'Limite'`, e.inbox)
	assert.False(t, step())
}
