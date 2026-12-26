package main

import (
	"context"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/abhinavxd/libredesk/internal/attachment"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
)

// The history sync brings the files of the last two weeks only. The linked device fetches the others from the phone, at
// the pace of a person scrolling through old chats: by day, one request at a time, a few dozen a day, and none at all
// while the number has a restriction or the phone does not answer.

const (
	backfillFromHour = 8
	backfillToHour   = 20
	// About two thousand files take two weeks.
	backfillRequestsPerDay = 30
	backfillFilesPerDay    = 150
	// Requests or files in a row without an answer before the phone is left alone until the next day.
	backfillMaxSilent = 3
	backfillIdleWait  = 10 * time.Minute
)

// Random pauses. They are shorter in the tests.
var (
	backfillRequestGap = func() time.Duration { return between(2*time.Minute, 6*time.Minute) }
	backfillFileGap    = func() time.Duration { return between(12*time.Second, 45*time.Second) }
)

func between(low, high time.Duration) time.Duration {
	return low + rand.N(high-low)
}

// mediaPhone is the linked devices as the backfill uses them. The tests fake the phone.
type mediaPhone interface {
	SendCheck(inboxID int, toPhone string) linked.Verdict
	RequestHistory(ctx context.Context, inboxID int, phone string, anchorID string, fromMe bool, at time.Time) (linked.HistoryPage, error)
	DownloadHistoryFile(ctx context.Context, inboxID int, f *linked.HistoryFile) ([]byte, error)

	Backfills(ctx context.Context) ([]linked.Backfill, error)
	NextBackfillPage(ctx context.Context, b linked.Backfill) (linked.BackfillPage, bool, error)
	BackfillMessages(ctx context.Context, conversationID int64) ([]linked.BackfillMessage, error)
	BackfillUsage(ctx context.Context, inboxID int, since time.Time) (linked.BackfillUsage, error)
	RecordBackfillRequest(ctx context.Context, inboxID int, p linked.BackfillPage) (int64, error)
	AnswerBackfillRequest(requestID int64, found int) error
	RecordBackfillFile(inboxID int, messageID int64, outcome string) error
	PauseBackfill(inboxID int, until time.Time, reason string) error
}

func whatsAppMediaBackfillWorker(ctx context.Context, app *App, phone mediaPhone) {
	// The device needs a moment to connect.
	wait := time.Minute
	for sleep(ctx, wait) {
		wait = backfillIdleWait
		loc, err := time.LoadLocation(app.setting.GetAppTimezone())
		if err != nil {
			loc = time.Local
		}
		now := time.Now().In(loc)
		if now.Hour() < backfillFromHour || now.Hour() >= backfillToHour {
			continue
		}
		asked, err := backfillWhatsAppMedia(ctx, app, phone, now)
		if err != nil && ctx.Err() == nil {
			app.lo.Error("error fetching older whatsapp files", "error", err)
		}
		if asked {
			wait = backfillRequestGap()
		}
	}
}

