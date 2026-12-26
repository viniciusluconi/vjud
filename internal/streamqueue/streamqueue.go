// Package streamqueue is a durable, at-least-once work queue backed by Redis Streams. Handlers MUST be idempotent.
package streamqueue

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/zerodha/logf"
)

const (
	defaultWorkers      = 4
	defaultMaxAttempts  = 50
	defaultMaxLen       = 100000
	defaultClaimMinIdle = 30 * time.Second
	defaultReclaimEvery = 15 * time.Second
	defaultBlock        = 5 * time.Second
	defaultBatch        = 16
	defaultAckTimeout   = 5 * time.Second
	// How long new entries wait at the start for the ones the run before left halfway.
	defaultRecoverWait = 30 * time.Second

	deadLetterWarnThresh = 1000

	payloadField = "payload"
	origIDField  = "orig_id"
)

// Handler processes one entry. A non-nil error leaves the entry pending for retry, nil acknowledges it.
type Handler func(ctx context.Context, payload []byte) error

// Opts configures a Queue. Redis, Stream, Group, Handler and Logger are required.
type Opts struct {
	Redis        *redis.Client
	Logger       *logf.Logger
	Handler      Handler
	Stream       string
	Group        string
	Consumer     string
	Workers      int
	MaxAttempts  int
	ClaimMinIdle time.Duration
}

// Queue is a single consumer group over one Redis stream, with a dead-letter stream for poison entries.
type Queue struct {
	rd           *redis.Client
	lo           *logf.Logger
	handler      Handler
	stream       string
	deadStream   string
	group        string
	consumer     string
	workers      int
	maxAttempts  int
	claimMinIdle time.Duration
	retryEvery   time.Duration
	recoverWait  time.Duration
	ctx          context.Context
	cancel       context.CancelFunc
	startMu      sync.Mutex
	wg           sync.WaitGroup

	// failures are the entries whose handler failed here. Nobody is working on them, so they are tried again before claimMinIdle.
	failuresMu sync.Mutex
	failures   map[string]failure
}

type failure struct {
	pause time.Duration
	next  time.Time
}

// New creates the consumer group (and stream) if absent and returns a ready Queue. Call Run to start consuming.
func New(opts Opts) (*Queue, error) {
	if opts.Redis == nil {
		return nil, errors.New("streamqueue: redis client is required")
	}
	if opts.Stream == "" || opts.Group == "" {
		return nil, errors.New("streamqueue: stream and group are required")
	}
	if opts.Handler == nil {
		return nil, errors.New("streamqueue: handler is required")
	}
	if opts.Logger == nil {
		return nil, errors.New("streamqueue: logger is required")
	}

	ctx, cancel := context.WithCancel(context.Background())
	q := &Queue{
		rd:           opts.Redis,
		lo:           opts.Logger,
		handler:      opts.Handler,
		stream:       opts.Stream,
		deadStream:   opts.Stream + ":dead",
		group:        opts.Group,
		consumer:     cmp.Or(opts.Consumer, "consumer"),
		workers:      positiveOr(opts.Workers, defaultWorkers),
		maxAttempts:  positiveOr(opts.MaxAttempts, defaultMaxAttempts),
		claimMinIdle: positiveOr(opts.ClaimMinIdle, defaultClaimMinIdle),
		retryEvery:   defaultReclaimEvery,
		recoverWait:  defaultRecoverWait,
		ctx:          ctx,
		cancel:       cancel,
		failures:     make(map[string]failure),
	}

	if err := q.createGroup(); err != nil {
		cancel()
		return nil, fmt.Errorf("streamqueue: creating consumer group: %w", err)
	}
	return q, nil
}

func (q *Queue) createGroup() error {
	if err := q.rd.XGroupCreateMkStream(q.ctx, q.stream, q.group, "0").Err(); err != nil && !strings.Contains(err.Error(), "BUSYGROUP") {
		return err
	}
	return nil
}

// Enqueue appends a payload to the stream. A nil error means the entry is durably stored.
func (q *Queue) Enqueue(ctx context.Context, payload []byte) error {
	return q.rd.XAdd(ctx, &redis.XAddArgs{
		Stream: q.stream,
		MaxLen: defaultMaxLen,
		Approx: true,
		Values: map[string]any{payloadField: payload},
	}).Err()
}

// Run starts the workers and the reclaimer and blocks until Close is called.
func (q *Queue) Run() {
	// Serialised with Close's cancel so its wg.Wait cannot see a zero counter while workers are still registering.
	q.startMu.Lock()
	if q.ctx.Err() == nil {
		recovered := make(chan struct{})
		for i := range q.workers {
			q.wg.Add(1)
			go q.worker(fmt.Sprintf("%s:%d", q.consumer, i), recovered)
		}
		q.wg.Add(1)
		go q.reclaimer(recovered)
	}
	q.startMu.Unlock()
	q.wg.Wait()
}

// Close stops consuming and waits for in-flight handlers to finish. Un-acked entries stay durable for the next start.
func (q *Queue) Close() {
	q.startMu.Lock()
	q.cancel()
	q.startMu.Unlock()
	q.wg.Wait()
}

