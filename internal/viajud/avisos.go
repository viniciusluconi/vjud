package viajud

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"

	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	wmodels "github.com/abhinavxd/libredesk/internal/ws/models"
	"github.com/lib/pq"
	"github.com/volatiletech/null/v9"
)

const (
	notifyChannel = "viajud"
	// batchWindow joins the bursts of changes of a list reading into one message to the screens.
	batchWindow = 400 * time.Millisecond
	// publishRetry is how long what could not be told waits to be tried again.
	publishRetry = time.Minute
)

// alertEmail is the body of the e-mail of an alert, inside the layout of the app's e-mails.
const alertEmail = `<p>{{ .Title }}</p>

<p>{{ .Body }}</p>

<p>
<a href="{{ RootURL }}{{ .URL }}">Abrir as intimações</a>
</p>`

// listen relays the database changes, made here or by the robot, to the open screens, and tells the
// team about new notices.
func (m *Manager) listen(ctx context.Context) {
	l := pq.NewListener(m.dsn, time.Second, time.Minute, func(_ pq.ListenerEventType, err error) {
		if err != nil {
			m.lo.Warn("viajud database listener", "error", err)
		}
	})
	defer l.Close()
	if err := l.Listen(notifyChannel); err != nil {
		m.lo.Error("error listening to viajud changes", "error", err)
		return
	}
	cases, lists := map[int64]bool{}, map[string]bool{}
	flush := time.NewTimer(0)
	defer flush.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case n := <-l.Notify:
			// nil means the connection was reestablished, so something may have been missed.
			if n == nil {
				lists[""] = true
			} else if kind, id, _ := strings.Cut(n.Extra, ":"); kind == "processo" {
				if v, err := strconv.ParseInt(id, 10, 64); err == nil {
					cases[v] = true
				}
			} else {
				lists[id] = true
			}
			flush.Reset(batchWindow)
		case <-flush.C:
			if err := m.publish(cases, lists); err != nil {
				m.lo.Error("error publishing viajud changes", "error", err)
				flush.Reset(publishRetry)
				continue
			}
			clear(cases)
			clear(lists)
		}
	}
}

func (m *Manager) publish(cases map[int64]bool, lists map[string]bool) error {
	people, err := m.readers()
	if err != nil {
		return err
	}
	users := make([]int, len(people))
	for i, p := range people {
		users[i] = p.ID
	}
	if len(cases) > 0 {
		m.broadcast(users, wmodels.MessageTypeViajudCases, object{"ids": slices.Sorted(maps.Keys(cases))})
	}
	if len(lists) > 0 {
		m.broadcast(users, wmodels.MessageTypeViajudLists, object{"sistemas": slices.Sorted(maps.Keys(lists))})
		m.reading.poke()
	}
	return m.notifyNew(people, users)
}

// broadcast sends a message to the open screens of the users. The hub takes an empty list for everyone.
func (m *Manager) broadcast(users []int, kind string, data any) {
	if len(users) == 0 {
		return
	}
	b, err := json.Marshal(wmodels.Message{Type: kind, Data: data})
	if err != nil {
		m.lo.Error("error encoding viajud message", "error", err)
		return
	}
	m.hub.BroadcastMessage(wmodels.BroadcastMessage{Data: b, Users: users})
}

// reader is an agent who may see Viajud.
type reader struct {
	ID    int    `db:"id"`
	Email string `db:"email"`
}

func (m *Manager) readers() ([]reader, error) {
	var out []reader
	if err := m.db.Select(&out, `
		SELECT DISTINCT u.id, COALESCE(u.email, '') AS email FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
		WHERE u.type = 'agent' AND u.enabled AND u.deleted_at IS NULL AND 'viajud:read' = ANY(r.permissions)`); err != nil {
		return nil, fmt.Errorf("fetching viajud users: %w", err)
	}
	return out, nil
}

// alert is something the team is told about the list of a court. Its text shows on locked screens, so it never
// names a case or the parties.
type alert struct {
	title, body string
	desk        string
	count       int
}