// sleep reports whether the wait ended before ctx did.
func sleep(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// backfillWhatsAppMedia makes one request to the phone and fetches the files it answers with. asked is false when there
// was nothing to ask for, or no leave to.
func backfillWhatsAppMedia(ctx context.Context, app *App, phone mediaPhone, now time.Time) (asked bool, err error) {
	jobs, err := phone.Backfills(ctx)
	if err != nil {
		return false, err
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	tomorrow := today.AddDate(0, 0, 1)
	for _, job := range jobs {
		if !phone.SendCheck(job.InboxID, "").Allowed {
			continue
		}
		used, err := phone.BackfillUsage(ctx, job.InboxID, today)
		if err != nil {
			return false, err
		}
		if used.Requests >= backfillRequestsPerDay || used.Files >= backfillFilesPerDay {
			continue
		}
		if used.Silent >= backfillMaxSilent {
			app.lo.Warn("the phone does not answer, older whatsapp files wait until tomorrow", "inbox_id", job.InboxID)
			if err := phone.PauseBackfill(job.InboxID, tomorrow, "phone silent"); err != nil {
				return false, err
			}
			continue
		}
		page, ok, err := phone.NextBackfillPage(ctx, job)
		if err != nil {
			return false, err
		}
		if !ok {
			continue
		}
		err = backfillPage(ctx, app, phone, job.InboxID, page)
		if errors.Is(err, linked.ErrSlowDown) {
			err = errors.Join(err, phone.PauseBackfill(job.InboxID, tomorrow.AddDate(0, 0, 1), "whatsapp asked to slow down"))
		}
		return true, err
	}
	return false, nil
}

func backfillPage(ctx context.Context, app *App, phone mediaPhone, inboxID int, page linked.BackfillPage) error {
	stored, err := phone.BackfillMessages(ctx, page.ConversationID)
	if err != nil {
		return err
	}
	request, err := phone.RecordBackfillRequest(ctx, inboxID, page)
	if err != nil {
		return err
	}
	answer, err := phone.RequestHistory(ctx, inboxID, page.Phone, linked.MessageIDFromWAMID(page.AnchorSourceID), page.AnchorFromMe, page.AnchorAt)
	if errors.Is(err, linked.ErrPhoneSilent) {
		app.lo.Warn("the phone did not answer a request for older whatsapp messages", "inbox_id", inboxID, "conversation_id", page.ConversationID)
		return nil
	}
	if errors.Is(err, linked.ErrNotOnWhatsApp) {
		app.lo.Warn("no whatsapp account to ask older messages of", "inbox_id", inboxID, "conversation_id", page.ConversationID)
		return phone.AnswerBackfillRequest(request, 0)
	}
	if err != nil {
		return err
	}

	handed := make(map[string]linked.HistoryMessage, len(answer.Messages))
	oldest := page.AnchorAt
	for _, m := range answer.Messages {
		handed[m.ID] = m
		if m.At.Before(oldest) {
			oldest = m.At
		}
	}
	found := 0
	for _, m := range stored {
		if _, ok := handed[linked.MessageIDFromWAMID(m.SourceID)]; ok {
			found++
		}
	}
	if err := phone.AnswerBackfillRequest(request, found); err != nil {
		return err
	}
	app.lo.Info("the phone answered with older whatsapp messages", "inbox_id", inboxID, "conversation_id", page.ConversationID,
		"messages", len(answer.Messages), "found", found, "end", answer.End)
	// Nothing, or another chat: the conversation is asked for again later.
	if found == 0 {
		return nil
	}

	fetched, silent := 0, 0
	for _, m := range stored {
		if !m.Waiting {
			continue
		}
		msg, ok := handed[linked.MessageIDFromWAMID(m.SourceID)]
		if !ok || msg.File == nil {
			// Passed over by the phone. The older ones are still to be asked for.
			if ok || m.ID == page.TargetID || (m.At.Before(page.AnchorAt) && (answer.End || m.At.After(oldest))) {
				if err := phone.RecordBackfillFile(inboxID, m.ID, linked.FileAbsent); err != nil {
					return err
				}
			}
			continue
		}
		if fetched > 0 && !sleep(ctx, backfillFileGap()) {
			return ctx.Err()
		}
		if v := phone.SendCheck(inboxID, ""); !v.Allowed {
			return nil
		}
		fetched++
		outcome, err := backfillFile(ctx, app, phone, inboxID, m.SourceID, msg.File)
		if errors.Is(err, linked.ErrSlowDown) || errors.Is(err, linked.ErrNotReady) || ctx.Err() != nil {
			return err
		}
		if err != nil {
			app.lo.Warn("error fetching an older whatsapp file from the phone", "inbox_id", inboxID, "message_id", m.ID, "type", msg.File.Type, "error", err)
		}
		if err := phone.RecordBackfillFile(inboxID, m.ID, outcome); err != nil {
			return err
		}
		if !errors.Is(err, linked.ErrPhoneSilent) {
			silent = 0
		} else if silent++; silent >= backfillMaxSilent {
			return phone.PauseBackfill(inboxID, time.Now().Add(12*time.Hour), "phone silent")
		}
	}
	return nil
}

// backfillFile puts a file from the phone in its message. An old voice message is not transcribed: that is left to who opens it.
func backfillFile(ctx context.Context, app *App, phone mediaPhone, inboxID int, sourceID string, f *linked.HistoryFile) (outcome string, err error) {
	uuid, awaited, err := app.conversation.WhatsAppAwaitedMedia(sourceID)
	if err != nil {
		return linked.FileFailed, err
	}
	if uuid == "" {
		return linked.FileAbsent, nil
	}
	if awaited.Notice && f.Caption != "" {
		if err := app.conversation.SetWhatsAppCaption(uuid, f.Caption); err != nil {
			return linked.FileFailed, err
		}
	}
	if maxBytes := int64(app.consts.Load().(*constants).MaxFileUploadSizeMB) << 20; f.Size > maxBytes {
		return linked.FileTooLarge, app.conversation.SetWhatsAppMissingMedia(uuid, cmodels.MissingMedia{
			Type: f.Type, Filename: f.FileName, Size: f.Size, Reason: cmodels.MissingMediaTooLarge, Notice: awaited.Notice && f.Caption == "",
		})
	}
	data, err := phone.DownloadHistoryFile(ctx, inboxID, f)
	if errors.Is(err, linked.ErrFileGone) {
		return linked.FileGone, nil
	}
	if err != nil {
		return linked.FileFailed, err
	}
	if len(data) == 0 {
		return linked.FileGone, nil
	}
	name := f.FileName
	if name == "" {
		name = defaultMediaFilename(f.Type, f.MIMEType)
	}
	if err := app.conversation.AttachWhatsAppMedia(uuid, attachment.Attachments{{
		Name: name, ContentType: f.MIMEType, Content: data, Size: len(data), Disposition: attachment.DispositionAttachment,
	}}, nil); err != nil {
		return linked.FileFailed, err
	}
	return linked.FileAttached, nil
}
