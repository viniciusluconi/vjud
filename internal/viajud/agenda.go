package viajud

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"time"
)

const (
	readingCheck = 30 * time.Second
	// requestTTL is how long "update all" waits for a court whose browser is busy.
	requestTTL = 30 * time.Minute
)

// failureWaits are the minutes before trying again after each consecutive failure.
var failureWaits = []int{2, 5, 10, 20}

// readingState holds the pending "update all" requests.
type readingState struct {
	mu        sync.Mutex
	requested map[string]time.Time
	wake      chan struct{}
}

func (r *readingState) poke() {
	select {
	case r.wake <- struct{}{}:
	default:
	}
}

func (r *readingState) isRequested(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	_, ok := r.requested[id]
	return ok
}

// plan is the automatic reading schedule. The minutes are of the office's day; an equal start and end mean all day.
type plan struct {
	every      time.Duration
	start, end int
}

func (m *Manager) readingPlan() plan {
	p := plan{every: time.Duration(m.configInt("lista_auto_min")) * time.Minute}
	a, errA := time.Parse("15:04", m.config("lista_auto_inicio"))
	b, errB := time.Parse("15:04", m.config("lista_auto_fim"))
	if errA == nil && errB == nil {
		p.start, p.end = a.Hour()*60+a.Minute(), b.Hour()*60+b.Minute()
	}
	return p
}

func (p plan) allDay() bool { return p.start == p.end }

// open reports whether t is within the hours of automatic reading, which may cross midnight.
func (p plan) open(t time.Time) bool {
	if p.allDay() {
		return true
	}
	t = t.In(officeZone)
	min := t.Hour()*60 + t.Minute()
	if p.start < p.end {
		return p.start <= min && min < p.end
	}
	return min >= p.start || min < p.end
}

// adjust returns the first moment from t on within the reading hours.
func (p plan) adjust(t time.Time) time.Time {
	if p.open(t) {
		return t
	}
	l := t.In(officeZone)
	s := time.Date(l.Year(), l.Month(), l.Day(), p.start/60, p.start%60, 0, 0, officeZone)
	if !s.After(l) {
		s = s.AddDate(0, 0, 1)
	}
	return s
}

// next is when the list is due, ignoring the reading hours. It is zero when nobody will read it by itself:
// reading is off, there is no login, or the court refused it and repeating could lock the account.
func (p plan) next(s System, r listRow) time.Time {
	if p.every == 0 || !s.Configured || s.suspended() {
		return time.Time{}
	}
	if r.Failures > 0 && r.TriedAt != nil {
		wait := time.Duration(failureWaits[min(r.Failures, len(failureWaits))-1]) * time.Minute
		return r.TriedAt.Add(min(wait, p.every))
	}
	if r.UpdatedAt == nil {
		return time.Unix(1, 0)
	}
	return r.UpdatedAt.Add(p.every)
}

// AutoReading is when and why (not) a list is read by itself.
type AutoReading struct {
	Every    int        `json:"intervalo"`
	Hours    string     `json:"janela"`
	Next     *time.Time `json:"proxima_auto"`
	Reason   string     `json:"motivo"`
	Failures int        `json:"falhas"`
	Waiting  bool       `json:"na_fila"`
}

func (m *Manager) autoReading(p plan, s System, r listRow) AutoReading {
	a := AutoReading{Every: int(p.every / time.Minute), Failures: r.Failures, Waiting: m.reading.isRequested(s.ID)}
	if !p.allDay() {
		a.Hours = fmt.Sprintf("%02d:%02d–%02d:%02d", p.start/60, p.start%60, p.end/60, p.end%60)
	}
	switch {
	case p.every == 0:
		a.Reason = "desligada"
	case !s.Configured:
		a.Reason = "sem_cadastro"
	case s.suspended():
		a.Reason = "login_suspenso"
	default:
		t := p.next(s, r)
		if now := time.Now(); t.Before(now) {
			t = now
		}
		t = p.adjust(t)
		a.Next = &t
	}
	return a
}

// pickReading chooses the list to read now, one court at a time: requests first, then the longest overdue.
func pickReading(p plan, systems []System, rows map[string]listRow, requested []string, now time.Time, free func(System) bool) string {
	if slices.ContainsFunc(systems, func(s System) bool { return s.Reading }) {
		return ""
	}
	byID := map[string]System{}
	for _, s := range systems {
		byID[s.ID] = s
	}
	candidates := slices.Clone(requested)
	if p.open(now) {
		type due struct {
			id string
			at time.Time
		}
		var list []due
		for _, s := range systems {
			if t := p.next(s, rows[s.ID]); !t.IsZero() && !t.After(now) && !slices.Contains(requested, s.ID) {
				list = append(list, due{s.ID, t})
			}
		}
		slices.SortStableFunc(list, func(a, b due) int { return a.at.Compare(b.at) })
		for _, d := range list {
			candidates = append(candidates, d.id)
		}
	}
	for _, id := range candidates {
		if s, ok := byID[id]; ok && free(s) {
			return id
		}
	}
	return ""
}

