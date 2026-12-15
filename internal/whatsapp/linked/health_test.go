package linked

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/zerodha/logf"
	"go.mau.fi/whatsmeow"
)

type memStore struct {
	rows   map[int64]Restriction
	nextID int64
}

func newMemStore() *memStore { return &memStore{rows: map[int64]Restriction{}} }

func (s *memStore) unresolved() ([]Restriction, error) {
	var out []Restriction
	for _, r := range s.rows {
		if r.ResolvedAt == nil {
			out = append(out, r)
		}
	}
	return out, nil
}

func (s *memStore) insert(r *Restriction) error {
	s.nextID++
	r.ID = s.nextID
	s.rows[r.ID] = *r
	return nil
}

func (s *memStore) save(r Restriction) error {
	s.rows[r.ID] = r
	return nil
}

func (s *memStore) recent(inboxID, limit int) ([]Restriction, error) {
	var out []Restriction
	for _, r := range s.rows {
		if r.InboxID == inboxID {
			out = append(out, r)
		}
	}
	return out, nil
}

type clock struct{ t time.Time }

func (c *clock) now() time.Time          { return c.t }
func (c *clock) advance(d time.Duration) { c.t = c.t.Add(d) }
func testLogger() *logf.Logger           { lo := logf.New(logf.Opts{Level: logf.FatalLevel}); return &lo }
func newTestHealth(t *testing.T) (*health, *memStore, *clock) {
	t.Helper()
	st := newMemStore()
	c := &clock{t: time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)}
	h, err := newHealth(st, testLogger(), c.now)
	if err != nil {
		t.Fatal(err)
	}
	return h, st, c
}

const inbox = 7

func TestThrottleResumesOnItsOwn(t *testing.T) {
	h, st, c := newTestHealth(t)
	if v := h.verdict(inbox); !v.Allowed {
		t.Fatalf("healthy number blocked: %+v", v)
	}
	h.report(inbox, SignalRateLimited, "429", time.Time{})
	v := h.verdict(inbox)
	if v.Allowed || v.Code != SignalRateLimited || !v.AutoResume || v.Until == nil || !v.Until.Equal(c.t.Add(time.Hour)) {
		t.Fatalf("rate limit verdict: %+v", v)
	}
	c.advance(time.Hour + time.Second)
	if v := h.verdict(inbox); !v.Allowed {
		t.Fatalf("expired throttle still blocks: %+v", v)
	}
	r := st.rows[1]
	if r.ResolvedAt == nil || r.ResolvedBy != "auto" {
		t.Fatalf("expired throttle not released in the store: %+v", r)
	}
	if len(h.open[inbox]) != 0 {
		t.Fatalf("released throttle kept in memory")
	}
}

func TestRestrictionNeedsConfirmation(t *testing.T) {
	h, st, c := newTestHealth(t)
	h.report(inbox, SignalTemporaryBan, "101", c.t.Add(3*time.Hour))
	v := h.verdict(inbox)
	if v.Allowed || v.Code != SignalTemporaryBan || v.AutoResume {
		t.Fatalf("ban verdict: %+v", v)
	}
	if err := h.confirm(inbox, "admin"); !errors.Is(err, ErrRestrictionInForce) {
		t.Fatalf("confirm during the ban: %v", err)
	}

	c.advance(3*time.Hour + time.Minute)
	v = h.verdict(inbox)
	if v.Allowed || v.Code != BlockAwaitingConfirmation || v.Kind != SignalTemporaryBan || v.AutoResume {
		t.Fatalf("ended ban must wait for an admin: %+v", v)
	}
	if err := h.confirm(inbox, "Ana (user 3)"); err != nil {
		t.Fatal(err)
	}
	if v := h.verdict(inbox); !v.Allowed {
		t.Fatalf("confirmed number still blocked: %+v", v)
	}
	if r := st.rows[1]; r.ResolvedAt == nil || r.ResolvedBy != "Ana (user 3)" {
		t.Fatalf("confirmation not stored: %+v", r)
	}
}

func TestConfirmKeepsRunningThrottle(t *testing.T) {
	h, _, c := newTestHealth(t)
	h.report(inbox, SignalSpamFlagged, "131048", c.t.Add(time.Hour))
	c.advance(2 * time.Hour)
	h.report(inbox, SignalFailureRate, "5/6", time.Time{})
	if v := h.verdict(inbox); v.Code != BlockAwaitingConfirmation {
		t.Fatalf("a restriction waiting for confirmation comes before a throttle: %+v", v)
	}
	if err := h.confirm(inbox, "admin"); err != nil {
		t.Fatal(err)
	}
	v := h.verdict(inbox)
	if v.Allowed || v.Code != SignalFailureRate || !v.AutoResume {
		t.Fatalf("running throttle dropped by the confirmation: %+v", v)
	}
}

