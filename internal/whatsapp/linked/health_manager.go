package linked

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
)

// Health is an inbox's number state for the admin page.
type Health struct {
	Verdict      Verdict       `json:"verdict"`
	Restrictions []Restriction `json:"restrictions"`
}

// SendCheck decides whether the linked device may send now, to toPhone when given.
// It is checked when a message is queued and again right before it leaves.
func (m *Manager) SendCheck(inboxID int, toPhone string) Verdict {
	// A ban or restriction explains a dropped connection better than the connection does.
	if v := m.health.verdict(inboxID); !v.Allowed {
		return v
	}
	if v := m.connectionVerdict(inboxID); !v.Allowed {
		return v
	}
	if phone := normalizePhone(toPhone); phone != "" {
		sentBefore, lastHour, lastDay, err := recipientCounts(m.ctx, m.db, inboxID, phone)
		if err != nil {
			// Without the counts the limits cannot be checked: refuse rather than guess.
			m.lo.Error("error counting whatsapp linked device recipients", "inbox_id", inboxID, "error", err)
			return Verdict{Code: BlockCheckFailed, AutoResume: true}
		}
		if v := recipientVerdict(sentBefore, lastHour, lastDay, time.Now()); !v.Allowed {
			return v
		}
	}
	return allowed
}

func (m *Manager) connectionVerdict(inboxID int) Verdict {
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	if !ok {
		return Verdict{Code: BlockUnlinked}
	}
	if s.client.IsConnected() && s.client.IsLoggedIn() {
		return allowed
	}
	m.mu.Lock()
	detail, stopped := s.err, s.stopped
	m.mu.Unlock()
	if stopped {
		return Verdict{Code: BlockAwaitingConfirmation, Kind: ConnectionStopped, Detail: detail}
	}
	return Verdict{Code: BlockNotConnected, Detail: detail, AutoResume: true}
}

// Health returns the inbox's verdict and latest restrictions.
func (m *Manager) Health(inboxID int) Health {
	return Health{Verdict: m.SendCheck(inboxID, ""), Restrictions: m.health.recent(inboxID, 10)}
}

// ConfirmResume lets the linked device send again after restrictions that are
// over, and reconnects a device a ban or WhatsApp left disconnected. by names the admin.
func (m *Manager) ConfirmResume(inboxID int, by string) error {
	if err := m.health.confirm(inboxID, by); err != nil {
		return err
	}
	m.mu.Lock()
	s, ok := m.sessions[inboxID]
	m.mu.Unlock()
	if ok && !s.client.IsConnected() && s.client.Store.ID != nil {
		m.setState(s, StateConnecting, "")
		go m.connect(inboxID, s)
	}
	return nil
}

// ReportCloudAPIError takes a Cloud API error code, from a send or a failed
// delivery status, as a signal about the number when it is one.
func (m *Manager) ReportCloudAPIError(inboxID, code int, detail string) {
	kind, ok := CloudAPISignal(code)
	if !ok {
		return
	}
	m.lo.Warn("whatsapp cloud api reported a problem with the number", "inbox_id", inboxID, "code", code, "kind", kind, "detail", detail)
	m.health.report(inboxID, kind, fmt.Sprintf("%d: %s", code, detail), time.Time{})
}

// ReportWebhook takes a phone_number_quality_update or account_update event.
func (m *Manager) ReportWebhook(inboxID int, field, event, detail string, until time.Time) {
	kind, lift, ok := WebhookSignal(field, event, detail)
	if !ok {
		return
	}
	if lift {
		m.health.lift(inboxID, kind)
		return
	}
	text := event
	if detail != "" {
		text += ": " + detail
	}
	m.health.report(inboxID, kind, text, until)
}

// watchHealth checks the delivery rate of every linked number and releases
// expired throttles, so both are logged when they happen and not at the next send.
func (m *Manager) watchHealth(stop context.Context) {
	t := time.NewTicker(healthCheckInterval)
	defer t.Stop()
	for {
		select {
		case <-stop.Done():
			return
		case <-t.C:
		}
		m.mu.Lock()
		ids := make([]int, 0, len(m.sessions))
		for id := range m.sessions {
			ids = append(ids, id)
		}
		m.mu.Unlock()
		for _, id := range ids {
			total, undelivered, err := deliveryCounts(m.ctx, m.db, id)
			if err != nil {
				if stop.Err() == nil {
					m.lo.Error("error counting whatsapp linked device deliveries", "inbox_id", id, "error", err)
				}
				continue
			}
			if undeliveredSignal(total, undelivered) {
				m.health.report(id, SignalUndelivered, fmt.Sprintf("%d/%d", undelivered, total), time.Time{})
			}
		}
		for _, id := range m.health.inboxes() {
			m.health.verdict(id)
		}
	}
}

// isRateLimit reports whether WhatsApp refused a request for going too fast.
func isRateLimit(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, whatsmeow.ErrIQRateOverLimit) {
		return true
	}
	msg := err.Error()
	return strings.Contains(msg, "rate-overlimit") ||
		(errors.Is(err, whatsmeow.ErrServerReturnedError) && strings.HasSuffix(msg, " 429"))
}

func pgInterval(d time.Duration) string {
	return fmt.Sprintf("%d seconds", int(d.Seconds()))
}