func (q *Queue) worker(consumer string, recovered <-chan struct{}) {
	defer q.wg.Done()
	select {
	case <-recovered:
	case <-time.After(q.recoverWait):
	case <-q.ctx.Done():
	}
	for {
		if q.ctx.Err() != nil {
			return
		}
		res, err := q.rd.XReadGroup(q.ctx, &redis.XReadGroupArgs{
			Group:    q.group,
			Consumer: consumer,
			Streams:  []string{q.stream, ">"},
			Count:    defaultBatch,
			Block:    defaultBlock,
		}).Result()
		if err != nil {
			if errors.Is(err, redis.Nil) || q.ctx.Err() != nil {
				continue
			}
			q.lo.Error("error reading from stream", "stream", q.stream, "error", err)
			// Redis lost its data, and entries added since then wait in a stream no group reads.
			if strings.HasPrefix(err.Error(), "NOGROUP") {
				if err := q.createGroup(); err != nil {
					q.lo.Error("error creating consumer group again", "stream", q.stream, "error", err)
				}
			}
			q.sleep(time.Second)
			continue
		}
		for _, s := range res {
			for _, msg := range s.Messages {
				if q.ctx.Err() != nil {
					return
				}
				q.process(consumer, msg)
			}
		}
	}
}

func (q *Queue) reclaimer(recovered chan<- struct{}) {
	defer q.wg.Done()
	q.recover()
	close(recovered)
	t := time.NewTicker(q.retryEvery)
	defer t.Stop()
	for {
		select {
		case <-q.ctx.Done():
			return
		case <-t.C:
			q.retryFailed()
			q.reclaimOnce()
		}
	}
}

// recover goes over what the run before left halfway, oldest first. The group has one process, so nobody else is on it.
func (q *Queue) recover() {
	// Only up to the last one now: the workers do not wait forever, and what they read next comes after it.
	left, err := q.rd.XPending(q.ctx, q.stream, q.group).Result()
	if err != nil {
		if q.ctx.Err() == nil {
			q.lo.Error("error reading pending stream entries", "stream", q.stream, "error", err)
		}
		return
	}
	if left.Count == 0 {
		return
	}
	start := "-"
	for q.ctx.Err() == nil {
		pending, err := q.rd.XPendingExt(q.ctx, &redis.XPendingExtArgs{
			Stream: q.stream,
			Group:  q.group,
			Start:  start,
			End:    left.Higher,
			Count:  defaultBatch,
		}).Result()
		if err != nil {
			if !errors.Is(err, redis.Nil) && q.ctx.Err() == nil {
				q.lo.Error("error scanning pending stream entries", "stream", q.stream, "error", err)
			}
			return
		}
		if len(pending) == 0 {
			return
		}
		ids := make([]string, 0, len(pending))
		for _, p := range pending {
			ids = append(ids, p.ID)
		}
		q.claim(ids, 0)
		start = nextID(ids[len(ids)-1])
	}
}

// retryFailed tries again the entries that failed here and waited their pause.
func (q *Queue) retryFailed() {
	var due []string
	q.failuresMu.Lock()
	for id, f := range q.failures {
		if f.pause < q.claimMinIdle && !time.Now().Before(f.next) {
			due = append(due, id)
		}
	}
	q.failuresMu.Unlock()
	if len(due) == 0 {
		return
	}
	slices.SortFunc(due, compareIDs)
	q.claim(due, 0)
}

// noteFailure doubles the pause of an entry each time it fails. From claimMinIdle on, reclaimOnce takes it.
func (q *Queue) noteFailure(id string) {
	q.failuresMu.Lock()
	defer q.failuresMu.Unlock()
	pause := min(max(q.retryEvery, 2*q.failures[id].pause), q.claimMinIdle)
	q.failures[id] = failure{pause: pause, next: time.Now().Add(pause)}
}

func (q *Queue) forgetFailure(id string) {
	q.failuresMu.Lock()
	defer q.failuresMu.Unlock()
	delete(q.failures, id)
}

func (q *Queue) reclaimOnce() {
	pending, err := q.rd.XPendingExt(q.ctx, &redis.XPendingExtArgs{
		Stream: q.stream,
		Group:  q.group,
		Idle:   q.claimMinIdle,
		Start:  "-",
		End:    "+",
		Count:  defaultBatch,
	}).Result()
	if err != nil {
		if !errors.Is(err, redis.Nil) && q.ctx.Err() == nil {
			q.lo.Error("error scanning pending stream entries", "stream", q.stream, "error", err)
		}
		return
	}

	var retry, dead []string
	for _, p := range pending {
		if int(p.RetryCount) >= q.maxAttempts {
			dead = append(dead, p.ID)
		} else {
			retry = append(retry, p.ID)
		}
	}

	if len(dead) > 0 {
		q.deadLetter(dead)
	}
	if len(retry) > 0 {
		q.claim(retry, q.claimMinIdle)
	}
}

