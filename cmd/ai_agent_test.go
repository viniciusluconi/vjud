package main

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/aiagent"
	amodels "github.com/abhinavxd/libredesk/internal/aiagent/models"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The assistant answers customers by itself: it must not talk over the team, answer twice or lose what the team decided.
func TestAssistant(t *testing.T) {
	e := newJunoTest(t)
	e.id(`INSERT INTO users (type, email, first_name, last_name, enabled) VALUES ('agent', 'System', 'System', '', true) RETURNING id`)
	start := func(ctx context.Context) *aiagent.Manager {
		m, err := aiagent.New(aiagent.Opts{DB: e.db, Lo: e.lo, I18n: e.i18n, QueueSize: 20, MaxSteps: 4, MaxHistoryMessages: 30},
			e.ai, e.conversation, e.inbox, e.media, e.setting, e.user, nil, e.redis)
		require.NoError(t, err)
		m.Run(ctx, 6)
		return m
	}
	// answers plays the assistant by the last name of the customer.
	answers := func(script map[string]func() scriptedBlock) {
		next := func(request string) []scriptedBlock {
			for name, answer := range script {
				if strings.Contains(request, name) && !strings.Contains(request, "ORIENTAÇÕES ATUAIS") {
					return []scriptedBlock{answer()}
				}
			}
			return []scriptedBlock{say(`{"aprendizado":"vazio"}`)}
		}
		e.claude.play(slices.Repeat([]func(string) []scriptedBlock{next}, 40)...)
	}
	text := func(s string) func() scriptedBlock { return func() scriptedBlock { return say(s) } }
	write := func(conversation int, kind, sender, content string, ago time.Duration) {
		e.db.MustExec(`INSERT INTO conversation_messages (conversation_id, type, status, content, text_content, content_type, sender_id, sender_type, created_at)
			SELECT id, $2::message_type, 'sent', $3, $3, 'text', CASE WHEN $4 = 'contact' THEN contact_id ELSE $5 END, $4::text::message_sender_type, now() - $6 * interval '1 second' FROM conversations WHERE id = $1`,
			conversation, kind, content, sender, e.agent, ago.Seconds())
	}
	assign := func(conversation int, a amodels.Assistant) {
		e.db.MustExec(`UPDATE conversations SET assigned_user_id = $1 WHERE id = $2`, a.UserID, conversation)
	}
	said := func(conversation int) string {
		var out []string
		require.NoError(t, e.db.Select(&out, `SELECT text_content FROM conversation_messages WHERE conversation_id = $1 AND type = 'outgoing' AND NOT private ORDER BY id`, conversation))
		return strings.Join(out, "|")
	}
	assignedTo := func(conversation int) int {
		return e.id(`SELECT COALESCE(assigned_user_id, 0) FROM conversations WHERE id = $1`, conversation)
	}
	number := 100
	customer := func(name string) int {
		number++
		return e.addConversation(strconv.Itoa(number), name, "5545988880"+strconv.Itoa(number))
	}

	t.Run("a person who answers has the floor", func(t *testing.T) {
		m := start(t.Context())
		a, err := m.CreateAssistant(amodels.Assistant{Name: "Site", Enabled: true, KnowledgeDisabled: true})
		require.NoError(t, err)
		alone, between, during, taken := customer("Ana Ribeiro"), customer("Bruno Castro"), customer("Cida Moraes"), customer("Davi Pinto")
		two := "Primeira parte.\n\nSegunda parte."
		answers(map[string]func() scriptedBlock{
			"Ribeiro": text(two), "Castro": text(two),
			"Moraes": func() scriptedBlock {
				write(during, "outgoing", "agent", "Eu respondo", 0)
				return say(two)
			},
			"Pinto": func() scriptedBlock {
				e.db.MustExec(`UPDATE conversations SET assigned_user_id = $1 WHERE id = $2`, e.agent, taken)
				return say(two)
			},
		})
		for _, c := range []int{alone, between, during, taken} {
			assign(c, a)
			m.HandleConversationEvent(c, a.UserID)
		}
		require.Eventually(t, func() bool { return said(between) != "" }, 5*time.Second, 5*time.Millisecond)
		write(between, "outgoing", "agent", "Eu respondo", 0)
		m.Close()
		assert.Equal(t, "Primeira parte.|Segunda parte.", said(alone))
		assert.Equal(t, "Primeira parte.|Eu respondo", said(between))
		assert.Equal(t, "Eu respondo", said(during))
		assert.Empty(t, said(taken))
		// It is still the assistant's: only the answer was the person's.
		assert.Equal(t, a.UserID, assignedTo(during))
	})

	t.Run("what the team decided outlives a restart, and nothing old is sent", func(t *testing.T) {
		ctx, stop := context.WithCancel(t.Context())
		m := start(ctx)
		a, err := m.CreateAssistant(amodels.Assistant{Name: "Atendente", Enabled: true, HumanPaced: true, KnowledgeDisabled: true,
			Pacing: amodels.Pacing{AnyTime: true, ReplyDelayMinSeconds: 1, ReplyDelayMaxSeconds: 1}})
		require.NoError(t, err)
		other, err := m.CreateAssistant(amodels.Assistant{Name: "Outro", Enabled: true, HumanPaced: true, KnowledgeDisabled: true})
		require.NoError(t, err)
		thread := func(conversation int, kind, status, meta string, args ...any) (uuid string) {
			require.NoError(t, e.db.Get(&uuid, `INSERT INTO ai_thread_messages (assistant_id, author, conversation_id, kind, status, due_at, content, meta)
				VALUES ($1, 'ai', $2, $3, $4, CASE WHEN $3 = 'schedule' THEN now() - interval '1 minute' END, 'Pedido', $5) RETURNING uuid`,
				a.ID, conversation, kind, status, fmt.Sprintf(meta, args...)))
			return uuid
		}
		result := func(uuid string) (out string) {
			require.NoError(t, e.db.Get(&out, `SELECT status || ' ' || COALESCE(meta->>'result', '-') FROM ai_thread_messages WHERE uuid = $1`, uuid))
			return out
		}
		// quiet leaves the customer's message to the team, so only the decision speaks.
		quiet := func(name string) int {
			c := customer(name)
			require.NoError(t, e.redis.Set(t.Context(), "libredesk:ai:paced:handled:"+strconv.Itoa(c), 1<<40, 0).Err())
			return c
		}
		const suggestion = `"suggestion":[{"texto":"Avise que o boleto sai amanhã"}]`
		decided := func(ago time.Duration) string {
			return suggestion + `,"decided_by":"Ana","decided_at":"` + time.Now().Add(-ago).UTC().Format(time.RFC3339) + `"`
		}

		// The app stops while a reply is being written.
		interrupted := customer("Elza Nunes")
		accepted, late, answered, moved := quiet("Fabio Rocha"), quiet("Gil Teles"), quiet("Hugo Prado"), quiet("Iara Lemos")
		answers(map[string]func() scriptedBlock{
			"Nunes": func() scriptedBlock {
				stop()
				return say("<mensagem>Não deu tempo</mensagem>")
			},
			"Rocha": text("<mensagem>O boleto sai amanhã.</mensagem>"),
		})
		assign(interrupted, a)
		<-ctx.Done()
		request := thread(accepted, "request", "pending", `{%s}`, suggestion)
		assign(accepted, a)
		_, err = m.ThreadAction(a.ID, request, aiagent.ThreadActionAccept, e.agent, "Ana Lima")
		require.NoError(t, err)
		m.Close()
		for _, c := range []int{interrupted, accepted} {
			assert.Equal(t, a.UserID, assignedTo(c), "the restart took the assistant off")
			assert.Empty(t, said(c))
		}
		assert.Equal(t, "accepted -", result(request))
		assert.Zero(t, e.id(`SELECT COUNT(*) FROM ai_thread_messages WHERE conversation_id = $1`, interrupted))

		// What an older version left behind.
		old := thread(late, "request", "accepted", `{%s}`, decided(25*time.Hour))
		assign(late, a)
		superseded := thread(answered, "request", "answered", `{%s,"answer":"Pode dizer que sai amanhã"}`, decided(time.Hour))
		assign(answered, a)
		write(answered, "outgoing", "agent", "Sai amanhã", 30*time.Minute)
		gone := thread(moved, "request", "accepted", `{%s}`, decided(time.Hour))
		assign(moved, other)
		e.db.MustExec(`UPDATE conversations SET assigned_user_id = NULL WHERE id = $1`, moved)
		halfSent := thread(moved, "confirm", "sending", `{"parts":["Oi"]}`)

		// A return written while the customer writes again, and one the team cancels meanwhile.
		returning, cancelled := quiet("Joana Freitas"), quiet("Kaio Duarte")
		lastRead := e.id(`SELECT max(id) FROM conversation_messages WHERE conversation_id = $1`, returning)
		thread(returning, "schedule", "scheduled", `{"subject":"boleto"}`)
		dropped := thread(cancelled, "schedule", "scheduled", `{"subject":"boleto"}`)
		assign(returning, a)
		assign(cancelled, a)

		var again *aiagent.Manager
		ready := make(chan struct{})
		answers(map[string]func() scriptedBlock{
			"Nunes": text("<mensagem>Bom dia, Elza.</mensagem>"),
			"Rocha": text("<mensagem>O boleto sai amanhã.</mensagem>"),
			"Teles": text("<mensagem>Não era para ir</mensagem>"),
			"Prado": text("<mensagem>Não era para ir</mensagem>"),
			"Lemos": text("<mensagem>Não era para ir</mensagem>"),
			"Freitas": func() scriptedBlock {
				write(returning, "incoming", "contact", "Já paguei", 0)
				return say("<mensagem>Segue o boleto.</mensagem>")
			},
			"Duarte": func() scriptedBlock {
				<-ready
				_, err := again.ThreadAction(a.ID, dropped, aiagent.ThreadActionCancel, e.agent, "Ana Lima")
				assert.NoError(t, err)
				return say("<mensagem>Não era para ir</mensagem>")
			},
		})
		again = start(t.Context())
		close(ready)
		confirmation := func() (uuid string) {
			e.db.Get(&uuid, `SELECT uuid FROM ai_thread_messages WHERE conversation_id = $1 AND kind = 'confirm'`, returning)
			return uuid
		}
		require.Eventually(t, func() bool {
			return said(interrupted) != "" && result(request) == "accepted sent" && confirmation() != "" && strings.HasPrefix(result(dropped), "cancelled")
		}, 20*time.Second, 50*time.Millisecond)
		assert.Equal(t, lastRead, e.id(`SELECT (meta->>'prepared_last_id')::int FROM ai_thread_messages WHERE uuid = $1`, confirmation()))
		_, err = again.ThreadAction(a.ID, confirmation(), aiagent.ThreadActionSend, e.agent, "Ana Lima")
		assert.ErrorIs(t, err, aiagent.ErrThreadStale, "the message does not know what the customer wrote after it")
		again.Close()

		assert.Equal(t, "Bom dia, Elza.", said(interrupted))
		assert.Equal(t, "O boleto sai amanhã.", said(accepted), "the decision is acted on once")
		assert.Equal(t, "accepted failed", result(old))
		assert.Equal(t, 1, e.id(`SELECT COUNT(*) FROM ai_thread_messages WHERE conversation_id = $1 AND kind = 'request' AND status = 'pending' AND content LIKE '%há mais de 24 horas%'`, late))
		assert.Equal(t, "answered superseded", result(superseded))
		assert.Equal(t, "accepted not_with_ai", result(gone))
		assert.Equal(t, "failed failed", result(halfSent))
		assert.Equal(t, "Sai amanhã", said(answered))
		for _, c := range []int{late, moved, returning, cancelled} {
			assert.Empty(t, said(c))
		}
		assert.Zero(t, e.id(`SELECT COUNT(*) FROM ai_thread_messages WHERE conversation_id = $1 AND kind = 'confirm'`, cancelled))
	})
}