// runReadings reads the lists of the courts from time to time. Reading a list does not open the notices.
func (m *Manager) runReadings(ctx context.Context) {
	t := time.NewTicker(readingCheck)
	defer t.Stop()
	for {
		m.checkReadings(ctx)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-m.reading.wake:
		}
	}
}

func (m *Manager) checkReadings(ctx context.Context) {
	systems, up := m.Systems(ctx)
	if !up {
		return
	}
	rows, err := m.listRows()
	if err != nil {
		m.lo.Error("error fetching viajud lists", "error", err)
		return
	}
	now := time.Now()
	var requested []string
	m.reading.mu.Lock()
	for _, s := range systems {
		at, ok := m.reading.requested[s.ID]
		if !ok {
			continue
		}
		if now.Sub(at) > requestTTL || !s.Configured || s.suspended() {
			delete(m.reading.requested, s.ID)
			continue
		}
		requested = append(requested, s.ID)
	}
	m.reading.mu.Unlock()
	id := pickReading(m.readingPlan(), systems, rows, requested, now, func(s System) bool { return !s.Busy && m.queues.waiting(s.ID) == 0 })
	if id == "" {
		return
	}
	started, err := m.startReading(ctx, id, User{})
	if err != nil {
		m.lo.Error("error starting viajud list reading", "system", id, "error", err)
		return
	}
	if started {
		m.reading.mu.Lock()
		delete(m.reading.requested, id)
		m.reading.mu.Unlock()
	}
}

func (m *Manager) startReading(ctx context.Context, id string, user User) (bool, error) {
	var out struct {
		Started bool `json:"iniciado"`
	}
	err := m.robot.call(ctx, http.MethodPost, "/api/robo/listas/"+id, object{}, &out, user)
	return out.Started, err
}

// ReadingRequest is what became of a request to read lists.
type ReadingRequest struct {
	Started   []string          `json:"iniciados"`
	Situation map[string]string `json:"situacao"`
}

// ReadLists reads one court's list now, or puts all of them in line.
func (m *Manager) ReadLists(ctx context.Context, ids []string, all bool, user User) (ReadingRequest, error) {
	out := ReadingRequest{Started: []string{}, Situation: map[string]string{}}
	systems, up := m.Systems(ctx)
	if !up {
		return out, m.relayError("/api/robo/estado", errRobotDown)
	}
	const noLogin = "Cadastre o usuário e a senha dos sistemas em Admin › Viajud › Tribunais."
	if all {
		m.reading.mu.Lock()
		for _, s := range systems {
			switch {
			case !s.Configured:
				continue
			case s.Reading:
				out.Situation[s.ID] = "atualizando"
			case s.suspended():
				out.Situation[s.ID] = "login_suspenso"
			default:
				if _, ok := m.reading.requested[s.ID]; !ok {
					m.reading.requested[s.ID] = time.Now()
				}
				out.Situation[s.ID] = statusNaFila
				out.Started = append(out.Started, s.ID)
			}
		}
		m.reading.mu.Unlock()
		if len(out.Situation) == 0 {
			return out, inputError(noLogin)
		}
		m.reading.poke()
		return out, nil
	}
	desks := map[string]bool{}
	configured := false
	var chosen []System
	for _, s := range systems {
		if slices.Contains(ids, s.ID) {
			chosen = append(chosen, s)
			desks[s.desk()] = true
			configured = configured || s.Configured
		}
	}
	switch {
	case len(chosen) == 0:
		return out, inputError("Escolha o tribunal cuja lista deve ser atualizada.")
	case len(desks) > 1:
		return out, inputError("Atualize um tribunal de cada vez.")
	case !configured:
		return out, inputError(noLogin)
	}
	for _, s := range chosen {
		if !s.Configured {
			continue
		}
		started, err := m.startReading(ctx, s.ID, user)
		if err != nil {
			return out, m.relayError("/api/robo/listas", err)
		}
		if started {
			out.Started = append(out.Started, s.ID)
			out.Situation[s.ID] = "atualizando"
		}
	}
	return out, nil
}