// claim takes over entries that stayed pending and processes them.
func (q *Queue) claim(ids []string, minIdle time.Duration) {
	msgs, err := q.rd.XClaim(q.ctx, &redis.XClaimArgs{
		Stream:   q.stream,
		Group:    q.group,
		Consumer: q.consumer + ":reclaim",
		MinIdle:  minIdle,
		Messages: ids,
	}).Result()
	if err != nil {
		if q.ctx.Err() == nil {
			q.lo.Error("error claiming pending stream entries", "stream", q.stream, "error", err)
		}
		return
	}
	if minIdle == 0 && len(msgs) < len(ids) {
		// The stream dropped them.
		for _, id := range ids {
			if !slices.ContainsFunc(msgs, func(msg redis.XMessage) bool { return msg.ID == id }) {
				q.forgetFailure(id)
			}
		}
	}
	for _, msg := range msgs {
		if q.ctx.Err() != nil {
			return
		}
		q.process(q.consumer+":reclaim", msg)
	}
}

// nextID returns the lowest stream ID after id.
func nextID(id string) string {
	ms, seq, _ := strings.Cut(id, "-")
	n, _ := strconv.ParseUint(seq, 10, 64)
	return ms + "-" + strconv.FormatUint(n+1, 10)
}

// compareIDs orders "<milliseconds>-<sequence>" as the stream does.
func compareIDs(a, b string) int {
	aMS, aSeq, _ := strings.Cut(a, "-")
	bMS, bSeq, _ := strings.Cut(b, "-")
	return cmp.Or(cmp.Compare(len(aMS), len(bMS)), cmp.Compare(aMS, bMS), cmp.Compare(len(aSeq), len(bSeq)), cmp.Compare(aSeq, bSeq))
}

func (q *Queue) deadLetter(ids []string) {
	msgs, err := q.rd.XClaim(q.ctx, &redis.XClaimArgs{
		Stream:   q.stream,
		Group:    q.group,
		Consumer: q.consumer + ":dead",
		MinIdle:  q.claimMinIdle,
		Messages: ids,
	}).Result()
	if err != nil {
		if q.ctx.Err() == nil {
			q.lo.Error("error claiming dead stream entries", "stream", q.stream, "error", err)
		}
		return
	}
	for _, msg := range msgs {
		if err := q.rd.XAdd(q.ctx, &redis.XAddArgs{
			Stream: q.deadStream,
			Values: map[string]any{payloadField: msg.Values[payloadField], origIDField: msg.ID},
		}).Err(); err != nil {
			q.lo.Error("error moving entry to dead-letter stream", "stream", q.stream, "dead_stream", q.deadStream, "id", msg.ID, "error", err)
			continue
		}
		if err := q.rd.XAck(q.ctx, q.stream, q.group, msg.ID).Err(); err == nil {
			q.rd.XDel(q.ctx, q.stream, msg.ID)
		}
		q.forgetFailure(msg.ID)
		q.lo.Error("stream entry dead-lettered, check and fix the issue", "stream", q.stream, "dead_stream", q.deadStream, "id", msg.ID, "max_attempts", q.maxAttempts)
	}
	deadLetterLen := q.rd.XLen(q.ctx, q.deadStream).Val()
	if deadLetterLen > deadLetterWarnThresh {
		q.lo.Warn("DEAD-LETTER QUEUE OVERFLOW - ENTRIES CONSUMING REDIS MEMORY", "stream", q.stream, "dead_stream", q.deadStream, "dead_letter_count", deadLetterLen, "threshold", deadLetterWarnThresh)
	}
}

func (q *Queue) process(consumer string, msg redis.XMessage) {
	payload, _ := msg.Values[payloadField].(string)
	if err := q.invoke([]byte(payload)); err != nil {
		q.lo.Warn("stream handler failed, entry left pending for retry", "stream", q.stream, "consumer", consumer, "id", msg.ID, "error", err)
		q.noteFailure(msg.ID)
		return
	}
	q.forgetFailure(msg.ID)
	// Ack on a detached context so a handler that finished as shutdown cancelled q.ctx still releases the entry.
	ackCtx, cancel := context.WithTimeout(context.Background(), defaultAckTimeout)
	defer cancel()
	if err := q.rd.XAck(ackCtx, q.stream, q.group, msg.ID).Err(); err != nil {
		q.lo.Error("error acking stream entry", "stream", q.stream, "id", msg.ID, "error", err)
		return
	}
	q.rd.XDel(ackCtx, q.stream, msg.ID)
}

func (q *Queue) invoke(payload []byte) (err error) {
	defer func() {
		if rec := recover(); rec != nil {
			q.lo.Error("stream handler panicked", "stream", q.stream, "panic", rec, "stack", string(debug.Stack()))
			err = fmt.Errorf("streamqueue: handler panic: %v", rec)
		}
	}()
	return q.handler(q.ctx, payload)
}

func (q *Queue) sleep(d time.Duration) {
	select {
	case <-q.ctx.Done():
	case <-time.After(d):
	}
}

func positiveOr[T ~int | ~int64](v, fallback T) T {
	if v <= 0 {
		return fallback
	}
	return v
}
