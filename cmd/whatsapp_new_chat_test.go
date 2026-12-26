package main

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/abhinavxd/libredesk/internal/conversation"
	"github.com/abhinavxd/libredesk/internal/user"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
)

// fakeWhatsApp stands in for the linked device: numbers registered by the number typed.
type fakeWhatsApp struct {
	registered map[string]string
	lookups    int
	verdict    linked.Verdict
}

func (f *fakeWhatsApp) RegisteredNumber(_ context.Context, _ int, phone string) (string, error) {
	f.lookups++
	if n := f.registered[phone]; n != "" {
		return n, nil
	}
	return "", fmt.Errorf("the number %s %w", phone, linked.ErrNotOnWhatsApp)
}

func (f *fakeWhatsApp) SendCheck(int, string) linked.Verdict { return f.verdict }
func (f *fakeWhatsApp) ReportCloudAPIError(int, int, string) {}
func (f *fakeWhatsApp) Unconfirmed(string) bool              { return false }

// The contact a first message goes to must be the one the answer comes back to.
func TestResolveLinkedContact(t *testing.T) {
	app, db := newInboxApp(t)
	var err error
	if app.user, err = user.New(app.i18n, user.Opts{DB: db, Lo: app.lo}); err != nil {
		t.Fatal(err)
	}
	app.conversation, err = conversation.New(nil, app.i18n, nil, nil, nil, app.inbox, app.user, nil, nil, nil, nil, nil, nil, nil, nil,
		conversation.Opts{DB: db, Lo: app.lo})
	if err != nil {
		t.Fatal(err)
	}
	wa := &fakeWhatsApp{verdict: linked.Verdict{Allowed: true}, registered: map[string]string{
		"5541988887777": "554188887777", // registered without the ninth digit
		"5511977776666": "5511977776666",
	}}
	app.conversation.SetWhatsAppLinkedDevices(wa)
	resolve := func(req createConversationRequest) (int, error) {
		req.InboxID = 1
		return resolveLinkedContact(t.Context(), app, wa, req)
	}
	name := func(id int) (out string) {
		t.Helper()
		if err := db.Get(&out, `SELECT first_name || ' ' || COALESCE(last_name, '') FROM users WHERE id = $1`, id); err != nil {
			t.Fatal(err)
		}
		return out
	}

	id, err := resolve(createConversationRequest{PhoneNumber: "(41) 98888-7777", PhoneNumberCountryCode: "BR"})
	if err != nil {
		t.Fatal(err)
	}
	if got := name(id); got != "+55 41 8888 7777 " {
		t.Fatalf("name = %q", got)
	}

	t.Run("the answer joins the contact and names it", func(t *testing.T) {
		got, err := upsertWhatsAppContact(app, whatsapp.ParsedMessage{From: "554188887777", ContactName: "Marta Lopes"})
		if err != nil || got != id || name(id) != "Marta Lopes" {
			t.Fatalf("contact %d (%q), want %d: %v", got, name(id), id, err)
		}
	})

	t.Run("a known number is not looked up again, typed either way", func(t *testing.T) {
		before := wa.lookups
		for _, phone := range []string{"41 98888 7777", "41 8888-7777", "+55 41 98888 7777"} {
			got, err := resolve(createConversationRequest{PhoneNumber: phone, PhoneNumberCountryCode: "BR", FirstName: "Outro"})
			if err != nil || got != id {
				t.Fatalf("%s: contact %d, want %d: %v", phone, got, id, err)
			}
		}
		if wa.lookups != before {
			t.Fatalf("%d lookups for a known number", wa.lookups-before)
		}
	})

	t.Run("an answer from the other form of the number moves the contact to it", func(t *testing.T) {
		first, err := resolve(createConversationRequest{PhoneNumber: "11977776666", PhoneNumberCountryCode: "BR", FirstName: "Caio"})
		if err != nil {
			t.Fatal(err)
		}
		got, err := upsertWhatsAppContact(app, whatsapp.ParsedMessage{From: "551177776666", ContactName: "Perfil"})
		if err != nil || got != first || name(first) != "Caio " {
			t.Fatalf("contact %d (%q), want %d: %v", got, name(first), first, err)
		}
	})

	t.Run("a template goes to the contact who has the number, typed either way", func(t *testing.T) {
		for _, phone := range []string{"41 98888 7777", "41 8888-7777"} {
			got, err := resolveWhatsAppContact(app, createConversationRequest{PhoneNumber: phone, PhoneNumberCountryCode: "BR", FirstName: "Outro"})
			if err != nil || got != id {
				t.Fatalf("%s: contact %d, want %d: %v", phone, got, id, err)
			}
		}
		got, err := resolveWhatsAppContact(app, createConversationRequest{PhoneNumber: "41 95555 4444", PhoneNumberCountryCode: "BR", FirstName: "Novo"})
		if err != nil || got == id || name(got) != "Novo " {
			t.Fatalf("contact %d (%q): %v", got, name(got), err)
		}
	})

	t.Run("a saved contact gets the registered number", func(t *testing.T) {
		wa.registered["5541966665555"] = "554166665555"
		var saved int
		if err := db.Get(&saved, `INSERT INTO users (type, first_name, phone_number, phone_number_country_code)
			VALUES ('contact', 'Do site', '41966665555', 'BR') RETURNING id`); err != nil {
			t.Fatal(err)
		}
		if got, err := resolve(createConversationRequest{ContactID: saved}); err != nil || got != saved {
			t.Fatalf("contact %d, want %d: %v", got, saved, err)
		}
		if number, _ := app.user.GetChannelIdentity(saved, "whatsapp"); number != "554166665555" {
			t.Fatalf("number = %q", number)
		}
	})

	t.Run("nothing is saved for a number that is not on WhatsApp", func(t *testing.T) {
		var before, after int
		_ = db.Get(&before, `SELECT COUNT(*) FROM users`)
		_, err := resolve(createConversationRequest{PhoneNumber: "4133334444", PhoneNumberCountryCode: "BR"})
		_ = db.Get(&after, `SELECT COUNT(*) FROM users`)
		want := app.i18n.Ts("conversation.whatsapp.error.notOnWhatsApp", "number", "+55 41 3333 4444")
		if err == nil || err.Error() != want || before != after {
			t.Fatalf("got %v, %d new contacts", err, after-before)
		}
	})

	t.Run("a blocked device is not asked", func(t *testing.T) {
		wa.verdict = linked.Verdict{Code: linked.BlockNotConnected, AutoResume: true}
		before := wa.lookups
		_, err := resolve(createConversationRequest{PhoneNumber: "4197777-1111", PhoneNumberCountryCode: "BR"})
		if err == nil || errors.Is(err, linked.ErrNotOnWhatsApp) || wa.lookups != before {
			t.Fatalf("got %v after %d lookups", err, wa.lookups-before)
		}
	})
}
