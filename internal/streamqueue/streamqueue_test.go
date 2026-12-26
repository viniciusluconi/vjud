package streamqueue

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/zerodha/logf"
)

func TestQueueProcessesAndAcks(t *testing.T) {
	mr := miniredis.RunT(t)
	var got int64
	done := make(chan struct{}, 3)
	q := testQueue(t, mr, Opts{
		Workers: 2,
		Handler: func(_ context.Context, _ []byte) error {
			atomic.AddInt64(&got, 1)
			done <- struct{}{}
			return nil
		},
	})

	for range 3 {
		if err := q.Enqueue(context.Background(), []byte("x")); err != nil {
			t.Fatalf("Enqueue: %v", err)
		}
	}

	go q.Run()
	defer q.Close()

	for range 3 {
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Fatalf("timed out, processed %d/3", atomic.LoadInt64(&got))
		}
	}
	if n := atomic.LoadInt64(&got); n != 3 {
		t.Fatalf("processed %d, want 3", n)
	}
	waitFor(t, func() bool { return pendingCount(t, q) == 0 }, "pending should drain to 0")
}

func TestQueueRetriesPendingUntilSuccess(t *testing.T) {
	mr := miniredis.RunT(t)
	var attempts int64
	q := testQueue(t, mr, Opts{
		Workers:      1,
		ClaimMinIdle: 10 * time.Millisecond,
		Handler: func(_ context.Context, _ []byte) error {
			if atomic.AddInt64(&attempts, 1) < 3 {
				return errors.New("transient failure")
			}
			return nil
		},
	})

	if err := q.Enqueue(context.Background(), []byte("x")); err != nil {
		t.Fatalf("Enqueue: %v", err)
	}

	msg := readOne(t, q, "w0")
	q.process("w0", msg)
	if pendingCount(t, q) != 1 {
		t.Fatalf("entry should stay pending after a failed handler")
	}

	for range 2 {
		time.Sleep(25 * time.Millisecond)
		q.reclaimOnce()
	}

	if n := atomic.LoadInt64(&attempts); n != 3 {
		t.Fatalf("attempts = %d, want 3 (1 initial + 2 reclaim)", n)
	}
	if c := pendingCount(t, q); c != 0 {
		t.Fatalf("pending = %d, want 0 after success", c)
	}
}

func TestQueueDeadLettersAfterMaxAttempts(t *testing.T) {
	mr := miniredis.RunT(t)
	var attempts int64
	q := testQueue(t, mr, Opts{
		Workers:      1,
		MaxAttempts:  1,
		ClaimMinIdle: 10 * time.Millisecond,
		Handler: func(_ context.Context, _ []byte) error {
			atomic.AddInt64(&attempts, 1)
			return errors.New("always fails")
		},
	})

	if err := q.Enqueue(context.Background(), []byte("poison")); err != nil {
		t.Fatalf("Enqueue: %v", err)
	}

	msg := readOne(t, q, "w0")
	q.process("w0", msg)

	for range 4 {
		time.Sleep(25 * time.Millisecond)
		q.reclaimOnce()
		if pendingCount(t, q) == 0 {
			break
		}
	}

	if c := pendingCount(t, q); c != 0 {
		t.Fatalf("pending = %d, want 0 after dead-letter", c)
	}
	if n := atomic.LoadInt64(&attempts); n != 1 {
		t.Fatalf("handler ran %d times, want 1 (MaxAttempts=1 must be honored exactly)", n)
	}
	deadLen, err := q.rd.XLen(context.Background(), q.deadStream).Result()
	if err != nil {
		t.Fatalf("XLen dead: %v", err)
	}
	if deadLen != 1 {
		t.Fatalf("dead-letter stream length = %d, want 1", deadLen)
	}
}

func TestQueueSurvivesRestart(t *testing.T) {
	mr := miniredis.RunT(t)
	addr := mr.Addr()
	stream, group := "test:restart", "g"

	producer, err := New(Opts{
		Redis: redis.NewClient(&redis.Options{Addr: addr}), Logger: ptrLogger(),
		Stream: stream, Group: group, Handler: func(context.Context, []byte) error { return nil },
	})
	if err != nil {
		t.Fatalf("New producer: %v", err)
	}
	if err := producer.Enqueue(context.Background(), []byte("queued-before-start")); err != nil {
		t.Fatalf("Enqueue: %v", err)
	}

	var got []byte
	var mu sync.Mutex
	processed := make(chan struct{}, 1)
	consumer := testQueue(t, mr, Opts{
		Stream: stream, Group: group, Workers: 1,
		Handler: func(_ context.Context, payload []byte) error {
			mu.Lock()
			got = append([]byte(nil), payload...)
			mu.Unlock()
			processed <- struct{}{}
			return nil
		},
	})
	go consumer.Run()
	defer consumer.Close()

	select {
	case <-processed:
	case <-time.After(5 * time.Second):
		t.Fatal("entry enqueued before the consumer started was never processed")
	}
	mu.Lock()
	defer mu.Unlock()
	if string(got) != "queued-before-start" {
		t.Fatalf("got %q, want %q", got, "queued-before-start")
	}
}

