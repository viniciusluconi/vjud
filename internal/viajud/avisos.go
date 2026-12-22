package viajud

import (
	"context"
	"encoding/json"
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
)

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
			m.publish(cases, lists)
			clear(cases)
			clear(lists)
		}
	}
}

func (m *Manager) publish(cases map[int64]bool, lists map[string]bool) {
	users, err := m.readers()
	if err != nil {
		m.lo.Error("error fetching viajud users", "error", err)
		return
	}
	if len(cases) > 0 {
		m.broadcast(users, wmodels.MessageTypeViajudCases, object{"ids": slices.Sorted(maps.Keys(cases))})
	}
	if len(lists) > 0 {
		m.broadcast(users, wmodels.MessageTypeViajudLists, object{"sistemas": slices.Sorted(maps.Keys(lists))})
		m.reading.poke()
	}
	m.notifyNew(users)
}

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

// readers are the agents who may see Viajud. The hub sends a message without users to everyone, so
// callers must not broadcast to an empty list.
func (m *Manager) readers() ([]int, error) {
	var ids []int
	err := m.db.Select(&ids, `
		SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
		WHERE u.type = 'agent' AND u.enabled AND u.deleted_at IS NULL AND 'viajud:read' = ANY(r.permissions)`)
	return ids, err
}

// notifyNew tells the team, once, about the notices that arrived. It names the court, the count and the
// nearest deadline, never the case or the parties: the text shows on locked screens.
func (m *Manager) notifyNew(users []int) {
	var rows []struct {
		System   string `db:"sistema"`
		Deadline string `db:"prazo"`
	}
	if err := m.db.Select(&rows, `UPDATE viajud.intimacoes_recebidas SET avisada_em = now() WHERE inicial = 0 AND avisada_em IS NULL RETURNING sistema, prazo`); err != nil {
		m.lo.Error("error marking new court notices", "error", err)
		return
	}
	if len(rows) == 0 || len(users) == 0 {
		return
	}
	systems := map[string]System{}
	for _, s := range m.knownSystems() {
		systems[s.ID] = s
	}
	count, nearest := map[string]int{}, map[string]time.Time{}
	today := officeToday()
	for _, r := range rows {
		desk := r.System
		if s, ok := systems[r.System]; ok {
			desk = s.desk()
		}
		count[desk]++
		if d, ok := parseDate(r.Deadline); ok && !d.Before(today) && (nearest[desk].IsZero() || d.Before(nearest[desk])) {
			nearest[desk] = d
		}
	}
	recipients := make([]nmodels.Recipient, len(users))
	for i, id := range users {
		recipients[i] = nmodels.Recipient{UserID: id}
	}
	for _, desk := range slices.Sorted(maps.Keys(count)) {
		n, name := count[desk], firstOf(systems[desk].Name, desk)
		title := "1 nova intimação"
		if n > 1 {
			title = strconv.Itoa(n) + " novas intimações"
		}
		body := name
		if d := nearest[desk]; !d.IsZero() {
			body += " · prazo mais próximo em " + d.Format("02/01/2006")
		}
		url := "/viajud/intimacoes/" + desk
		meta, _ := json.Marshal(object{"url": url, "sistema": desk, "quantidade": n})
		if _, err := m.notifier.Send(nmodels.Notification{Type: nmodels.NotificationTypeCourtNotice, Recipients: recipients, Title: title, Body: null.StringFrom(body), Meta: meta, URL: url}); err != nil {
			m.lo.Error("error notifying new court notices", "system", desk, "error", err)
		}
		m.broadcast(users, wmodels.MessageTypeViajudNew, object{"sistema": desk, "nome": name, "quantidade": n})
	}
}