// tell sends an alert to these people, by the channels each one chose.
func (m *Manager) tell(people []reader, a alert) error {
	url := "/viajud/intimacoes/" + a.desk
	meta, _ := json.Marshal(object{"url": url, "sistema": a.desk, "quantidade": a.count})
	content := ""
	if m.template != nil {
		var err error
		if content, err = m.template.RenderNotificationEmail(alertEmail, map[string]string{"Title": a.title, "Body": a.body, "URL": url}); err != nil {
			m.lo.Error("error rendering viajud e-mail", "error", err)
		}
	}
	recipients := make([]nmodels.Recipient, len(people))
	for i, p := range people {
		recipients[i] = nmodels.Recipient{UserID: p.ID}
		if content != "" && p.Email != "" {
			recipients[i].Email = &nmodels.EmailNotification{Recipient: p.Email, Subject: a.title, Content: content}
		}
	}
	if _, err := m.notifier.Send(nmodels.Notification{Type: nmodels.NotificationTypeCourtNotice, Recipients: recipients, Title: a.title, Body: null.StringFrom(a.body), Meta: meta, URL: url}); err != nil {
		return fmt.Errorf("notifying the team about %s: %w", a.desk, err)
	}
	return nil
}

// notifyNew tells the team about the notices that arrived. A notice is marked only after it was told: if the
// app stops in between, it is told twice instead of never.
func (m *Manager) notifyNew(people []reader, users []int) error {
	if len(people) == 0 {
		return nil
	}
	var rows []struct {
		ID       int64  `db:"id"`
		System   string `db:"sistema"`
		Deadline string `db:"prazo"`
	}
	if err := m.db.Select(&rows, `SELECT id, sistema, prazo FROM viajud.intimacoes_recebidas WHERE inicial = 0 AND avisada_em IS NULL`); err != nil {
		return fmt.Errorf("fetching new court notices: %w", err)
	}
	if len(rows) == 0 {
		return nil
	}
	systems := map[string]System{}
	for _, s := range m.knownSystems() {
		systems[s.ID] = s
	}
	ids, nearest := map[string][]int64{}, map[string]time.Time{}
	today := officeToday()
	for _, r := range rows {
		desk := r.System
		if s, ok := systems[r.System]; ok {
			desk = s.desk()
		}
		ids[desk] = append(ids[desk], r.ID)
		if d, ok := parseDate(r.Deadline); ok && !d.Before(today) && (nearest[desk].IsZero() || d.Before(nearest[desk])) {
			nearest[desk] = d
		}
	}
	for _, desk := range slices.Sorted(maps.Keys(ids)) {
		n, name := len(ids[desk]), firstOf(systems[desk].Name, desk)
		title := "1 nova intimação"
		if n > 1 {
			title = strconv.Itoa(n) + " novas intimações"
		}
		body := name
		if d := nearest[desk]; !d.IsZero() {
			body += " · prazo mais próximo em " + d.Format("02/01/2006")
		}
		if err := m.tell(people, alert{title: title, body: body, desk: desk, count: n}); err != nil {
			return err
		}
		if _, err := m.db.Exec(`UPDATE viajud.intimacoes_recebidas SET avisada_em = now() WHERE id = ANY($1)`, pq.Array(ids[desk])); err != nil {
			return fmt.Errorf("marking new court notices: %w", err)
		}
		m.broadcast(users, wmodels.MessageTypeViajudNew, object{"sistema": desk, "nome": name, "quantidade": n})
	}
	return nil
}

// What the team was already told, kept in the options so a restart does not tell it again.
const (
	stoppedKey  = "leituras_paradas" // when the team was told that each list stopped being read
	reminderKey = "lembrete_prazos"  // the last day with a reminder of the deadlines
)

// How long a list may stay unread, within the reading hours, before the team is told. The courts recover by
// themselves from most failures; a refused login or a robot out of reach waits for a person.
const (
	courtLate  = 3 * time.Hour
	accessLate = 30 * time.Minute
	tellAgain  = 24 * time.Hour
)

const reminderHour = 8

