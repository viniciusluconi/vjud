package linked

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/proto/waHistorySync"
	"go.mau.fi/whatsmeow/proto/waMmsRetry"
	"go.mau.fi/whatsmeow/proto/waWeb"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

// The phone hands over the older messages of a chat when a linked device asks for them, as WhatsApp Web does when
// someone scrolls up. The requests go only to the account's own phone, never to a contact.

// historyPageSize is how many messages WhatsApp's own clients ask for at a time.
const historyPageSize = 50

// How long the phone gets to answer. It may be asleep. Shorter in the tests.
var (
	historyAnswerWait = 3 * time.Minute
	mediaAnswerWait   = time.Minute
)

var (
	// ErrPhoneSilent means the phone did not answer in time.
	ErrPhoneSilent = errors.New("the phone did not answer")
	// ErrFileGone means neither WhatsApp nor the phone has the file any more.
	ErrFileGone = errors.New("the file is no longer on the phone")
	// ErrSlowDown means WhatsApp refused a request for going too fast.
	ErrSlowDown = errors.New("whatsapp asked to slow down")
)

// phoneClient is the part of whatsmeow.Client that fetches history. The tests fake the network ones.
type phoneClient interface {
	BuildHistorySyncRequest(last *types.MessageInfo, count int) *waE2E.Message
	GetUserInfo(ctx context.Context, jids []types.JID) (map[types.JID]types.UserInfo, error)
	SendPeerMessage(ctx context.Context, message *waE2E.Message) (whatsmeow.SendResponse, error)
	DownloadHistorySync(ctx context.Context, notif *waE2E.HistorySyncNotification, synchronousStorage bool) (*waHistorySync.HistorySync, error)
	DeleteMedia(ctx context.Context, appInfo whatsmeow.MediaType, directPath string, encFileHash []byte, encHandle string) error
	ParseWebMessage(chatJID types.JID, webMsg *waWeb.WebMessageInfo) (*events.Message, error)
	DownloadMediaWithPath(ctx context.Context, directPath string, encFileHash, fileHash, mediaKey []byte, mediaType whatsmeow.MediaType, mmsType string, allowNoHash bool) ([]byte, error)
	SendMediaRetryReceipt(ctx context.Context, message *types.MessageInfo, mediaKey []byte) error
}

// HistoryPage is what the phone answered.
type HistoryPage struct {
	Messages []HistoryMessage
	// End means the phone has nothing older in the chat.
	End bool
}

// HistoryMessage is a message the phone has. File is nil when it carries none.
type HistoryMessage struct {
	ID   string
	At   time.Time
	File *HistoryFile
}

// HistoryFile is a file of an older message, still to be downloaded.
type HistoryFile struct {
	Type     string // image, video, audio, document or sticker
	MIMEType string
	FileName string
	Caption  string
	Size     int64

	info types.MessageInfo
	msg  whatsmeow.DownloadableMessage
}

// RequestHistory asks the phone for the messages right before anchorID in the chat with phone, and waits for them.
// The error is ErrNotOnWhatsApp when the number has no account. One request at a time per inbox.
func (m *Manager) RequestHistory(ctx context.Context, inboxID int, phone string, anchorID string, fromMe bool, at time.Time) (HistoryPage, error) {
	s, err := m.readySession(inboxID)
	if err != nil {
		return HistoryPage{}, err
	}
	chat, err := s.hiddenID(ctx, normalizePhone(phone))
	if err != nil {
		return HistoryPage{}, m.slowDown(inboxID, err)
	}
	page, err := s.requestHistory(ctx, &types.MessageInfo{
		MessageSource: types.MessageSource{Chat: chat, IsFromMe: fromMe}, ID: anchorID, Timestamp: at,
	})
	return page, m.slowDown(inboxID, err)
}

// DownloadHistoryFile downloads a file of an older message. WhatsApp keeps files for some weeks: the phone is asked to
// send an older one again.
func (m *Manager) DownloadHistoryFile(ctx context.Context, inboxID int, f *HistoryFile) ([]byte, error) {
	s, err := m.readySession(inboxID)
	if err != nil {
		return nil, err
	}
	data, err := s.downloadHistoryFile(ctx, f)
	return data, m.slowDown(inboxID, err)
}

