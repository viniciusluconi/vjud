package viajud

import (
	"cmp"
	"context"
	"slices"
	"time"
)

const (
	seriesDays   = 30
	maxDeadlines = 8
	maxErrors    = 6
)

// Filters of the court lists, in the order they are shown.
var caseFilters = []string{"novas", "andamento", "prontas", "sem_peca", "conferir", "erro", "minhas"}

// situation is the state shown for a case. The screens have the same rules (features/viajud).
func (c *Case) situation() string {
	eproc := isEproc(c.System)
	filing := ""
	if c.FilingState != nil {
		filing = *c.FilingState
	}
	analyzed := c.Status == statusConcluido || c.Status == statusSemPeca
	switch {
	case c.FilingReceipt != nil && c.EprocWaived:
		return "renunciado"
	case c.FilingReceipt != nil && eproc:
		return "protocolado"
	case c.FilingReceipt != nil:
		return "cumprido"
	case filing == "incerto" && c.EprocWaived:
		return "renuncia_incerta"
	case filing == "incerto":
		return "incerto"
	case c.EprocWaived && c.Status == statusProtocolando:
		return "renunciando"
	case c.EprocWaived && filing == "falhou" && analyzed:
		return "renuncia_falhou"
	}
	if c.WaiverState != nil {
		w := *c.WaiverState
		sending := w == "preparando" || w == "enviando"
		if analyzed || w == "cumprido" || (c.Status == statusProtocolando && sending) {
			switch {
			case w == "cumprido":
				return "renunciado"
			case sending:
				return "renunciando"
			case w == "incerto":
				return "renuncia_incerta"
			case w == "falhou":
				return "renuncia_falhou"
			case w == "parcial":
				return "renuncia_parcial"
			}
		}
	}
	switch {
	case filing == "falhou" && c.Status == statusConcluido:
		return "falhou"
	case c.Status == statusConcluido && c.NewNotice && !c.AnalysisIsLast:
		return statusNova
	}
	return c.Status
}

func isErrorState(s string) bool {
	return s == statusErro || s == statusCancelado || s == "falhou" || s == "renuncia_falhou"
}

// filters are the list filters the case falls in, so a number on the home screen equals the list it opens.
func (c *Case) filters(state string, userID int) []string {
	var out []string
	add := func(name string, ok bool) {
		if ok {
			out = append(out, name)
		}
	}
	add("novas", c.Status == statusNova || c.NewNotice)
	add("andamento", inProgress(state) || state == "renunciando")
	add("prontas", state == statusConcluido)
	add("sem_peca", state == statusSemPeca || state == statusColetado)
	add("conferir", c.DeadlineRunning || c.DeadlineOpen || c.FilingUncertain || c.WaiverUncertain || state == "incerto" || state == "renuncia_incerta" || state == "renuncia_parcial")
	add("erro", isErrorState(state))
	add("minhas", c.OwnerID != nil && *c.OwnerID == userID)
	return out
}

func (c *Case) errorMessage(state string) string {
	msg := c.Message
	switch {
	case state == "falhou" || (state == "renuncia_falhou" && isEproc(c.System)):
		msg = ""
		if c.FilingMessage != nil {
			msg = *c.FilingMessage
		}
	case state == "renuncia_falhou":
		msg = c.WaiverMessage
	}
	if msg == "" && state == statusCancelado {
		msg = "Cancelado."
	}
	return clip(msg, 300)
}

// Count is a total with its share by court list.
type Count struct {
	Total    int            `json:"total"`
	BySystem map[string]int `json:"por_sistema"`
}

func (c *Count) add(system string, n int) {
	if c.BySystem == nil {
		c.BySystem = map[string]int{}
	}
	c.Total += n
	c.BySystem[system] += n
}

// Periods counts the completed notices of each period.
type Periods struct {
	Today     int `json:"hoje"`
	Yesterday int `json:"ontem"`
	Week      int `json:"semana"`
	LastWeek  int `json:"semana_anterior"`
	Month     int `json:"mes"`
	LastMonth int `json:"mes_anterior"`
}

// calendar has the first day of each period. The week starts on Monday.
type calendar struct {
	today, yesterday, week, lastWeek, month, lastMonth time.Time
}

func newCalendar(today time.Time) calendar {
	week := today.AddDate(0, 0, -(int(today.Weekday())+6)%7)
	month := today.AddDate(0, 0, 1-today.Day())
	return calendar{today: today, yesterday: today.AddDate(0, 0, -1), week: week, lastWeek: week.AddDate(0, 0, -7), month: month, lastMonth: month.AddDate(0, -1, 0)}
}

