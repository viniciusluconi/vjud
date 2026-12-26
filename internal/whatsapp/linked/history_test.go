package linked

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/proto/waHistorySync"
	"go.mau.fi/whatsmeow/proto/waMmsRetry"
	"go.mau.fi/whatsmeow/proto/waWeb"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"go.mau.fi/whatsmeow/util/gcmutil"
	"go.mau.fi/whatsmeow/util/hkdfutil"
	"google.golang.org/protobuf/proto"
)

// fakePhone answers through the event handler, as WhatsApp would.
type fakePhone struct {
	*whatsmeow.Client
	answer  func(req *waE2E.PeerDataOperationRequestMessage_HistorySyncOnDemandRequest)
	blob    *waHistorySync.HistorySync
	files   map[string][]byte // by path
	upload  func(info *types.MessageInfo, key []byte)
	uploads int
	lookups int
}

func (p *fakePhone) GetUserInfo(_ context.Context, jids []types.JID) (map[types.JID]types.UserInfo, error) {
	p.lookups++
	if jids[0].User != testPhone {
		return nil, nil
	}
	lid := types.NewJID("77001", types.HiddenUserServer)
	return map[types.JID]types.UserInfo{jids[0]: {LID: lid}}, p.Store.LIDs.PutLIDMapping(context.Background(), lid, jids[0])
}

func (p *fakePhone) SendPeerMessage(_ context.Context, msg *waE2E.Message) (whatsmeow.SendResponse, error) {
	if p.answer != nil {
		p.answer(msg.GetProtocolMessage().GetPeerDataOperationRequestMessage().GetHistorySyncOnDemandRequest())
	}
	return whatsmeow.SendResponse{}, nil
}

func (p *fakePhone) DownloadHistorySync(context.Context, *waE2E.HistorySyncNotification, bool) (*waHistorySync.HistorySync, error) {
	return p.blob, nil
}

func (p *fakePhone) DownloadMediaWithPath(_ context.Context, path string, _, _, _ []byte, _ whatsmeow.MediaType, _ string, _ bool) ([]byte, error) {
	switch data, ok := p.files[path]; {
	case path == "/busy":
		return nil, whatsmeow.DownloadHTTPError{Response: &http.Response{StatusCode: http.StatusTooManyRequests}}
	case ok:
		return data, nil
	}
	return nil, whatsmeow.ErrMediaDownloadFailedWith410
}

func (p *fakePhone) SendMediaRetryReceipt(_ context.Context, info *types.MessageInfo, key []byte) error {
	p.uploads++
	if p.upload != nil {
		p.upload(info, key)
	}
	return nil
}

func newFakePhone(t *testing.T) (*Manager, *session, *fakePhone) {
	t.Helper()
	m, s := newTestManager(t)
	s.client.Store.ID = &types.JID{User: "5545988880000", Device: 5, Server: types.DefaultUserServer}
	p := &fakePhone{Client: s.client, files: map[string][]byte{}}
	s.phone = p
	history, media := historyAnswerWait, mediaAnswerWait
	historyAnswerWait, mediaAnswerWait = 100*time.Millisecond, 100*time.Millisecond
	t.Cleanup(func() { historyAnswerWait, mediaAnswerWait = history, media })
	return m, s, p
}

func historyNotice(kind waE2E.HistorySyncType, fromMe bool) *events.Message {
	return &events.Message{
		Info:    types.MessageInfo{MessageSource: types.MessageSource{IsFromMe: fromMe}},
		Message: &waE2E.Message{ProtocolMessage: &waE2E.ProtocolMessage{HistorySyncNotification: &waE2E.HistorySyncNotification{SyncType: kind.Enum()}}},
	}
}