// slowDown holds the device back when err is WhatsApp refusing requests for going too fast.
func (m *Manager) slowDown(inboxID int, err error) error {
	var refused whatsmeow.DownloadHTTPError
	if !isRateLimit(err) && !(errors.As(err, &refused) && refused.StatusCode == http.StatusTooManyRequests) {
		return err
	}
	m.health.report(inboxID, SignalRateLimited, err.Error(), time.Time{})
	return fmt.Errorf("%w: %w", ErrSlowDown, err)
}

// hiddenID returns the ID the phone files a contact's chat under. It does not answer for a chat named by its number.
// WhatsApp is asked for the ones the device does not know, one contact at a time, as before a message to them.
func (s *session) hiddenID(ctx context.Context, phone string) (types.JID, error) {
	number := types.NewJID(phone, types.DefaultUserServer)
	id, err := s.client.Store.LIDs.GetLIDForPN(ctx, number)
	if err != nil {
		return id, fmt.Errorf("looking up a contact's hidden id: %w", err)
	}
	if !id.IsEmpty() {
		return id, nil
	}
	info, err := s.phone.GetUserInfo(ctx, []types.JID{number})
	if err != nil {
		return id, fmt.Errorf("asking whatsapp for a contact's hidden id: %w", err)
	}
	if id = info[number].LID; id.IsEmpty() {
		return id, fmt.Errorf("the number %s %w", phone, ErrNotOnWhatsApp)
	}
	return id, nil
}

func (s *session) requestHistory(ctx context.Context, last *types.MessageInfo) (HistoryPage, error) {
	// An answer that came after its request gave up is not the answer to this one.
	for len(s.history) > 0 {
		<-s.history
	}
	// Never at the same time as a message to a customer.
	s.sendMu.Lock()
	_, err := s.phone.SendPeerMessage(ctx, s.phone.BuildHistorySyncRequest(last, historyPageSize))
	s.sendMu.Unlock()
	if err != nil {
		return HistoryPage{}, fmt.Errorf("asking the phone for older messages: %w", err)
	}
	t := time.NewTimer(historyAnswerWait)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return HistoryPage{}, ctx.Err()
	case <-t.C:
		return HistoryPage{}, ErrPhoneSilent
	case notif := <-s.history:
		return s.readHistory(ctx, notif)
	}
}

func (s *session) readHistory(ctx context.Context, notif *waE2E.HistorySyncNotification) (HistoryPage, error) {
	blob, err := s.phone.DownloadHistorySync(ctx, notif, true)
	if err != nil {
		return HistoryPage{}, fmt.Errorf("downloading older messages: %w", err)
	}
	if notif.GetDirectPath() != "" {
		// As WhatsApp's own clients do. The server drops it by itself later when this fails.
		_ = s.phone.DeleteMedia(ctx, whatsmeow.MediaHistory, notif.GetDirectPath(), notif.GetFileEncSHA256(), notif.GetEncHandle())
	}
	var page HistoryPage
	for _, conv := range blob.GetConversations() {
		if conv.GetEndOfHistoryTransferType() == waHistorySync.Conversation_COMPLETE_AND_NO_MORE_MESSAGE_REMAIN_ON_PRIMARY && conv.EndOfHistoryTransferType != nil {
			page.End = true
		}
		chat, err := types.ParseJID(conv.GetID())
		if err != nil {
			continue
		}
		for _, h := range conv.GetMessages() {
			evt, err := s.phone.ParseWebMessage(chat, h.GetMessage())
			if err != nil {
				continue
			}
			msg := HistoryMessage{ID: evt.Info.ID, At: evt.Info.Timestamp}
			// WhatsApp does not show view-once files on linked devices.
			if !evt.IsViewOnce {
				msg.File = historyFile(evt)
			}
			page.Messages = append(page.Messages, msg)
		}
	}
	return page, nil
}

