package conversation

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/inbox"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	"github.com/abhinavxd/libredesk/internal/template"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/abhinavxd/libredesk/internal/user"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	"github.com/abhinavxd/libredesk/internal/whatsapp/linked"
	"github.com/abhinavxd/libredesk/internal/ws"
	"github.com/zerodha/logf"
)

type fakeLinkedDevices struct {
	verdict  linked.Verdict
	checked  []string
	reported []int
	// unconfirmed is the message a device sent without an answer.
	unconfirmed string
}

func (f *fakeLinkedDevices) SendCheck(inboxID int, toPhone string) linked.Verdict {
	f.checked = append(f.checked, toPhone)
	return f.verdict
}

func (f *fakeLinkedDevices) Unconfirmed(messageUUID string) bool { return f.unconfirmed == messageUUID }

func (f *fakeLinkedDevices) ReportCloudAPIError(inboxID, code int, detail string) {
	f.reported = append(f.reported, code)
}

// Every reason the reply box can show has a text in the languages the team uses.
func TestLinkedBlockedReasonsTranslated(t *testing.T) {
	codes := []string{
		linked.BlockUnlinked, linked.BlockNotConnected, linked.BlockAwaitingConfirmation,
		linked.BlockHourlyLimit, linked.BlockDailyLimit, linked.BlockCheckFailed,
		linked.SignalTemporaryBan, linked.SignalAccountBanned, linked.SignalReachoutTimelock,
		linked.SignalSpamFlagged, linked.SignalPolicyBlocked, linked.SignalAccountLocked,
		linked.SignalAccountRestricted, linked.SignalQualityFlagged, linked.SignalQualityDowngraded,
		linked.SignalRateLimited, linked.SignalFailureRate, linked.SignalUndelivered, linked.ConnectionStopped,
	}
	keys := []string{
		"conversation.whatsapp.linkedBlocked.title",
		"conversation.whatsapp.linkedBlocked.autoResume",
		"conversation.whatsapp.linkedBlocked.needsConfirmation",
		"conversation.whatsapp.linkedBlocked.useTemplate",
		"conversation.whatsapp.linkedBlocked.resumesAt",
		"admin.inbox.whatsapp.linkedDevice.health.stillInForce",
	}
	for _, c := range codes {
		keys = append(keys, "conversation.whatsapp.linkedBlocked.reason."+c)
	}
	for _, lang := range []string{"pt-BR", "en-US"} {
		raw, err := os.ReadFile(filepath.Join("..", "..", "i18n", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var msgs map[string]string
		if err := json.Unmarshal(raw, &msgs); err != nil {
			t.Fatal(err)
		}
		for _, k := range keys {
			if strings.TrimSpace(msgs[k]) == "" {
				t.Errorf("%s: missing %s", lang, k)
			}
		}
	}
}

func TestReportWhatsAppSendError(t *testing.T) {
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	fake := &fakeLinkedDevices{}
	m := &Manager{lo: &lo, i18n: testutil.NewI18n(t), whatsappLinked: fake}

	blocked := fmt.Errorf("send: %w", &linked.BlockedError{Verdict: linked.Verdict{Code: linked.SignalTemporaryBan}})
	msg := m.reportWhatsAppSendError(1, blocked)
	if !strings.Contains(msg, m.i18n.T("conversation.whatsapp.linkedBlocked.reason.temporary_ban")) ||
		!strings.Contains(msg, m.i18n.T("conversation.whatsapp.linkedBlocked.needsConfirmation")) {
		t.Fatalf("blocked send reason: %q", msg)
	}

	awaiting := &linked.BlockedError{Verdict: linked.Verdict{Code: linked.BlockAwaitingConfirmation, Kind: linked.SignalSpamFlagged}}
	msg = m.reportWhatsAppSendError(1, awaiting)
	if !strings.HasPrefix(msg, m.i18n.T("conversation.whatsapp.linkedBlocked.reason.spam_flagged")) ||
		!strings.Contains(msg, m.i18n.T("conversation.whatsapp.linkedBlocked.reason.awaiting_confirmation")) ||
		strings.Contains(msg, m.i18n.T("conversation.whatsapp.linkedBlocked.needsConfirmation")) {
		t.Fatalf("awaiting confirmation reason: %q", msg)
	}

	spam := fmt.Errorf("uploading: %w", &whatsapp.MetaAPIError{StatusCode: 400, Code: 131048, Message: "Spam rate limit hit"})
	if got := m.reportWhatsAppSendError(1, spam); got != m.i18n.T("conversation.whatsapp.error.tooMany") {
		t.Fatalf("cloud api reason: %q", got)
	}
	if len(fake.reported) != 1 || fake.reported[0] != 131048 {
		t.Fatalf("cloud api error not reported: %v", fake.reported)
	}

	dropped := fmt.Errorf("sending: %w", linked.ErrNotReady)
	if got := m.reportWhatsAppSendError(1, dropped); !strings.HasPrefix(got, m.i18n.T("conversation.whatsapp.linkedBlocked.reason.not_connected")) {
		t.Fatalf("dropped device reason: %q", got)
	}

	other := errors.New("boom")
	if got := m.reportWhatsAppSendError(1, other); got != m.i18n.T("conversation.whatsapp.error.notSent") || len(fake.reported) != 1 {
		t.Fatalf("plain error: %q %v", got, fake.reported)
	}
}

// What people read about a message that did not go is in their language, and says what to do when that is known.
func TestWhatsAppSendFailure(t *testing.T) {
	m := &Manager{i18n: testutil.NewI18n(t)}
	for name, tc := range map[string]struct {
		err  error
		want string
	}{
		"window":       {&whatsapp.MetaAPIError{StatusCode: 400, Code: 131047, Message: "Re-engagement message"}, m.i18n.T("conversation.whatsapp.error.windowClosed")},
		"token":        {&whatsapp.MetaAPIError{StatusCode: 401, Message: "AuthException"}, m.i18n.T("conversation.whatsapp.error.accessRefused")},
		"other code":   {&whatsapp.MetaAPIError{StatusCode: 400, Code: 131009, Message: "Parameter value is not valid"}, m.i18n.Ts("conversation.whatsapp.error.refused", "code", "131009")},
		"no code":      {&whatsapp.MetaAPIError{StatusCode: 502, Message: "meta api returned status 502: <html>"}, m.i18n.T("conversation.whatsapp.error.notSent")},
		"not there":    {fmt.Errorf("the number 5511 %w", linked.ErrNotOnWhatsApp), m.i18n.T("conversation.whatsapp.error.contactNotOnWhatsApp")},
		"type of file": {whatsappChannel.RejectMedia("autos.zip", "application/zip", 1), m.i18n.Ts("conversation.whatsapp.error.fileType", "name", "autos.zip")},
		"size of file": {fmt.Errorf("sending: %w", whatsappChannel.RejectMedia("foto.jpg", "image/jpeg", 9<<20)), m.i18n.Ts("conversation.whatsapp.fileSizeExceeded", "name", "foto.jpg", "size", "4")},
	} {
		if got := m.whatsAppSendFailure(tc.err); got != tc.want {
			t.Errorf("%s: got %q, want %q", name, got, tc.want)
		}
	}
}

// Outside the 24h window a reply goes through the linked device only when the number's state lets it.
func TestQueueWhatsAppReplyOutsideWindow(t *testing.T) {
	db := testutil.NewDB(t, "whatsapp_linked_guard")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	lang := testutil.NewI18n(t)
	inboxes, err := inbox.New(&lo, db, lang, "0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	users, err := user.New(lang, user.Opts{DB: db, Lo: &lo})
	if err != nil {
		t.Fatal(err)
	}
	m := &Manager{
		db: db, lo: &lo, i18n: lang, inboxStore: inboxes, userStore: users,
		template: &template.Manager{}, mediaStore: whatsAppReplyMedia{},
		webhookStore: whatsAppReplyWebhook{}, wsHub: ws.NewHub(&lo, nil /** userStore **/),
	}
	if err := dbutil.ScanSQLFile("queries.sql", &m.q, db, efs); err != nil {
		t.Fatal(err)
	}
	var contactID, senderID, inboxID int
	if err := db.Get(&contactID, `INSERT INTO users (type, first_name, last_name) VALUES ('contact', 'Customer', 'B') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&senderID, `INSERT INTO users (type, email, first_name, last_name) VALUES ('agent', 'agent@example.com', 'Agent', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&inboxID, `INSERT INTO inboxes (channel, name, "from") VALUES ('whatsapp', 'Linked guard', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}
	if _, err := users.LinkChannelIdentity(contactID, "whatsapp", "15550000200"); err != nil {
		t.Fatal(err)
	}
	var convUUID string
	if err := db.Get(&convUUID, `INSERT INTO conversations (contact_id, inbox_id, status_id, subject, last_inbound_at)
		VALUES ($1, $2, (SELECT id FROM conversation_statuses WHERE category = 'open' LIMIT 1), 'Old chat', NOW() - INTERVAL '3 days')
		RETURNING uuid`, contactID, inboxID); err != nil {
		t.Fatal(err)
	}
	if m.whatsAppWindowOpen(contactID, inboxID) {
		t.Fatal("test conversation must be outside the 24h window")
	}
	queue := func() (string, error) {
		msg, err := m.QueueReply(nil, inboxID, senderID, contactID, convUUID, "Hello", nil, nil, nil, "", map[string]any{})
		return string(msg.Meta), err
	}

	t.Run("no linked device", func(t *testing.T) {
		if _, err := queue(); err == nil || err.Error() != lang.T("conversation.whatsapp.error.windowClosed") {
			t.Fatalf("got %v", err)
		}
	})

	fake := &fakeLinkedDevices{verdict: linked.Verdict{Allowed: true}}
	m.SetWhatsAppLinkedDevices(fake)

	t.Run("healthy number sends from the linked device", func(t *testing.T) {
		meta, err := queue()
		if err != nil {
			t.Fatal(err)
		}
		var parsed struct {
			WhatsApp whatsappChannel.SendMeta `json:"whatsapp"`
		}
		if err := json.Unmarshal([]byte(meta), &parsed); err != nil {
			t.Fatal(err)
		}
		if !parsed.WhatsApp.ViaLinkedDevice {
			t.Fatalf("not routed through the linked device: %s", meta)
		}
		if len(fake.checked) == 0 || fake.checked[len(fake.checked)-1] != "15550000200" {
			t.Fatalf("recipient not checked: %v", fake.checked)
		}
	})

	t.Run("restricted number refuses with the reason", func(t *testing.T) {
		fake.verdict = linked.Verdict{Code: linked.SignalSpamFlagged}
		_, err := queue()
		if err == nil || !strings.Contains(err.Error(), lang.T("conversation.whatsapp.linkedBlocked.reason.spam_flagged")) ||
			!strings.Contains(err.Error(), lang.T("conversation.whatsapp.linkedBlocked.useTemplate")) {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("throttled number says it resumes on its own", func(t *testing.T) {
		fake.verdict = linked.Verdict{Code: linked.BlockHourlyLimit, AutoResume: true}
		_, err := queue()
		if err == nil || !strings.Contains(err.Error(), lang.T("conversation.whatsapp.linkedBlocked.autoResume")) {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("an unlinked device reads as the closed window", func(t *testing.T) {
		fake.verdict = linked.Verdict{Code: linked.BlockUnlinked}
		if _, err := queue(); err == nil || err.Error() != lang.T("conversation.whatsapp.error.windowClosed") {
			t.Fatalf("got %v", err)
		}
	})
}
