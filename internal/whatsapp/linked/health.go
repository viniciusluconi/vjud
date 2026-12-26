package linked

// Number health: before any message leaves through the linked device, the number's
// state is checked. A ban, a forced logout, a spam flag from Meta, a run of failed
// or undelivered sends, or a local sending limit blocks the send; the agent sees
// why and can send an approved template through the Cloud API instead.
//
// Every signal opens a restriction, stored in whatsapp_number_restrictions:
//   - A throttle (rate limit, failure rate, undelivered sends, quality downgrade)
//     lifts itself when it expires: linked device sends come back on their own.
//   - A restriction (temporary ban, banned or locked account, reach-out timelock,
//     spam or policy block, flagged quality) blocks sends while it lasts and, once
//     it is over, until an inbox admin confirms. Coming back right after a ban is
//     how numbers get banned for good, so a person decides.
//
// Each opening, extension, release and confirmation is logged and kept in the table.

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/zerodha/logf"
)

// Severities of a restriction.
const (
	SeverityThrottle    = "throttle"
	SeverityRestriction = "restriction"
)

// Signal kinds. Each one is also the code the UI shows the reason for.
const (
	SignalTemporaryBan      = "temporary_ban"
	SignalAccountBanned     = "account_banned"
	SignalReachoutTimelock  = "reachout_timelock"
	SignalSpamFlagged       = "spam_flagged"
	SignalPolicyBlocked     = "policy_blocked"
	SignalAccountLocked     = "account_locked"
	SignalAccountRestricted = "account_restricted"
	SignalQualityFlagged    = "quality_flagged"
	SignalQualityDowngraded = "quality_downgraded"
	SignalRateLimited       = "rate_limited"
	SignalFailureRate       = "failure_rate"
	SignalUndelivered       = "undelivered"
)

// ConnectionStopped is the kind of a block that waits for an admin because WhatsApp closed the connection for good.
const ConnectionStopped = "connection_stopped"

// Block codes that are not signals.
const (
	BlockUnlinked             = "unlinked"
	BlockNotConnected         = "not_connected"
	BlockAwaitingConfirmation = "awaiting_confirmation"
	BlockHourlyLimit          = "hourly_limit"
	BlockDailyLimit           = "daily_limit"
	BlockCheckFailed          = "check_failed"
)

type signalSpec struct {
	severity string
	// How long the signal blocks sends when it does not say itself.
	duration time.Duration
}

var signalSpecs = map[string]signalSpec{
	SignalTemporaryBan:      {SeverityRestriction, 24 * time.Hour},
	SignalAccountBanned:     {SeverityRestriction, 72 * time.Hour},
	SignalReachoutTimelock:  {SeverityRestriction, 24 * time.Hour},
	SignalSpamFlagged:       {SeverityRestriction, 24 * time.Hour},
	SignalPolicyBlocked:     {SeverityRestriction, 24 * time.Hour},
	SignalAccountLocked:     {SeverityRestriction, 72 * time.Hour},
	SignalAccountRestricted: {SeverityRestriction, 24 * time.Hour},
	SignalQualityFlagged:    {SeverityRestriction, 24 * time.Hour},
	SignalQualityDowngraded: {SeverityThrottle, 24 * time.Hour},
	SignalRateLimited:       {SeverityThrottle, time.Hour},
	SignalFailureRate:       {SeverityThrottle, time.Hour},
	SignalUndelivered:       {SeverityThrottle, 2 * time.Hour},
}

// Failed linked sends in the last failureWindow that open a failure_rate throttle:
// at least failureMinCount, and at least failureMinRatio of all sends.
const (
	failureWindow   = time.Hour
	failureMinCount = 5
	failureMinRatio = 0.3
)

// Linked sends between undeliveredMaxAge and undeliveredMinAge old with no delivery
// receipt: many people blocking the number, or WhatsApp holding its messages back.
const (
	undeliveredMinAge   = 30 * time.Minute
	undeliveredMaxAge   = 6 * time.Hour
	undeliveredMinCount = 10
	undeliveredMinRatio = 0.5
)

