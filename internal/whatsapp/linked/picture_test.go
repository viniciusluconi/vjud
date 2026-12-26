package linked

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

func TestProfilePicture(t *testing.T) {
	_, s := newTestManager(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/ana.jpg" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		_, _ = w.Write([]byte("jpeg"))
	}))
	t.Cleanup(server.Close)
	who := types.NewJID(testPhone, types.DefaultUserServer)
	var info *types.ProfilePictureInfo
	var answer error
	s.picture = func(_ context.Context, jid types.JID, params *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
		assert.Equal(t, who, jid)
		assert.Equal(t, "10", params.ExistingID)
		return info, answer
	}
	get := func() (*Picture, error) { return s.profilePicture(t.Context(), who, "10") }

	pic, err := get()
	require.NoError(t, err)
	assert.Nil(t, pic, "it did not change")
	info = &types.ProfilePictureInfo{ID: "11", URL: server.URL + "/ana.jpg"}
	pic, err = get()
	require.NoError(t, err)
	assert.Equal(t, &Picture{ID: "11", Data: []byte("jpeg")}, pic)
	info = &types.ProfilePictureInfo{ID: "12", URL: server.URL + "/expired"}
	_, err = get()
	require.Error(t, err)
	info, answer = nil, whatsmeow.ErrProfilePictureNotSet
	_, err = get()
	require.ErrorIs(t, err, ErrNoPicture)
	answer = whatsmeow.ErrProfilePictureUnauthorized
	_, err = get()
	require.ErrorIs(t, err, ErrPictureHidden)
}

// WhatsApp tells when someone changes their picture, by number or by hidden ID.
func TestPictureChanged(t *testing.T) {
	m, s := newTestManager(t)
	var contact int
	require.NoError(t, m.db.Get(&contact, `INSERT INTO users (type, first_name) VALUES ('contact', 'Ana') RETURNING id`))
	m.db.MustExec(`INSERT INTO contact_channel_identities (contact_id, channel, identifier) VALUES ($1, 'whatsapp', $2)`, contact, testPhone)
	number, lid := types.NewJID(testPhone, types.DefaultUserServer), types.NewJID("77001", types.HiddenUserServer)
	require.NoError(t, m.container.LIDMap.PutLIDMapping(t.Context(), lid, number))
	due := func() (n int) {
		require.NoError(t, m.db.Get(&n, `SELECT COUNT(*) FROM whatsapp_profile_pictures WHERE next_check_at <= NOW()`))
		return n
	}
	for who, want := range map[types.JID]int{number: 1, lid: 1, types.NewJID("77002", types.HiddenUserServer): 0, types.NewJID("1-2", types.GroupServer): 0} {
		m.db.MustExec(`DELETE FROM whatsapp_profile_pictures`)
		m.db.MustExec(`INSERT INTO whatsapp_profile_pictures (contact_id, inbox_id, asked_at, next_check_at) VALUES ($1, 1, NOW(), NOW() + interval '9 days')`, contact)
		m.handleEvent(1, s, &events.Picture{JID: who})
		assert.Equal(t, want, due(), who.String())
	}
}