func TestRequestHistory(t *testing.T) {
	m, s, p := newFakePhone(t)
	at := time.Unix(1790000000, 0)
	last := &types.MessageInfo{MessageSource: types.MessageSource{Chat: types.NewJID(testPhone, types.DefaultUserServer), IsFromMe: true}, ID: "3EB0AA", Timestamp: at}

	// Only the account's own phone answers, and only what was asked.
	m.handleEvent(1, s, historyNotice(waE2E.HistorySyncType_ON_DEMAND, false))
	m.handleEvent(1, s, historyNotice(waE2E.HistorySyncType_RECENT, true))
	assert.Empty(t, s.history)
	_, err := s.requestHistory(t.Context(), last)
	require.ErrorIs(t, err, ErrPhoneSilent)

	message := func(id string, msg *waE2E.Message) *waHistorySync.HistorySyncMsg {
		return &waHistorySync.HistorySyncMsg{Message: &waWeb.WebMessageInfo{
			Key: &waCommon.MessageKey{ID: proto.String(id), FromMe: proto.Bool(id == "ME")}, Message: msg, MessageTimestamp: proto.Uint64(1789990000)}}
	}
	document := &waE2E.DocumentMessage{FileName: proto.String("laudo.pdf"), Mimetype: proto.String("application/pdf"), Caption: proto.String("o laudo"), FileLength: proto.Uint64(9)}
	p.blob = &waHistorySync.HistorySync{Conversations: []*waHistorySync.Conversation{{
		ID:                       proto.String(testPhone + "@s.whatsapp.net"),
		EndOfHistoryTransferType: waHistorySync.Conversation_COMPLETE_AND_NO_MORE_MESSAGE_REMAIN_ON_PRIMARY.Enum(),
		Messages: []*waHistorySync.HistorySyncMsg{
			message("TEXT", &waE2E.Message{Conversation: proto.String("oi")}),
			message("ME", &waE2E.Message{DocumentWithCaptionMessage: &waE2E.FutureProofMessage{Message: &waE2E.Message{DocumentMessage: document}}}),
			message("ONCE", &waE2E.Message{ViewOnceMessage: &waE2E.FutureProofMessage{Message: &waE2E.Message{ImageMessage: &waE2E.ImageMessage{}}}}),
		},
	}}}
	p.answer = func(req *waE2E.PeerDataOperationRequestMessage_HistorySyncOnDemandRequest) {
		assert.Equal(t, testPhone+"@s.whatsapp.net", req.GetChatJID())
		assert.Equal(t, "3EB0AA", req.GetOldestMsgID())
		assert.True(t, req.GetOldestMsgFromMe())
		assert.Equal(t, at.Unix(), req.GetOldestMsgTimestampMS())
		m.handleEvent(1, s, historyNotice(waE2E.HistorySyncType_ON_DEMAND, true))
	}
	page, err := s.requestHistory(t.Context(), last)
	require.NoError(t, err)
	assert.True(t, page.End)
	require.Len(t, page.Messages, 3)
	assert.Nil(t, page.Messages[0].File)
	assert.Nil(t, page.Messages[2].File, "a view-once file is not for linked devices")
	f := page.Messages[1].File
	require.NotNil(t, f)
	assert.Equal(t, []any{"document", "laudo.pdf", "application/pdf", "o laudo", int64(9)}, []any{f.Type, f.FileName, f.MIMEType, f.Caption, f.Size})
}

// The phone files chats under the contact's hidden ID, looked up once.
func TestHiddenID(t *testing.T) {
	m, s, p := newFakePhone(t)
	s.client.Store.LIDs = m.container.LIDMap
	for range 2 {
		id, err := s.hiddenID(t.Context(), testPhone)
		require.NoError(t, err)
		assert.Equal(t, "77001@lid", id.String())
	}
	assert.Equal(t, 1, p.lookups)
	_, err := s.hiddenID(t.Context(), "5545000000000")
	require.ErrorIs(t, err, ErrNotOnWhatsApp)
}

func TestDownloadHistoryFile(t *testing.T) {
	m, s, p := newFakePhone(t)
	key := []byte("0123456789abcdef0123456789abcdef")
	file := func(path string) *HistoryFile {
		return &HistoryFile{Type: "image", info: types.MessageInfo{ID: "3EB0BB"}, msg: &waE2E.ImageMessage{DirectPath: proto.String(path), MediaKey: key}}
	}
	reply := func(result waMmsRetry.MediaRetryNotification_ResultType, path string) func(*types.MessageInfo, []byte) {
		return func(info *types.MessageInfo, key []byte) {
			plain, err := proto.Marshal(&waMmsRetry.MediaRetryNotification{StanzaID: proto.String(info.ID), DirectPath: proto.String(path), Result: result.Enum()})
			require.NoError(t, err)
			iv := []byte("123456789012")
			sealed, err := gcmutil.Encrypt(hkdfutil.SHA256(key, nil, []byte("WhatsApp Media Retry Notification"), 32), iv, plain, []byte(info.ID))
			require.NoError(t, err)
			m.handleEvent(1, s, &events.MediaRetry{MessageID: "ANOTHER"})
			m.handleEvent(1, s, &events.MediaRetry{MessageID: info.ID, Ciphertext: sealed, IV: iv})
		}
	}

	p.files["/kept"], p.files["/again"] = []byte("kept"), []byte("again")
	data, err := s.downloadHistoryFile(t.Context(), file("/kept"))
	require.NoError(t, err)
	assert.Equal(t, "kept", string(data))
	assert.Zero(t, p.uploads, "the phone is not bothered for a file WhatsApp still has")

	p.upload = reply(waMmsRetry.MediaRetryNotification_SUCCESS, "/again")
	data, err = s.downloadHistoryFile(t.Context(), file("/expired"))
	require.NoError(t, err)
	assert.Equal(t, "again", string(data))

	p.upload = reply(waMmsRetry.MediaRetryNotification_NOT_FOUND, "")
	_, err = s.downloadHistoryFile(t.Context(), file("/expired"))
	require.ErrorIs(t, err, ErrFileGone)
	p.upload = func(info *types.MessageInfo, _ []byte) {
		m.handleEvent(1, s, &events.MediaRetry{MessageID: info.ID, Error: &events.MediaRetryError{Code: 2}})
	}
	_, err = s.downloadHistoryFile(t.Context(), file("/expired"))
	require.ErrorIs(t, err, ErrFileGone)
	p.upload = nil
	_, err = s.downloadHistoryFile(t.Context(), file("/expired"))
	require.ErrorIs(t, err, ErrPhoneSilent)

	// A refusal for going too fast holds everything the device does.
	_, err = s.downloadHistoryFile(t.Context(), file("/busy"))
	require.ErrorIs(t, m.slowDown(1, err), ErrSlowDown)
	assert.Equal(t, SignalRateLimited, m.SendCheck(1, "").Code)
	assert.NoError(t, m.slowDown(1, nil))
}