// New recipients the linked device may message. Messaging many people who have
// not written in a day is the first reason WhatsApp gives for its bans (code 101).
// A recipient already messaged by the device in the last day does not count again.
const (
	newRecipientsPerHour = 15
	newRecipientsPerDay  = 80
)

// Pause between two linked device sends of one number, plus a random part, so a
// burst of replies does not leave at machine speed.
const (
	sendGapMin    = 2 * time.Second
	sendGapJitter = 2 * time.Second
)

// ErrRestrictionInForce is returned when an admin tries to resume linked device
// sends while a restriction still lasts.
var ErrRestrictionInForce = errors.New("a restriction of the WhatsApp number is still in force")

// Restriction is one episode of a signal on an inbox's number.
type Restriction struct {
	ID         int64      `db:"id" json:"id"`
	InboxID    int        `db:"inbox_id" json:"inbox_id"`
	Kind       string     `db:"kind" json:"kind"`
	Severity   string     `db:"severity" json:"severity"`
	Detail     string     `db:"detail" json:"detail"`
	StartedAt  time.Time  `db:"started_at" json:"started_at"`
	EndsAt     time.Time  `db:"ends_at" json:"ends_at"`
	LiftedAt   *time.Time `db:"lifted_at" json:"lifted_at"`
	ResolvedAt *time.Time `db:"resolved_at" json:"resolved_at"`
	ResolvedBy string     `db:"resolved_by" json:"resolved_by"`
}

// inForce reports whether the restriction still blocks on its own, before any confirmation.
func (r Restriction) inForce(now time.Time) bool {
	return r.ResolvedAt == nil && r.LiftedAt == nil && now.Before(r.EndsAt)
}

// Verdict says whether the linked device may send now, and if not, why.
type Verdict struct {
	Allowed bool `json:"allowed"`
	// Code is a signal kind or a Block* code.
	Code string `json:"code,omitempty"`
	// Kind is the signal behind awaiting_confirmation.
	Kind   string     `json:"kind,omitempty"`
	Detail string     `json:"detail,omitempty"`
	Until  *time.Time `json:"until,omitempty"`
	// AutoResume is set when linked device sends come back on their own at Until.
	AutoResume bool `json:"auto_resume"`
}

var allowed = Verdict{Allowed: true, AutoResume: true}

// BlockedError is returned by a linked device send the number's state refused.
type BlockedError struct {
	Verdict Verdict
}

func (e *BlockedError) Error() string {
	msg := "WhatsApp linked device sends are blocked: " + e.Verdict.Code
	if e.Verdict.Kind != "" {
		msg += " (" + e.Verdict.Kind + ")"
	}
	if e.Verdict.Detail != "" {
		msg += ": " + e.Verdict.Detail
	}
	return msg
}

func (e *BlockedError) Unwrap() error {
	if e.Verdict.Code == BlockUnlinked || e.Verdict.Code == BlockNotConnected {
		return ErrNotReady
	}
	return nil
}

// evaluate decides from an inbox's unresolved restrictions. A restriction in force
// comes first, then one waiting for confirmation, then a throttle. expired lists the
// throttles that ran out and are to be released.
func evaluate(rs []Restriction, now time.Time) (v Verdict, expired []int64) {
	var restriction, throttle *Restriction
	var awaiting *Restriction
	for i := range rs {
		r := &rs[i]
		if r.ResolvedAt != nil {
			continue
		}
		if r.inForce(now) {
			if r.Severity == SeverityRestriction {
				if restriction == nil || r.EndsAt.After(restriction.EndsAt) {
					restriction = r
				}
			} else if throttle == nil || r.EndsAt.After(throttle.EndsAt) {
				throttle = r
			}
			continue
		}
		if r.Severity == SeverityThrottle {
			expired = append(expired, r.ID)
			continue
		}
		if awaiting == nil || r.StartedAt.After(awaiting.StartedAt) {
			awaiting = r
		}
	}
	switch {
	case restriction != nil:
		until := restriction.EndsAt
		return Verdict{Code: restriction.Kind, Detail: restriction.Detail, Until: &until}, expired
	case awaiting != nil:
		return Verdict{Code: BlockAwaitingConfirmation, Kind: awaiting.Kind, Detail: awaiting.Detail}, expired
	case throttle != nil:
		until := throttle.EndsAt
		return Verdict{Code: throttle.Kind, Detail: throttle.Detail, Until: &until, AutoResume: true}, expired
	}
	return allowed, expired
}

