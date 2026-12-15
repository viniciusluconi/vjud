package linked

import (
	"context"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/testutil"
)

func TestHealthDB(t *testing.T) {
	db := testutil.NewDB(t, "whatsapp_linked_health")
	ctx := context.Background()
	if _, err := db.Exec(schema); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(healthSchema); err != nil {
		t.Fatal(err)
	}
	// The schema runs again on every start.
	if _, err := db.Exec(healthSchema); err != nil {
		t.Fatal(err)
	}
	var inboxID int
	if err := db.Get(&inboxID, `INSERT INTO inboxes (channel, name, "from") VALUES ('whatsapp', 'Health', '') RETURNING id`); err != nil {
		t.Fatal(err)
	}

	store := healthDB{ctx: ctx, db: db}
	now := time.Now().UTC().Truncate(time.Second)
	h, err := newHealth(store, testLogger(), func() time.Time { return now })
	if err != nil {
		t.Fatal(err)
	}
	h.report(inboxID, SignalTemporaryBan, "101", now.Add(time.Hour))
	h.report(inboxID, SignalRateLimited, "", time.Time{})
	h2, err := newHealth(store, testLogger(), func() time.Time { return now.Add(2 * time.Hour) })
	if err != nil {
		t.Fatal(err)
	}
	if v := h2.verdict(inboxID); v.Code != BlockAwaitingConfirmation || v.Kind != SignalTemporaryBan {
		t.Fatalf("after restart: %+v", v)
	}
	if err := h2.confirm(inboxID, "Admin (user 1)"); err != nil {
		t.Fatal(err)
	}
	rs, err := store.recent(inboxID, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(rs) != 2 {
		t.Fatalf("history: %+v", rs)
	}
	for _, r := range rs {
		if r.ResolvedAt == nil {
			t.Fatalf("unresolved after confirmation: %+v", r)
		}
		if r.Kind == SignalTemporaryBan && r.ResolvedBy != "Admin (user 1)" {
			t.Fatalf("ban resolved by %q", r.ResolvedBy)
		}
		if r.Kind == SignalRateLimited && r.ResolvedBy != "auto" {
			t.Fatalf("throttle resolved by %q", r.ResolvedBy)
		}
	}
	if open, _ := store.unresolved(); len(open) != 0 {
		t.Fatalf("still open: %+v", open)
	}

	send := func(id, phone string, age time.Duration, delivered bool) {
		t.Helper()
		var at any
		if delivered {
			at = time.Now()
		}
		if _, err := db.Exec(`INSERT INTO whatsapp_linked_sends (wa_message_id, inbox_id, message_uuid, to_phone, created_at, delivered_at)
			VALUES ($1, $2, gen_random_uuid(), $3, NOW() - $4::INTERVAL, $5)`, id, inboxID, phone, pgInterval(age), at); err != nil {
			t.Fatal(err)
		}
	}
	send("A1", "15550000001", 10*time.Minute, true)
	send("A2", "15550000001", 20*time.Minute, false)
	send("A3", "15550000002", 2*time.Hour, false)
	send("A4", "15550000003", 3*time.Hour, true)
	send("A5", "15550000004", 30*time.Hour, false)

	sentBefore, hour, day, err := recipientCounts(ctx, db, inboxID, "15550000002")
	if err != nil {
		t.Fatal(err)
	}
	if !sentBefore || hour != 1 || day != 3 {
		t.Fatalf("counts: sentBefore=%v hour=%d day=%d", sentBefore, hour, day)
	}
	if sentBefore, _, _, _ := recipientCounts(ctx, db, inboxID, "15550000004"); sentBefore {
		t.Fatal("a send older than a day counts as recent")
	}
	total, undelivered, err := deliveryCounts(ctx, db, inboxID)
	if err != nil {
		t.Fatal(err)
	}
	// Only sends between 30 minutes and 6 hours old: A3 and A4.
	if total != 2 || undelivered != 1 {
		t.Fatalf("delivery counts: %d/%d", undelivered, total)
	}
}