// What the run before left halfway comes first, in the order it arrived, without waiting for claimMinIdle.
func TestQueueRecoversAtStart(t *testing.T) {
	mr := miniredis.RunT(t)
	var mu sync.Mutex
	var got []string
	q := testQueue(t, mr, Opts{
		Workers:      3,
		ClaimMinIdle: time.Hour,
		Handler: func(_ context.Context, payload []byte) error {
			mu.Lock()
			defer mu.Unlock()
			got = append(got, string(payload))
			return nil
		},
	})
	var want []string
	for i := range 2*defaultBatch + 3 {
		want = append(want, strconv.Itoa(i))
		if err := q.Enqueue(t.Context(), []byte(strconv.Itoa(i))); err != nil {
			t.Fatal(err)
		}
		if i < 2*defaultBatch+1 {
			// Any worker of the run before may have taken it, one no longer there included.
			readOne(t, q, "consumer:"+strconv.Itoa(i%5))
		}
	}
	go q.Run()
	defer q.Close()
	waitFor(t, func() bool { mu.Lock(); defer mu.Unlock(); return len(got) == len(want) }, "everything should be processed")
	mu.Lock()
	defer mu.Unlock()
	if !slices.Equal(got[:2*defaultBatch+1], want[:2*defaultBatch+1]) {
		t.Fatalf("out of order: %v", got)
	}
}

// The workers stop waiting when an old entry takes long, and what they read from then on is theirs.
func TestQueueRecoveryLeavesNewEntriesToTheWorkers(t *testing.T) {
	var q *Queue
	var got []string
	q = testQueue(t, miniredis.RunT(t), Opts{
		ClaimMinIdle: time.Hour,
		Handler: func(_ context.Context, payload []byte) error {
			got = append(got, string(payload))
			if string(payload) == "old" {
				readOne(t, q, "consumer:0")
			}
			return nil
		},
	})
	for _, payload := range []string{"old", "new"} {
		if err := q.Enqueue(t.Context(), []byte(payload)); err != nil {
			t.Fatal(err)
		}
		if payload == "old" {
			readOne(t, q, "consumer:0")
		}
	}
	q.recover()
	if !slices.Equal(got, []string{"old"}) || pendingCount(t, q) != 1 {
		t.Fatalf("processed %v, want only what the run before left", got)
	}
}

// An entry that failed is tried again soon, then further and further apart until claimMinIdle.
func TestQueueRetriesFailuresSoon(t *testing.T) {
	mr := miniredis.RunT(t)
	var attempts atomic.Int32
	failing := atomic.Bool{}
	failing.Store(true)
	q := testQueue(t, mr, Opts{
		ClaimMinIdle: time.Hour,
		Handler: func(context.Context, []byte) error {
			attempts.Add(1)
			if failing.Load() {
				return errors.New("the database is away")
			}
			return nil
		},
	})
	q.retryEvery = 20 * time.Minute
	if err := q.Enqueue(t.Context(), []byte("x")); err != nil {
		t.Fatal(err)
	}
	msg := readOne(t, q, "w0")
	q.process("w0", msg)
	q.retryFailed()
	if attempts.Load() != 1 {
		t.Fatal("tried again before its pause")
	}
	// The pause is over: the entry is due.
	expire := func() {
		f := q.failures[msg.ID]
		f.next = time.Now().Add(-time.Second)
		q.failures[msg.ID] = f
	}
	for i, pause := range []time.Duration{20 * time.Minute, 40 * time.Minute, time.Hour} {
		if got := q.failures[msg.ID].pause; got != pause {
			t.Fatalf("pause %d = %s, want %s", i, got, pause)
		}
		expire()
		q.retryFailed()
	}
	if attempts.Load() != 3 {
		t.Fatalf("%d attempts, want 3: from claimMinIdle on, the reclaim takes over", attempts.Load())
	}

	failing.Store(false)
	q.claim([]string{msg.ID}, 0)
	if len(q.failures) != 0 || pendingCount(t, q) != 0 {
		t.Fatal("a success should leave nothing behind")
	}
}

// A failed entry the stream no longer has is not chased for ever.
func TestQueueForgetsDroppedEntries(t *testing.T) {
	mr := miniredis.RunT(t)
	q := testQueue(t, mr, Opts{ClaimMinIdle: time.Hour, Handler: func(context.Context, []byte) error { return errors.New("no") }})
	q.retryEvery = time.Nanosecond
	if err := q.Enqueue(t.Context(), []byte("x")); err != nil {
		t.Fatal(err)
	}
	msg := readOne(t, q, "w0")
	q.process("w0", msg)
	q.rd.XDel(t.Context(), q.stream, msg.ID)
	time.Sleep(time.Millisecond)
	q.retryFailed()
	if len(q.failures) != 0 {
		t.Fatalf("still chased: %v", q.failures)
	}
}