// recipientVerdict applies the new-recipient limits. sentBefore is set when the
// device already messaged this recipient in the last day.
func recipientVerdict(sentBefore bool, lastHour, lastDay int, now time.Time) Verdict {
	if sentBefore {
		return allowed
	}
	if lastDay >= newRecipientsPerDay {
		until := now.Add(24 * time.Hour)
		return Verdict{Code: BlockDailyLimit, Detail: fmt.Sprintf("%d/%d", lastDay, newRecipientsPerDay), Until: &until, AutoResume: true}
	}
	if lastHour >= newRecipientsPerHour {
		until := now.Add(time.Hour)
		return Verdict{Code: BlockHourlyLimit, Detail: fmt.Sprintf("%d/%d", lastHour, newRecipientsPerHour), Until: &until, AutoResume: true}
	}
	return allowed
}

// undeliveredSignal reports whether too many recent sends got no delivery receipt.
func undeliveredSignal(total, undelivered int) bool {
	return total >= undeliveredMinCount && float64(undelivered) >= undeliveredMinRatio*float64(total)
}

// sendGap is how long a send waits after the previous one of the same number.
func sendGap(last, now time.Time, jitter time.Duration) time.Duration {
	if last.IsZero() {
		return 0
	}
	wait := last.Add(sendGapMin + jitter).Sub(now)
	if wait < 0 {
		return 0
	}
	return wait
}

func randomJitter() time.Duration {
	return time.Duration(rand.Int64N(int64(sendGapJitter)))
}

// healthStore keeps restrictions.
type healthStore interface {
	unresolved() ([]Restriction, error)
	insert(r *Restriction) error
	save(r Restriction) error
	recent(inboxID, limit int) ([]Restriction, error)
}

type sendOutcome struct {
	at     time.Time
	failed bool
}

// health holds the unresolved restrictions of every inbox in memory, backed by the store.
type health struct {
	mu       sync.Mutex
	store    healthStore
	lo       *logf.Logger
	now      func() time.Time
	open     map[int][]Restriction
	outcomes map[int][]sendOutcome
}

func newHealth(store healthStore, lo *logf.Logger, now func() time.Time) (*health, error) {
	h := &health{store: store, lo: lo, now: now, open: map[int][]Restriction{}, outcomes: map[int][]sendOutcome{}}
	rs, err := store.unresolved()
	if err != nil {
		return nil, err
	}
	for _, r := range rs {
		h.open[r.InboxID] = append(h.open[r.InboxID], r)
	}
	return h, nil
}