func TestRestrictionInForceComesFirst(t *testing.T) {
	h, _, c := newTestHealth(t)
	h.report(inbox, SignalRateLimited, "", c.t.Add(5*time.Hour))
	h.report(inbox, SignalQualityFlagged, "FLAGGED", time.Time{})
	if v := h.verdict(inbox); v.Code != SignalQualityFlagged || v.AutoResume {
		t.Fatalf("restriction must win over a throttle: %+v", v)
	}
	// Other inboxes are not affected.
	if v := h.verdict(inbox + 1); !v.Allowed {
		t.Fatalf("other inbox blocked: %+v", v)
	}
}

func TestReportExtendsOpenRestriction(t *testing.T) {
	h, st, c := newTestHealth(t)
	h.report(inbox, SignalTemporaryBan, "101", c.t.Add(time.Hour))
	h.report(inbox, SignalTemporaryBan, "102", c.t.Add(5*time.Hour))
	h.report(inbox, SignalTemporaryBan, "102", c.t.Add(2*time.Hour))
	if len(st.rows) != 1 {
		t.Fatalf("a repeated signal must extend, not open another: %d rows", len(st.rows))
	}
	r := st.rows[1]
	if !r.EndsAt.Equal(c.t.Add(5*time.Hour)) || r.Detail != "102" {
		t.Fatalf("extension: %+v", r)
	}
}

func TestLift(t *testing.T) {
	h, _, c := newTestHealth(t)
	h.report(inbox, SignalQualityDowngraded, "TIER_250", time.Time{})
	h.lift(inbox, SignalQualityDowngraded)
	if v := h.verdict(inbox); !v.Allowed {
		t.Fatalf("lifted throttle still blocks: %+v", v)
	}

	h.report(inbox, SignalReachoutTimelock, "", c.t.Add(48*time.Hour))
	h.lift(inbox, SignalReachoutTimelock)
	v := h.verdict(inbox)
	if v.Code != BlockAwaitingConfirmation || v.Kind != SignalReachoutTimelock {
		t.Fatalf("lifted restriction must still wait for an admin: %+v", v)
	}
	// A lifted restriction no longer in force can be confirmed before its end.
	if err := h.confirm(inbox, "admin"); err != nil {
		t.Fatal(err)
	}
	// The signal coming back before confirmation reopens it.
	h.report(inbox, SignalReachoutTimelock, "", c.t.Add(time.Hour))
	h.lift(inbox, SignalReachoutTimelock)
	h.report(inbox, SignalReachoutTimelock, "", c.t.Add(time.Hour))
	if v := h.verdict(inbox); v.Code != SignalReachoutTimelock {
		t.Fatalf("signal back after a lift: %+v", v)
	}
}

func TestRestrictionsSurviveRestart(t *testing.T) {
	h, st, c := newTestHealth(t)
	h.report(inbox, SignalAccountBanned, "406", time.Time{})
	h2, err := newHealth(st, testLogger(), c.now)
	if err != nil {
		t.Fatal(err)
	}
	if v := h2.verdict(inbox); v.Code != SignalAccountBanned {
		t.Fatalf("restriction lost on restart: %+v", v)
	}
	if !h2.hasOpen(inbox, SignalTemporaryBan, SignalAccountBanned) {
		t.Fatal("hasOpen misses the ban")
	}
}

func TestFailureRate(t *testing.T) {
	h, _, c := newTestHealth(t)
	for range 10 {
		h.recordOutcome(inbox, false)
	}
	for range 4 {
		h.recordOutcome(inbox, true)
	}
	if v := h.verdict(inbox); !v.Allowed {
		t.Fatalf("4 failures out of 14 must not block: %+v", v)
	}
	h.recordOutcome(inbox, true) // 5 of 15: 33%
	if v := h.verdict(inbox); v.Code != SignalFailureRate || !v.AutoResume {
		t.Fatalf("failure rate not detected: %+v", v)
	}

	// Old outcomes leave the window.
	h2, _, c2 := newTestHealth(t)
	for range 4 {
		h2.recordOutcome(inbox, true)
	}
	c2.advance(failureWindow + time.Minute)
	h2.recordOutcome(inbox, true)
	if v := h2.verdict(inbox); !v.Allowed {
		t.Fatalf("failures older than the window counted: %+v", v)
	}
	_ = c
}

func TestRecipientVerdict(t *testing.T) {
	now := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	if v := recipientVerdict(true, 999, 999, now); !v.Allowed {
		t.Fatalf("a recipient already messaged today is not new: %+v", v)
	}
	if v := recipientVerdict(false, newRecipientsPerHour-1, newRecipientsPerDay-1, now); !v.Allowed {
		t.Fatalf("under the limits: %+v", v)
	}
	if v := recipientVerdict(false, newRecipientsPerHour, 20, now); v.Code != BlockHourlyLimit || !v.AutoResume {
		t.Fatalf("hourly limit: %+v", v)
	}
	if v := recipientVerdict(false, 0, newRecipientsPerDay, now); v.Code != BlockDailyLimit {
		t.Fatalf("daily limit: %+v", v)
	}
}