func historyFile(evt *events.Message) *HistoryFile {
	f := &HistoryFile{info: evt.Info}
	msg := evt.Message
	switch {
	case msg.GetImageMessage() != nil:
		x := msg.GetImageMessage()
		f.Type, f.MIMEType, f.Caption, f.Size, f.msg = "image", x.GetMimetype(), x.GetCaption(), int64(x.GetFileLength()), x
	case msg.GetVideoMessage() != nil:
		x := msg.GetVideoMessage()
		f.Type, f.MIMEType, f.Caption, f.Size, f.msg = "video", x.GetMimetype(), x.GetCaption(), int64(x.GetFileLength()), x
	case msg.GetPtvMessage() != nil:
		x := msg.GetPtvMessage()
		f.Type, f.MIMEType, f.Size, f.msg = "video", x.GetMimetype(), int64(x.GetFileLength()), x
	case msg.GetAudioMessage() != nil:
		x := msg.GetAudioMessage()
		f.Type, f.MIMEType, f.Size, f.msg = "audio", x.GetMimetype(), int64(x.GetFileLength()), x
	case msg.GetDocumentMessage() != nil:
		x := msg.GetDocumentMessage()
		f.Type, f.MIMEType, f.Caption, f.Size, f.msg = "document", x.GetMimetype(), x.GetCaption(), int64(x.GetFileLength()), x
		f.FileName = x.GetFileName()
	case msg.GetStickerMessage() != nil:
		x := msg.GetStickerMessage()
		f.Type, f.MIMEType, f.Size, f.msg = "sticker", x.GetMimetype(), int64(x.GetFileLength()), x
	default:
		return nil
	}
	return f
}

func (s *session) downloadHistoryFile(ctx context.Context, f *HistoryFile) ([]byte, error) {
	if len(f.msg.GetMediaKey()) == 0 {
		return nil, ErrFileGone
	}
	download := func(path string) ([]byte, error) {
		return s.phone.DownloadMediaWithPath(ctx, path, f.msg.GetFileEncSHA256(), f.msg.GetFileSHA256(), f.msg.GetMediaKey(), whatsmeow.GetMediaType(f.msg), "", false)
	}
	if path := f.msg.GetDirectPath(); path != "" {
		data, err := download(path)
		if err == nil || !expired(err) {
			return data, err
		}
	}
	path, err := s.requestUpload(ctx, f)
	if err != nil {
		return nil, err
	}
	data, err := download(path)
	if expired(err) {
		return nil, ErrFileGone
	}
	return data, err
}

// expired reports whether WhatsApp's servers no longer have a file.
func expired(err error) bool {
	return errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith403) || errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith404) ||
		errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith410)
}

// requestUpload asks the phone to upload a file again, and returns where it went.
func (s *session) requestUpload(ctx context.Context, f *HistoryFile) (string, error) {
	for len(s.uploads) > 0 {
		<-s.uploads
	}
	if err := s.phone.SendMediaRetryReceipt(ctx, &f.info, f.msg.GetMediaKey()); err != nil {
		return "", fmt.Errorf("asking the phone for a file: %w", err)
	}
	t := time.NewTimer(mediaAnswerWait)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-t.C:
			return "", ErrPhoneSilent
		case evt := <-s.uploads:
			if evt.MessageID != f.info.ID {
				continue
			}
			res, err := whatsmeow.DecryptMediaRetryNotification(evt, f.msg.GetMediaKey())
			if errors.Is(err, whatsmeow.ErrMediaNotAvailableOnPhone) {
				return "", ErrFileGone
			}
			if err != nil {
				return "", fmt.Errorf("reading the phone's answer about a file: %w", err)
			}
			switch {
			case res.GetResult() == waMmsRetry.MediaRetryNotification_NOT_FOUND:
				return "", ErrFileGone
			case res.GetResult() != waMmsRetry.MediaRetryNotification_SUCCESS || res.GetDirectPath() == "":
				return "", fmt.Errorf("the phone could not send a file again: %s", res.GetResult())
			}
			return res.GetDirectPath(), nil
		}
	}
}

// takeHistory hands an answer of the phone to the request that waits for it.
func (s *session) takeHistory(e *events.Message) {
	notif := e.Message.GetProtocolMessage().GetHistorySyncNotification()
	if notif == nil || !e.Info.IsFromMe || notif.GetSyncType() != waE2E.HistorySyncType_ON_DEMAND {
		return
	}
	select {
	case s.history <- notif:
	default:
	}
}