// report opens a restriction of the kind, or extends the one already open. A zero
// until takes the kind's default duration.
func (h *health) report(inboxID int, kind, detail string, until time.Time) {
	spec, ok := signalSpecs[kind]
	if !ok {
		h.lo.Error("unknown whatsapp number signal", "kind", kind)
		return
	}
	now := h.now()
	if until.IsZero() || !until.After(now) {
		until = now.Add(spec.duration)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for i, r := range h.open[inboxID] {
		if r.Kind != kind || r.ResolvedAt != nil {
			continue
		}
		changed := false
		if until.After(r.EndsAt) {
			r.EndsAt = until
			changed = true
		}
		if r.LiftedAt != nil {
			// The signal came back before anyone resumed.
			r.LiftedAt = nil
			changed = true
		}
		if detail != "" && detail != r.Detail {
			r.Detail = detail
			changed = true
		}
		if !changed {
			return
		}
		if err := h.store.save(r); err != nil {
			h.lo.Error("error extending whatsapp number restriction", "inbox_id", inboxID, "kind", kind, "error", err)
		}
		h.open[inboxID][i] = r
		h.lo.Warn("whatsapp number restriction extended, linked device sends stay blocked", "inbox_id", inboxID, "kind", kind, "severity", r.Severity, "ends_at", r.EndsAt, "detail", r.Detail)
		return
	}
	r := Restriction{InboxID: inboxID, Kind: kind, Severity: spec.severity, Detail: detail, StartedAt: now, EndsAt: until}
	if err := h.store.insert(&r); err != nil {
		h.lo.Error("error storing whatsapp number restriction", "inbox_id", inboxID, "kind", kind, "error", err)
	}
	h.open[inboxID] = append(h.open[inboxID], r)
	h.lo.Warn("whatsapp number restricted, linked device sends blocked", "inbox_id", inboxID, "kind", kind, "severity", spec.severity, "ends_at", until, "detail", detail)
}

// lift records that the signal itself is gone, e.g. Meta unflagged the number.
// A throttle is released; a restriction still waits for confirmation.
func (h *health) lift(inboxID int, kind string) {
	now := h.now()
	h.mu.Lock()
	defer h.mu.Unlock()
	kept := h.open[inboxID][:0]
	for _, r := range h.open[inboxID] {
		if r.Kind != kind || r.LiftedAt != nil {
			kept = append(kept, r)
			continue
		}
		r.LiftedAt = &now
		if r.Severity == SeverityThrottle {
			r.ResolvedAt = &now
			r.ResolvedBy = "auto"
		}
		if err := h.store.save(r); err != nil {
			h.lo.Error("error lifting whatsapp number restriction", "inbox_id", inboxID, "kind", kind, "error", err)
		}
		if r.ResolvedAt != nil {
			h.lo.Info("whatsapp number throttle lifted, linked device sends resume", "inbox_id", inboxID, "kind", kind)
			continue
		}
		h.lo.Warn("whatsapp number restriction lifted, linked device sends wait for an admin to resume them", "inbox_id", inboxID, "kind", kind)
		kept = append(kept, r)
	}
	h.open[inboxID] = kept
}

// verdict decides for an inbox and releases the throttles that ran out.
func (h *health) verdict(inboxID int) Verdict {
	now := h.now()
	h.mu.Lock()
	defer h.mu.Unlock()
	v, expired := evaluate(h.open[inboxID], now)
	if len(expired) > 0 {
		kept := h.open[inboxID][:0]
		for _, r := range h.open[inboxID] {
			if !containsID(expired, r.ID) {
				kept = append(kept, r)
				continue
			}
			r.ResolvedAt = &now
			r.ResolvedBy = "auto"
			if err := h.store.save(r); err != nil {
				h.lo.Error("error releasing whatsapp number throttle", "inbox_id", inboxID, "kind", r.Kind, "error", err)
			}
			h.lo.Info("whatsapp number throttle expired, linked device sends resume", "inbox_id", inboxID, "kind", r.Kind, "started_at", r.StartedAt)
		}
		h.open[inboxID] = kept
	}
	return v
}

// confirm resumes linked device sends after restrictions that are over. It fails
// while one is still in force. A throttle still running is kept.
func (h *health) confirm(inboxID int, by string) error {
	now := h.now()
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, r := range h.open[inboxID] {
		if r.Severity == SeverityRestriction && r.inForce(now) {
			return ErrRestrictionInForce
		}
	}
	kept := h.open[inboxID][:0]
	for _, r := range h.open[inboxID] {
		if r.Severity == SeverityThrottle && r.inForce(now) {
			kept = append(kept, r)
			continue
		}
		r.ResolvedAt = &now
		r.ResolvedBy = by
		if err := h.store.save(r); err != nil {
			h.lo.Error("error resolving whatsapp number restriction", "inbox_id", inboxID, "kind", r.Kind, "error", err)
		}
		h.lo.Warn("whatsapp number restriction resolved by an admin, linked device sends resume", "inbox_id", inboxID, "kind", r.Kind, "by", by, "started_at", r.StartedAt)
	}
	h.open[inboxID] = kept
	return nil
}

// hasOpen reports whether an unresolved restriction of one of the kinds exists.
func (h *health) hasOpen(inboxID int, kinds ...string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, r := range h.open[inboxID] {
		for _, k := range kinds {
			if r.Kind == k {
				return true
			}
		}
	}
	return false
}

// recordOutcome counts a linked device send and opens a failure_rate throttle
// when too many of the last hour's sends failed.
func (h *health) recordOutcome(inboxID int, failed bool) {
	now := h.now()
	h.mu.Lock()
	list := append(h.outcomes[inboxID], sendOutcome{at: now, failed: failed})
	cut := 0
	for cut < len(list) && now.Sub(list[cut].at) > failureWindow {
		cut++
	}
	list = list[cut:]
	h.outcomes[inboxID] = list
	fails := 0
	for _, o := range list {
		if o.failed {
			fails++
		}
	}
	total := len(list)
	h.mu.Unlock()
	if failed && fails >= failureMinCount && float64(fails) >= failureMinRatio*float64(total) {
		h.report(inboxID, SignalFailureRate, fmt.Sprintf("%d/%d", fails, total), time.Time{})
	}
}

func (h *health) recent(inboxID, limit int) []Restriction {
	rs, err := h.store.recent(inboxID, limit)
	if err != nil {
		h.lo.Error("error listing whatsapp number restrictions", "inbox_id", inboxID, "error", err)
		return nil
	}
	return rs
}

func (h *health) inboxes() []int {
	h.mu.Lock()
	defer h.mu.Unlock()
	ids := make([]int, 0, len(h.open))
	for id, rs := range h.open {
		if len(rs) > 0 {
			ids = append(ids, id)
		}
	}
	sort.Ints(ids)
	return ids
}

func containsID(ids []int64, id int64) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}

