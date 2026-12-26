package main

import (
	"bytes"
	"context"
	"errors"
	"math/rand/v2"
	"path"
	"time"

	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
)

// The contacts' WhatsApp profile pictures, through the linked device. Looking many people up in a row is what WhatsApp
// takes for scraping, so it goes one contact at a time, by day, only people the office has a conversation with, and not
// at all while the number has a restriction.

const (
	pictureFromHour = 8
	pictureToHour   = 20
	picturesPerDay  = 150

	pictureRefreshAfter = 30 * 24 * time.Hour
	pictureRetryAfter   = 24 * time.Hour
	pictureIdleWait     = 10 * time.Minute
	pictureSlowDownWait = 24 * time.Hour
)

// pictureSource is the linked devices as the pictures use them. The tests fake WhatsApp.
type pictureSource interface {
	SendCheck(inboxID int, toPhone string) linked.Verdict
	ProfilePicture(ctx context.Context, inboxID int, phone, knownID string) (*linked.Picture, error)
	PictureInboxes(ctx context.Context) ([]int, error)
	NextPictureContact(ctx context.Context, inboxID int) (linked.PictureContact, bool, error)
	PicturesAskedSince(ctx context.Context, inboxID int, since time.Time) (int, error)
	RecordPicture(inboxID int, c linked.PictureContact, next time.Time) error
}

func whatsAppPictureWorker(ctx context.Context, app *App, src pictureSource) {
	// The device needs a moment to connect.
	wait := time.Minute
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		wait = pictureIdleWait
		loc, err := time.LoadLocation(app.setting.GetAppTimezone())
		if err != nil {
			loc = time.Local
		}
		now := time.Now().In(loc)
		if now.Hour() < pictureFromHour || now.Hour() >= pictureToHour {
			continue
		}
		asked, err := syncWhatsAppPicture(ctx, app, src, now)
		switch {
		case ctx.Err() != nil:
			return
		case errors.Is(err, linked.ErrSlowDown):
			wait = pictureSlowDownWait
		case asked:
			wait = 30*time.Second + rand.N(time.Minute)
		}
		if err != nil {
			app.lo.Error("error updating a whatsapp profile picture", "error", err)
		}
	}
}

// syncWhatsAppPicture looks at one contact's picture. asked is false when nobody is due, or there is no leave to ask.
func syncWhatsAppPicture(ctx context.Context, app *App, src pictureSource, now time.Time) (asked bool, err error) {
	inboxes, err := src.PictureInboxes(ctx)
	if err != nil {
		return false, err
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	for _, inboxID := range inboxes {
		if !src.SendCheck(inboxID, "").Allowed {
			continue
		}
		done, err := src.PicturesAskedSince(ctx, inboxID, today)
		if err != nil {
			return false, err
		}
		if done >= picturesPerDay {
			continue
		}
		contact, ok, err := src.NextPictureContact(ctx, inboxID)
		if err != nil {
			return false, err
		}
		if !ok {
			continue
		}
		return true, updateWhatsAppPicture(ctx, app, src, inboxID, contact, now)
	}
	return false, nil
}

func updateWhatsAppPicture(ctx context.Context, app *App, src pictureSource, inboxID int, contact linked.PictureContact, now time.Time) error {
	pic, err := src.ProfilePicture(ctx, inboxID, contact.Phone, contact.PictureID)
	switch {
	case ctx.Err() != nil:
		return ctx.Err()
	case errors.Is(err, linked.ErrNoPicture):
		err = setContactPicture(app, &contact, nil)
	case errors.Is(err, linked.ErrPictureHidden):
		// What was seen before stays.
		err = nil
	case err == nil && pic != nil:
		err = setContactPicture(app, &contact, pic)
	}
	next := now.Add(pictureRefreshAfter)
	if err != nil {
		next = now.Add(pictureRetryAfter)
	}
	return errors.Join(err, src.RecordPicture(inboxID, contact, next))
}

// setContactPicture puts the picture, or none, in place of the one that came from WhatsApp before.
func setContactPicture(app *App, contact *linked.PictureContact, pic *linked.Picture) error {
	if pic == nil && contact.AvatarURL == "" {
		contact.PictureID = ""
		return nil
	}
	url, id := "", ""
	if pic != nil {
		var err error
		if url, err = storeAvatar(app, contact.ID, "whatsapp.jpg", "image/jpeg", bytes.NewReader(pic.Data), true); err != nil {
			return err
		}
		id = pic.ID
	}
	if err := app.user.UpdateAvatar(contact.ID, url); err != nil {
		return err
	}
	if contact.AvatarURL != "" {
		if err := app.media.Delete(path.Base(contact.AvatarURL)); err != nil {
			app.lo.Error("error deleting the previous whatsapp profile picture", "contact_id", contact.ID, "error", err)
		}
	}
	contact.AvatarURL, contact.PictureID = url, id
	app.conversation.BroadcastContactUpdate(contact.ID, map[string]any{"avatar_url": url})
	return nil
}