func (p *Periods) add(c calendar, day time.Time) {
	if day.After(c.today) {
		return
	}
	if day.Equal(c.today) {
		p.Today++
	}
	if day.Equal(c.yesterday) {
		p.Yesterday++
	}
	if !day.Before(c.week) {
		p.Week++
	} else if !day.Before(c.lastWeek) {
		p.LastWeek++
	}
	if !day.Before(c.month) {
		p.Month++
	} else if !day.Before(c.lastMonth) {
		p.LastMonth++
	}
}

func dayOf(t time.Time) time.Time {
	y, m, d := t.In(officeZone).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, officeZone)
}

// SeriesDay is one day of the chart.
type SeriesDay struct {
	Day       string `json:"dia"`
	Petitions int    `json:"peticoes"`
	Waivers   int    `json:"renuncias"`
}

// TeamMember is what one person completed.
type TeamMember struct {
	Name string `json:"nome"`
	Periods
}

// Completed counts the notices with a court receipt for something done in Viajud. What was done
// straight on the court's site leaves no receipt here and is not counted.
type Completed struct {
	Periods
	Mine     Periods            `json:"minhas"`
	Series   []SeriesDay        `json:"serie"`
	BySystem map[string]Periods `json:"por_sistema"`
	Team     []TeamMember       `json:"equipe,omitempty"`
}

// Deadline is a notice with a date ahead.
type Deadline struct {
	ID     int64   `json:"id"`
	System string  `json:"sistema"`
	Number string  `json:"numero"`
	State  string  `json:"estado"`
	Event  string  `json:"evento"`
	Date   string  `json:"data"`
	Days   int     `json:"dias"`
	Type   string  `json:"tipo"`
	Owner  *string `json:"responsavel"`
}

// CaseError is a case that needs attention.
type CaseError struct {
	ID        int64      `json:"id"`
	System    string     `json:"sistema"`
	Number    string     `json:"numero"`
	State     string     `json:"estado"`
	Message   string     `json:"mensagem"`
	UpdatedAt *time.Time `json:"atualizado_em"`
}

// Home is the home screen.
type Home struct {
	Today     string               `json:"hoje"`
	Completed Completed            `json:"cumpridas"`
	Received  Periods              `json:"recebidas"`
	Pending   map[string]*Count    `json:"pendentes"`
	Deadlines map[string]*Count    `json:"prazos"`
	Next      []Deadline           `json:"proximas"`
	Errors    []CaseError          `json:"erros"`
	Lists     map[string]ListState `json:"listas"`
	Systems   []string             `json:"sistemas"`
}

// GetHome returns the summary of the work with the notices.
func (m *Manager) GetHome(ctx context.Context, user User) (Home, error) {
	systems, _ := m.Systems(ctx)
	today := officeToday()
	h := Home{Today: today.Format("2006-01-02"), Next: []Deadline{}, Errors: []CaseError{}, Systems: []string{}, Pending: map[string]*Count{"todas": {}}, Deadlines: map[string]*Count{}}
	for _, f := range caseFilters {
		h.Pending[f] = &Count{BySystem: map[string]int{}}
	}
	for _, f := range []string{"vencido", "hoje", "amanha", "semana"} {
		h.Deadlines[f] = &Count{BySystem: map[string]int{}}
	}
	desks := map[string]string{}
	var ids []string
	for _, s := range systems {
		desks[s.ID] = s.desk()
		ids = append(ids, s.ID)
		if s.Configured {
			h.Systems = append(h.Systems, s.ID)
		}
	}
	cases, err := m.queue(ids, m.newView())
	if err != nil {
		return h, m.dbError("listing viajud cases", err)
	}
	h.pending(cases, desks, user.ID, today)
	if err := m.completed(&h, desks, user, today); err != nil {
		return h, m.dbError("counting viajud completed notices", err)
	}
	if h.Lists, err = m.listStates(systems); err != nil {
		return h, m.dbError("fetching viajud lists", err)
	}
	return h, nil
}