func TestUndeliveredSignal(t *testing.T) {
	cases := []struct {
		total, undelivered int
		want               bool
	}{
		{0, 0, false},
		{9, 9, false},
		{10, 4, false},
		{10, 5, true},
		{40, 30, true},
	}
	for _, c := range cases {
		if got := undeliveredSignal(c.total, c.undelivered); got != c.want {
			t.Errorf("undeliveredSignal(%d, %d) = %v", c.total, c.undelivered, got)
		}
	}
}

func TestSendGap(t *testing.T) {
	now := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	if d := sendGap(time.Time{}, now, time.Second); d != 0 {
		t.Fatalf("first send waits %v", d)
	}
	if d := sendGap(now.Add(-time.Second), now, 500*time.Millisecond); d != sendGapMin+500*time.Millisecond-time.Second {
		t.Fatalf("gap %v", d)
	}
	if d := sendGap(now.Add(-time.Minute), now, time.Second); d != 0 {
		t.Fatalf("old send waits %v", d)
	}
	for range 100 {
		if j := randomJitter(); j < 0 || j >= sendGapJitter {
			t.Fatalf("jitter %v", j)
		}
	}
}

func TestCloudAPISignal(t *testing.T) {
	for code, want := range map[int]string{
		131048: SignalSpamFlagged,
		368:    SignalPolicyBlocked,
		131031: SignalAccountLocked,
		130429: SignalRateLimited,
		80007:  SignalRateLimited,
	} {
		if got, ok := CloudAPISignal(code); !ok || got != want {
			t.Errorf("code %d: %q %v", code, got, ok)
		}
	}
	// Errors about one message or one recipient say nothing about the number.
	for _, code := range []int{131047, 131026, 131056, 132000, 100} {
		if got, ok := CloudAPISignal(code); ok {
			t.Errorf("code %d mapped to %q", code, got)
		}
	}
}

func TestWebhookSignal(t *testing.T) {
	cases := []struct {
		field, event, detail string
		kind                 string
		lift, ok             bool
	}{
		{"phone_number_quality_update", "FLAGGED", "", SignalQualityFlagged, false, true},
		{"phone_number_quality_update", "unflagged", "", SignalQualityFlagged, true, true},
		{"phone_number_quality_update", "DOWNGRADE", "TIER_250", SignalQualityDowngraded, false, true},
		{"phone_number_quality_update", "UPGRADE", "TIER_1K", SignalQualityDowngraded, true, true},
		{"account_update", "ACCOUNT_RESTRICTION", "", SignalAccountRestricted, false, true},
		{"account_update", "ACCOUNT_VIOLATION", "SPAM", SignalPolicyBlocked, false, true},
		{"account_update", "DISABLED_UPDATE", "DISABLE", SignalAccountBanned, false, true},
		{"account_update", "DISABLED_UPDATE", "REINSTATE", SignalAccountBanned, true, true},
		{"account_update", "PARTNER_REMOVED", "", "", false, false},
		{"messages", "FLAGGED", "", "", false, false},
	}
	for _, c := range cases {
		kind, lift, ok := WebhookSignal(c.field, c.event, c.detail)
		if kind != c.kind || lift != c.lift || ok != c.ok {
			t.Errorf("%s %s %s: got %q %v %v", c.field, c.event, c.detail, kind, lift, ok)
		}
	}
}

func TestEverySignalHasASpec(t *testing.T) {
	for _, k := range []string{SignalTemporaryBan, SignalAccountBanned, SignalReachoutTimelock, SignalSpamFlagged,
		SignalPolicyBlocked, SignalAccountLocked, SignalAccountRestricted, SignalQualityFlagged,
		SignalQualityDowngraded, SignalRateLimited, SignalFailureRate, SignalUndelivered} {
		if _, ok := signalSpecs[k]; !ok {
			t.Errorf("signal %s has no spec", k)
		}
	}
}

func TestBlockedError(t *testing.T) {
	err := error(&BlockedError{Verdict: Verdict{Code: BlockNotConnected}})
	if !errors.Is(err, ErrNotReady) {
		t.Fatal("not_connected must read as ErrNotReady")
	}
	err = fmt.Errorf("send: %w", &BlockedError{Verdict: Verdict{Code: SignalTemporaryBan, Detail: "101"}})
	var be *BlockedError
	if !errors.As(err, &be) || be.Verdict.Code != SignalTemporaryBan || errors.Is(err, ErrNotReady) {
		t.Fatalf("wrapped blocked error: %v", err)
	}
}

func TestIsRateLimit(t *testing.T) {
	if !isRateLimit(fmt.Errorf("looking up: %w", whatsmeow.ErrIQRateOverLimit)) {
		t.Error("IQ rate-overlimit")
	}
	if !isRateLimit(fmt.Errorf("sending: %w", fmt.Errorf("%w %d", whatsmeow.ErrServerReturnedError, 429))) {
		t.Error("server error 429")
	}
	if isRateLimit(fmt.Errorf("%w %d", whatsmeow.ErrServerReturnedError, 479)) || isRateLimit(nil) || isRateLimit(errors.New("timeout")) {
		t.Error("not a rate limit")
	}
}