// CloudAPISignal maps a Cloud API error code, from a send or a failed status,
// to a signal about the number. Errors about one message or one recipient are none.
func CloudAPISignal(code int) (kind string, ok bool) {
	switch code {
	case 131048: // Spam rate limit hit: too many previous messages blocked or flagged.
		return SignalSpamFlagged, true
	case 368: // Temporarily blocked for policy violations.
		return SignalPolicyBlocked, true
	case 131031: // Business account locked.
		return SignalAccountLocked, true
	case 130429, 80007: // Throughput or WABA rate limit.
		return SignalRateLimited, true
	}
	return "", false
}

// WebhookSignal maps a phone_number_quality_update or account_update webhook event
// to a signal, or to the lifting of one.
func WebhookSignal(field, event, detail string) (kind string, lift bool, ok bool) {
	event = strings.ToUpper(strings.TrimSpace(event))
	switch field {
	case "phone_number_quality_update":
		switch event {
		case "FLAGGED":
			return SignalQualityFlagged, false, true
		case "UNFLAGGED":
			return SignalQualityFlagged, true, true
		case "DOWNGRADE":
			return SignalQualityDowngraded, false, true
		case "UPGRADE":
			return SignalQualityDowngraded, true, true
		}
	case "account_update":
		switch event {
		case "ACCOUNT_RESTRICTION":
			return SignalAccountRestricted, false, true
		case "ACCOUNT_VIOLATION":
			return SignalPolicyBlocked, false, true
		case "DISABLED_UPDATE":
			if strings.EqualFold(detail, "REINSTATE") {
				return SignalAccountBanned, true, true
			}
			return SignalAccountBanned, false, true
		}
	}
	return "", false, false
}