func (h *Home) pending(cases []*Case, desks map[string]string, userID int, today time.Time) {
	for _, c := range cases {
		state, desk := c.situation(), desks[c.System]
		notices := c.Notices
		if len(notices) == 0 {
			notices = []object{{}}
		}
		h.Pending["todas"].add(desk, len(notices))
		for _, f := range c.filters(state, userID) {
			h.Pending[f].add(desk, len(notices))
		}
		if isErrorState(state) {
			h.Errors = append(h.Errors, CaseError{ID: c.ID, System: c.System, Number: c.Number, State: state, Message: c.errorMessage(state), UpdatedAt: c.UpdatedAt})
		}
		for _, a := range notices {
			kind := "prazo"
			date, ok := parseDate(a.str("final_prazo"))
			if !ok {
				kind = "ciencia"
				if date, ok = parseDate(a.str("ultimo_dia_ciencia")); !ok {
					continue
				}
			}
			days := int(date.Sub(today).Hours() / 24)
			if kind == "prazo" {
				switch {
				case days < 0:
					h.Deadlines["vencido"].add(desk, 1)
				case days == 0:
					h.Deadlines["hoje"].add(desk, 1)
				case days == 1:
					h.Deadlines["amanha"].add(desk, 1)
				case days <= 7:
					h.Deadlines["semana"].add(desk, 1)
				}
			}
			if days >= 0 {
				h.Next = append(h.Next, Deadline{ID: c.ID, System: c.System, Number: c.Number, State: state, Event: a.str("evento"), Date: date.Format("2006-01-02"), Days: days, Type: kind, Owner: c.OwnerName})
			}
		}
	}
	slices.SortStableFunc(h.Next, func(a, b Deadline) int { return cmp.Or(cmp.Compare(a.Date, b.Date), cmp.Compare(a.Number, b.Number)) })
	h.Next = h.Next[:min(maxDeadlines, len(h.Next))]
	slices.SortStableFunc(h.Errors, func(a, b CaseError) int {
		if a.UpdatedAt == nil || b.UpdatedAt == nil {
			return 0
		}
		return b.UpdatedAt.Compare(*a.UpdatedAt)
	})
	h.Errors = h.Errors[:min(maxErrors, len(h.Errors))]
}

func (m *Manager) completed(h *Home, desks map[string]string, user User, today time.Time) error {
	cal := newCalendar(today)
	first := cal.lastMonth
	if s := today.AddDate(0, 0, 1-seriesDays); s.Before(first) {
		first = s
	}
	var rows []struct {
		At     time.Time `db:"atualizado_em"`
		UserID int       `db:"usuario_id"`
		System string    `db:"sistema"`
		Waiver bool      `db:"renuncia"`
	}
	if err := m.db.Select(&rows, `
		SELECT x.atualizado_em, x.usuario_id, p.sistema, x.renuncia FROM (
			SELECT processo_id, atualizado_em, usuario_id, FALSE AS renuncia FROM viajud.protocolos_projudi WHERE estado = 'cumprido'
			UNION ALL SELECT processo_id, atualizado_em, usuario_id, renuncia = 1 FROM viajud.protocolos_eproc WHERE estado = 'cumprido'
			UNION ALL SELECT processo_id, atualizado_em, usuario_id, TRUE FROM viajud.renuncias_projudi WHERE estado = 'cumprido'
		) x JOIN viajud.processos p ON p.id = x.processo_id WHERE x.atualizado_em >= $1`, first); err != nil {
		return err
	}
	series := make([]SeriesDay, seriesDays)
	start := today.AddDate(0, 0, 1-seriesDays)
	for i := range series {
		series[i].Day = start.AddDate(0, 0, i).Format("2006-01-02")
	}
	bySystem, byUser := map[string]*Periods{}, map[int]*Periods{}
	for _, r := range rows {
		day := dayOf(r.At)
		desk := firstOf(desks[r.System], r.System)
		if bySystem[desk] == nil {
			bySystem[desk] = &Periods{}
		}
		if byUser[r.UserID] == nil {
			byUser[r.UserID] = &Periods{}
		}
		h.Completed.Periods.add(cal, day)
		bySystem[desk].add(cal, day)
		byUser[r.UserID].add(cal, day)
		if i := int(day.Sub(start).Hours() / 24); !day.Before(start) && i < seriesDays {
			if r.Waiver {
				series[i].Waivers++
			} else {
				series[i].Petitions++
			}
		}
	}
	h.Completed.Series = series
	h.Completed.BySystem = map[string]Periods{}
	for k, v := range bySystem {
		h.Completed.BySystem[k] = *v
	}
	if p := byUser[user.ID]; p != nil {
		h.Completed.Mine = *p
	}
	var received []time.Time
	if err := m.db.Select(&received, `SELECT recebida_em FROM viajud.intimacoes_recebidas WHERE inicial = 0 AND recebida_em >= $1`, cal.lastMonth); err != nil {
		return err
	}
	for _, t := range received {
		h.Received.add(cal, dayOf(t))
	}
	if !user.Manager {
		return nil
	}
	readers, err := m.readers()
	if err != nil {
		return err
	}
	var people []struct {
		ID   int    `db:"id"`
		Name string `db:"nome"`
	}
	if err := m.db.Select(&people, `SELECT id, nome FROM viajud.usuarios ORDER BY nome`); err != nil {
		return err
	}
	for _, p := range people {
		done := byUser[p.ID]
		if done == nil {
			if !slices.ContainsFunc(readers, func(r reader) bool { return r.ID == p.ID }) {
				continue
			}
			done = &Periods{}
		}
		h.Completed.Team = append(h.Completed.Team, TeamMember{Name: p.Name, Periods: *done})
	}
	slices.SortStableFunc(h.Completed.Team, func(a, b TeamMember) int { return cmp.Or(b.Month-a.Month, b.Week-a.Week) })
	return nil
}
