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
	// startTimeout bounds the order to read a list, which the robot answers before reading it.
	startTimeout = 30 * time.Second
)

// failureWaits are the minutes before trying again after each consecutive failure.
var failureWaits = []int{2, 5, 10, 20}

// readingState holds the pending "update all" requests.
type readingState struct {
	mu        sync.Mutex
	requested map[string]bool
	wake      chan struct{}
	// since is when this process began to look after the lists, and down, since when the robot does not answer.
	since, down time.Time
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
	return r.requested[id]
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

// openFor is how much of the time between two moments was within the reading hours.
func (p plan) openFor(from, to time.Time) time.Duration {
	if p.allDay() {
		return max(0, to.Sub(from))
	}
	var total time.Duration
	for from = p.adjust(from); from.Before(to); from = p.adjust(from) {
		l := from.In(officeZone)
		end := time.Date(l.Year(), l.Month(), l.Day(), p.end/60, p.end%60, 0, 0, officeZone)
		if !end.After(l) {
			end = end.AddDate(0, 0, 1)
		}
		if end.After(to) {
			end = to
		}
		total += end.Sub(from)
		from = end
	}
	return total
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

// wantedReadings are the lists to read now, in order: requests first, then the longest overdue. There is none
// while a list is being read: it is one court at a time.
func wantedReadings(p plan, systems []System, rows map[string]listRow, requested map[string]bool, now time.Time) []string {
	if slices.ContainsFunc(systems, func(s System) bool { return s.Reading }) {
		return nil
	}
	type due struct {
		id string
		at time.Time
	}
	var list []due
	for _, s := range systems {
		if requested[s.ID] {
			list = append(list, due{id: s.ID})
		} else if t := p.next(s, rows[s.ID]); p.open(now) && !t.IsZero() && !t.After(now) {
			list = append(list, due{s.ID, t})
		}
	}
	slices.SortStableFunc(list, func(a, b due) int { return a.at.Compare(b.at) })
	ids := make([]string, len(list))
	for i, d := range list {
		ids[i] = d.id
	}
	return ids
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
	rows, err := m.listRows()
	if err != nil {
		m.lo.Error("error fetching viajud lists", "error", err)
		m.queues.hold(nil)
		return
	}
	p, now := m.readingPlan(), time.Now()
	if up {
		m.reading.down = time.Time{}
	} else if m.reading.down.IsZero() {
		m.reading.down = now
	}
	if err := m.watchReadings(p, systems, rows, now); err != nil {
		m.lo.Error("error telling the team about viajud lists", "error", err)
	}
	if err := m.remindDeadlines(systems, now); err != nil {
		m.lo.Error("error reminding the team of court deadlines", "error", err)
	}
	if !up {
		m.queues.hold(nil)
		return
	}
	requested := map[string]bool{}
	m.reading.mu.Lock()
	for _, s := range systems {
		// A request waits as long as it takes, unless the court would not let the robot in.
		if !s.Configured || s.suspended() {
			delete(m.reading.requested, s.ID)
		}
		requested[s.ID] = m.reading.requested[s.ID]
	}
	m.reading.mu.Unlock()
	wanted := wantedReadings(p, systems, rows, requested, now)
	// The list goes before the case files still in line, or a long batch would delay it for hours.
	m.queues.hold(wanted)
	i := slices.IndexFunc(wanted, func(id string) bool {
		return !m.queues.collecting(id) && !slices.ContainsFunc(systems, func(s System) bool { return s.ID == id && s.Busy })
	})
	if i < 0 {
		return
	}
	id := wanted[i]
	started, err := m.startReading(ctx, id, User{})
	// The robot does one thing at a time in each court, so what is in line may be sent to it now.
	m.queues.hold(slices.Delete(wanted, i, i+1))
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
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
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
	const noLogin = "Cadastre o usuário e a senha dos sistemas em Administração › Viajud › Tribunais."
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
				m.reading.requested[s.ID] = true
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