// watchReadings tells the team that a list stopped being read, once a day while it lasts, and that it is back.
// Without this a court could go unread for days with nobody looking at its screen.
func (m *Manager) watchReadings(p plan, systems []System, rows map[string]listRow, now time.Time) error {
	before, told := map[string]time.Time{}, map[string]time.Time{}
	_ = json.Unmarshal([]byte(m.config(stoppedKey)), &before)
	var alerts []alert
	robotDown, robotTold := m.reading.down, false
	for _, s := range systems {
		updated := rows[s.ID].UpdatedAt
		if p.every == 0 || !s.Configured || updated == nil {
			continue
		}
		at, wasTold := before[s.ID]
		read := updated.In(officeZone).Format("02/01 às 15:04")
		if wasTold && updated.After(at) {
			alerts = append(alerts, alert{title: s.Name + ": a lista voltou a ser lida", body: "Leitura completa em " + read + ".", desk: s.desk()})
			continue
		}
		late, limit := updated.Add(p.every), courtLate
		if late.Before(m.reading.since) {
			late = m.reading.since
		}
		a := alert{title: s.Name + ": intimações sem leitura", body: "Última leitura completa em " + read + ". Até a lista voltar, confira as intimações no tribunal.", desk: s.desk()}
		if !robotDown.IsZero() {
			// The same failure stopped every court, so all of them are told in one alert.
			late, limit = robotDown, accessLate
			a.title = "Intimações sem leitura"
			a.body = "O Viajud está sem comunicação com os tribunais. Última leitura completa em " + read + ". Avise o administrador."
		} else if s.refused() {
			limit = accessLate
			a.body = "O tribunal recusou o acesso. Última leitura completa em " + read + ". O administrador precisa conferir o acesso em Administração › Viajud › Tribunais."
		}
		if p.openFor(late, now) < limit || wasTold && now.Sub(at) < tellAgain {
			if wasTold {
				told[s.ID] = at
			}
			continue
		}
		told[s.ID] = now
		if !robotTold {
			alerts = append(alerts, a)
		}
		robotTold = !robotDown.IsZero()
	}
	if maps.EqualFunc(before, told, time.Time.Equal) {
		return nil
	}
	if len(alerts) > 0 {
		people, err := m.readers()
		if err != nil {
			return err
		}
		for _, a := range alerts {
			if err := m.tell(people, a); err != nil {
				return err
			}
		}
	}
	raw, err := json.Marshal(told)
	if err != nil {
		return err
	}
	return m.setConfig(map[string]string{stoppedKey: string(raw)})
}

// remindDeadlines tells the team, once each working day, how many notices still open are due today or by the
// next working day.
func (m *Manager) remindDeadlines(systems []System, now time.Time) error {
	today := dayOf(now)
	day, weekday := today.Format("2006-01-02"), today.Weekday()
	if now.In(officeZone).Hour() < reminderHour || weekday == time.Saturday || weekday == time.Sunday || m.config(reminderKey) == day {
		return nil
	}
	next, ahead := "amanhã", 1
	if weekday == time.Friday {
		next, ahead = "até segunda-feira", 3
	}
	names, desks := map[string]string{}, map[string]string{}
	var ids []string
	for _, s := range systems {
		names[s.ID], desks[s.ID] = s.Name, s.desk()
		ids = append(ids, s.ID)
	}
	cases, err := m.queue(ids, m.newView())
	if err != nil {
		return err
	}
	due, soon := map[string]int{}, map[string]int{}
	for _, c := range cases {
		for _, a := range c.Notices {
			date, ok := parseDate(a.str("final_prazo"))
			if !ok || date.Before(today) || date.After(today.AddDate(0, 0, ahead)) {
				continue
			}
			if date.Equal(today) {
				due[desks[c.System]]++
			} else {
				soon[desks[c.System]]++
			}
		}
	}
	people, err := m.readers()
	if err != nil {
		return err
	}
	for _, s := range systems {
		if n, k := due[s.ID], soon[s.ID]; n+k > 0 {
			if err := m.tell(people, alert{title: deadlinesText(n, k, next), body: names[s.ID] + " · ainda na lista de intimações", desk: s.ID, count: n + k}); err != nil {
				return err
			}
		}
	}
	return m.setConfig(map[string]string{reminderKey: day})
}

func deadlinesText(due, soon int, next string) string {
	count := func(n int, when string) string {
		if n == 1 {
			return "1 prazo vence " + when
		}
		return strconv.Itoa(n) + " prazos vencem " + when
	}
	switch {
	case soon == 0:
		return count(due, "hoje")
	case due == 0:
		return count(soon, next)
	}
	return count(due, "hoje") + " e " + strconv.Itoa(soon) + " " + next
}