func TestQueueSurvivesRedisDataLoss(t *testing.T) {
	mr := miniredis.RunT(t)
	got := make(chan string, 1)
	q := testQueue(t, mr, Opts{Workers: 1, Handler: func(_ context.Context, payload []byte) error {
		got <- string(payload)
		return nil
	}})
	mr.FlushAll()
	if err := q.Enqueue(t.Context(), []byte("after")); err != nil {
		t.Fatal(err)
	}
	go q.Run()
	defer q.Close()
	select {
	case payload := <-got:
		if payload != "after" {
			t.Fatalf("got %q", payload)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the stream was never read again")
	}
}

func TestCompareIDs(t *testing.T) {
	ids := []string{"999-0", "1000-2", "1000-10", "1001-0"}
	shuffled := []string{ids[2], ids[0], ids[3], ids[1]}
	slices.SortFunc(shuffled, compareIDs)
	if !slices.Equal(shuffled, ids) {
		t.Fatalf("got %v", shuffled)
	}
}

func waitFor(t *testing.T, cond func() bool, msg string) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("condition not met: %s", msg)
}

func TestNewValidatesOpts(t *testing.T) {
	mr := miniredis.RunT(t)
	rd := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	handler := func(context.Context, []byte) error { return nil }

	tests := []struct {
		name string
		opts Opts
	}{
		{"no redis", Opts{Stream: "s", Group: "g", Handler: handler, Logger: ptrLogger()}},
		{"no stream", Opts{Redis: rd, Group: "g", Handler: handler, Logger: ptrLogger()}},
		{"no group", Opts{Redis: rd, Stream: "s", Handler: handler, Logger: ptrLogger()}},
		{"no handler", Opts{Redis: rd, Stream: "s", Group: "g", Logger: ptrLogger()}},
		{"no logger", Opts{Redis: rd, Stream: "s", Group: "g", Handler: handler}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := New(tc.opts); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
}

func TestNewFailsWhenRedisIsUnreachable(t *testing.T) {
	mr := miniredis.RunT(t)
	rd := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	mr.Close()
	_, err := New(Opts{Redis: rd, Stream: "s", Group: "g", Handler: func(context.Context, []byte) error { return nil }, Logger: ptrLogger()})
	if err == nil {
		t.Fatal("expected an error")
	}
}

// A panicking handler must leave the entry pending rather than take the worker down.
func TestHandlerPanicIsContained(t *testing.T) {
	mr := miniredis.RunT(t)
	q := testQueue(t, mr, Opts{Handler: func(context.Context, []byte) error { panic("boom") }})
	defer q.Close()

	if err := q.Enqueue(context.Background(), []byte("payload")); err != nil {
		t.Fatalf("enqueue: %v", err)
	}
	msg := readOne(t, q, "worker")
	q.process("worker", msg)

	if got := pendingCount(t, q); got != 1 {
		t.Fatalf("expected the entry to stay pending, got %d", got)
	}
}

func TestSleepReturnsOnClose(t *testing.T) {
	mr := miniredis.RunT(t)
	q := testQueue(t, mr, Opts{Handler: func(context.Context, []byte) error { return nil }})

	q.cancel()
	start := time.Now()
	q.sleep(5 * time.Second)
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("sleep ignored the cancelled context, waited %s", elapsed)
	}
}

func testQueue(t *testing.T, mr *miniredis.Miniredis, opts Opts) *Queue {
	t.Helper()
	opts.Redis = redis.NewClient(&redis.Options{Addr: mr.Addr()})
	opts.Logger = ptrLogger()
	if opts.Stream == "" {
		opts.Stream = "test:stream"
	}
	if opts.Group == "" {
		opts.Group = "test:group"
	}
	q, err := New(opts)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return q
}

func ptrLogger() *logf.Logger {
	l := logf.New(logf.Opts{Level: logf.FatalLevel})
	return &l
}

func readOne(t *testing.T, q *Queue, consumer string) redis.XMessage {
	t.Helper()
	res, err := q.rd.XReadGroup(context.Background(), &redis.XReadGroupArgs{
		Group: q.group, Consumer: consumer, Streams: []string{q.stream, ">"}, Count: 1,
	}).Result()
	if err != nil {
		t.Fatalf("XReadGroup: %v", err)
	}
	if len(res) == 0 || len(res[0].Messages) == 0 {
		t.Fatalf("expected one message, got none")
	}
	return res[0].Messages[0]
}

func pendingCount(t *testing.T, q *Queue) int64 {
	t.Helper()
	p, err := q.rd.XPending(context.Background(), q.stream, q.group).Result()
	if err != nil {
		t.Fatalf("XPending: %v", err)
	}
	return p.Count
}

func TestCloseDuringStartupWaitsForWorkers(t *testing.T) {
	for range 50 {
		mr := miniredis.RunT(t)
		q := testQueue(t, mr, Opts{
			Consumer: "c",
			Handler:  func(ctx context.Context, payload []byte) error { return nil },
		})

		done := make(chan struct{})
		go func() {
			q.Run()
			close(done)
		}()
		q.Close()

		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Fatal("Run never returned after Close")
		}
	}
}
