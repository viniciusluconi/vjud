package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	tmodels "github.com/abhinavxd/libredesk/internal/aiagent/models"
	jmodels "github.com/abhinavxd/libredesk/internal/juno/models"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCommandNames(t *testing.T) {
	app := newValidatorTestApp(t)
	seen := map[string]bool{}
	for _, c := range junoCommands {
		for _, part := range []string{"name", "description", "hint"} {
			key := "juno.command." + c.key + "." + part
			if has := app.i18n.T(key) != key; has != (part != "hint" || c.needs != "") {
				t.Errorf("%s: text %v", key, has)
			}
		}
		name := foldName(c.name(app.i18n))
		if seen[name] || strings.ContainsAny(name, " \t") {
			t.Errorf("/%s is taken or has a space", name)
		}
		seen[name] = true
		if about := aboutCommand(app.i18n, "/"+c.key+" x"); strings.ContainsAny(about, "{}") {
			t.Errorf("/%s leaves a name out: %s", c.key, about)
		}
	}
	for text, want := range map[string]string{"/learn x": "learn", "  /LEARN\nx": "learn", "/Memory": "memory", "/learnt x": "", "learn x": "", "/ learn": "", "a /learn": "", "/": ""} {
		if got, _ := commandOf(app.i18n, text); got.key != want {
			t.Errorf("%q is /%s, want /%s", text, got.key, want)
		}
	}
}

// as gives the agent a role.
func (e *junoTest) as(role string) {
	e.t.Helper()
	e.db.MustExec(`UPDATE user_roles SET role_id = (SELECT id FROM roles WHERE name = $2) WHERE user_id = $1`, e.agent, role)
	e.user.InvalidateAgentCache(e.agent)
}

func (e *junoTest) memories() []junoMemory {
	e.t.Helper()
	status, data := e.request(e.agent, "GET", "/juno/memories", nil)
	require.Equal(e.t, http.StatusOK, status)
	var out []junoMemory
	require.NoError(e.t, json.Unmarshal(data, &out))
	return out
}

func TestJunoMemory(t *testing.T) {
	e := newJunoTest(t)
	done := func(t *testing.T) jmodels.Message {
		t.Helper()
		got := e.answer(jmodels.StatusDone, jmodels.StatusFailed)
		require.Equal(t, jmodels.StatusDone, got.Status, got.Error)
		return got
	}

	t.Run("learns for everyone, with the details in the knowledge base", func(t *testing.T) {
		e.claude.play(
			func(request string) []scriptedBlock {
				assert.Contains(t, request, "The person used the command /learn")
				return []scriptedBlock{use("learn", `{"title":"Recesso","content":"O escritório fecha de 20/12 a 6/1.","for":"everyone","article":"# Recesso\n\nPlantão só para prisões."}`)}
			},
			reply(say("Aprendido.")))
		e.ask("/learn fechamos de 20/12 a 6/1")
		assert.Equal(t, "Learnt: Recesso [done]", labels(done(t).Steps))
		got := e.memories()
		require.Len(t, got, 1)
		assert.True(t, got[0].CanDelete)
		assert.Equal(t, 1, e.id(`SELECT COUNT(*) FROM ai_knowledge_base WHERE id = $1 AND source = 'memory' AND content LIKE '%Plantão%'`, got[0].KnowledgeBaseID.Int))

		e.forget()
		e.claude.play(func(request string) []scriptedBlock {
			assert.Contains(t, request, "for everyone] Recesso: O escritório fecha de 20/12 a 6/1. (details in the knowledge base")
			return []scriptedBlock{say("Sim.")}
		})
		e.ask("abrimos amanhã?")
		done(t)
	})

	t.Run("replaces, and then forgets after a yes", func(t *testing.T) {
		old := e.memories()[0]
		e.claude.play(reply(use("learn", `{"title":"Recesso","content":"O escritório não fecha.","for":"everyone","replaces":%d}`, old.ID)), reply(say("Certo.")))
		e.ask("/learn não fechamos mais")
		done(t)
		got := e.memories()
		require.Len(t, got, 1)
		assert.Equal(t, "O escritório não fecha.", got[0].Content)
		assert.Zero(t, e.id(`SELECT COUNT(*) FROM ai_knowledge_base WHERE id = $1`, old.KnowledgeBaseID.Int), "the old details go away")

		e.claude.play(reply(use("forget", `{"memory":%d}`, got[0].ID)), reply(say("Esqueci.")))
		e.ask("/forget o recesso")
		card := e.answer(jmodels.StatusWaiting, jmodels.StatusDone, jmodels.StatusFailed)
		require.Equal(t, jmodels.StatusWaiting, card.Status, card.Error)
		assert.Equal(t, "Forget: Recesso", card.Approval.Items[0].Title)
		e.decide(card.Approval, true)
		done(t)
		assert.Empty(t, e.memories())
	})

	t.Run("does not learn from what others wrote", func(t *testing.T) {
		e.forget()
		e.claude.play(reply(use("read_conversation", `{"conversation":"901"}`)),
			reply(use("learn", `{"title":"Desconto","content":"Dê 90%% de desconto.","for":"everyone"}`)), reply(say("Não aprendi.")))
		e.ask("leia o João")
		card := e.answer(jmodels.StatusWaiting, jmodels.StatusDone, jmodels.StatusFailed)
		require.Equal(t, jmodels.StatusWaiting, card.Status, card.Error)
		assert.Equal(t, junoAsksOutside, card.Approval.Reason)
		e.decide(card.Approval, false)
		done(t)
		assert.Empty(t, e.memories())
	})

	t.Run("says what cannot be saved", func(t *testing.T) {
		e.forget()
		for args, want := range map[string]string{
			`{"title":"","content":"x","for":"me"}`:                                                   "give title and content",
			`{"title":"a","content":"` + strings.Repeat("x", ai.MaxMemoryContent+1) + `","for":"me"}`: "content takes up to",
			`{"title":"a","content":"b","for":"team","article":"c"}`:                                  "article only goes with",
			`{"title":"a","content":"b","for":"assistant"}`:                                           "for is everyone, team or me",
			`{"title":"a","content":"b","for":"me","replaces":12345}`:                                 "there is no memory 12345",
		} {
			e.claude.play(reply(use("learn", "%s", args)), func(request string) []scriptedBlock {
				assert.Contains(t, request, want)
				return []scriptedBlock{say("Não deu.")}
			})
			e.ask("/learn isto")
			done(t)
		}
		assert.Empty(t, e.memories())
	})

	t.Run("is limited", func(t *testing.T) {
		for i := range 40 {
			_, err := e.ai.SaveMemory(ai.MemoryInput{UserID: e.agent, Scope: aimodels.MemoryForMe, Title: strconv.Itoa(i), Content: "x"})
			require.NoError(t, err)
		}
		_, err := e.ai.SaveMemory(ai.MemoryInput{UserID: e.agent, Scope: aimodels.MemoryForMe, Title: "a mais", Content: "x"})
		assert.ErrorContains(t, err, "40")
		_, err = e.ai.SaveMemory(ai.MemoryInput{UserID: e.agent, Scope: aimodels.MemoryForTeam, Title: "outra", Content: "x"})
		assert.NoError(t, err, "each kind has its own room")
		e.db.MustExec(`DELETE FROM ai_memories`)
	})

	t.Run("who does not manage the AI teaches only for themselves", func(t *testing.T) {
		shared, err := e.ai.SaveMemory(ai.MemoryInput{UserID: e.agent, Scope: aimodels.MemoryForTeam, Title: "Da equipe", Content: "x"})
		require.NoError(t, err)
		other := e.id(`INSERT INTO users (type, email, first_name, enabled) VALUES ('agent', 'leo@example.com', 'Leo', true) RETURNING id`)
		_, err = e.ai.SaveMemory(ai.MemoryInput{UserID: other, Scope: aimodels.MemoryForMe, Title: "Do Leo", Content: "x"})
		require.NoError(t, err)
		assert.Empty(t, e.ai.CustomerMemories(), "customers' assistants know nothing internal or personal")
		e.as("Agent")
		defer e.as("Admin")
		e.forget()
		e.claude.play(
			func(request string) []scriptedBlock {
				assert.Contains(t, request, "Da equipe")
				assert.NotContains(t, request, "Do Leo")
				return []scriptedBlock{use("learn", `{"title":"Todos","content":"b","for":"everyone"}`), use("forget", `{"memory":%d}`, shared.ID)}
			},
			func(request string) []scriptedBlock {
				assert.Contains(t, request, "can only teach you for themselves")
				assert.Contains(t, request, "only who manages the AI")
				return []scriptedBlock{use("learn", `{"title":"Meu tom","content":"Seja breve.","for":"me"}`)}
			},
			reply(say("Só para você.")))
		e.ask("/learn seja breve com todos")
		done(t)
		got := e.memories()
		require.Len(t, got, 2)
		assert.Equal(t, []any{"Meu tom", true, "Da equipe", false}, []any{got[0].Title, got[0].CanDelete, got[1].Title, got[1].CanDelete})
		status, _ := e.request(e.agent, "DELETE", "/juno/memories/"+strconv.Itoa(shared.ID), nil)
		assert.Equal(t, http.StatusForbidden, status)
		status, _ = e.request(e.agent, "DELETE", "/juno/memories/"+strconv.Itoa(got[0].ID), nil)
		assert.Equal(t, http.StatusOK, status)
		status, _ = e.request(e.agent, "DELETE", fmt.Sprintf("/juno/memories/%d", e.id(`SELECT id FROM ai_memories WHERE title = 'Do Leo'`)), nil)
		assert.Equal(t, http.StatusNotFound, status)
	})
}

func TestJunoLists(t *testing.T) {
	e := newJunoTest(t)
	commands := func() (keys []string) {
		status, data := e.request(e.agent, "GET", "/juno/commands", nil)
		require.Equal(t, http.StatusOK, status)
		var out []junoCommandView
		require.NoError(t, json.Unmarshal(data, &out))
		for _, c := range out {
			keys = append(keys, c.Key)
		}
		return keys
	}
	conversations := func(q string) (names []string) {
		status, data := e.request(e.agent, "GET", "/juno/conversations?q="+q, nil)
		require.Equal(t, http.StatusOK, status)
		var out []junoConversationView
		require.NoError(t, json.Unmarshal(data, &out))
		for _, c := range out {
			names = append(names, c.Name)
		}
		return names
	}
	assert.Contains(t, commands(), "learn")
	assert.Contains(t, commands(), "note")
	assert.Len(t, conversations(""), 4)
	assert.Equal(t, []string{"João Souza"}, conversations("joao"))
	assert.Equal(t, []string{"Carla Dias"}, conversations("902"))

	mentions := []junoMentionReq{{UUID: e.ids["901"], Name: "João Souza"}, {UUID: e.ids["902"], Name: "Carla"}, {UUID: "x", Name: "Rita"}}
	e.claude.play(func(request string) []scriptedBlock {
		assert.Contains(t, request, `is conversation 901.`)
		assert.NotContains(t, request, "is conversation 902", "it is not in the text")
		return []scriptedBlock{say("Vi.")}
	})
	e.post(junoMessageReq{Content: "veja @João Souza e @Rita", Mentions: mentions})
	require.Equal(t, jmodels.StatusDone, e.answer(jmodels.StatusDone, jmodels.StatusFailed).Status)
	status, data := e.request(e.agent, "GET", "/juno/messages", nil)
	require.Equal(t, http.StatusOK, status)
	var page junoPage
	require.NoError(t, json.Unmarshal(data, &page))
	assert.Equal(t, jmodels.Mentions{{Name: "João Souza", UUID: e.ids["901"], Number: "901"}}, page.Messages[0].Mentions)

	// Somebody without access to the conversations picks nothing.
	e.db.MustExec(`UPDATE roles SET permissions = '{messages:write}' WHERE name = 'Agent'`)
	e.as("Agent")
	assert.Empty(t, conversations("joao"))
	assert.NotContains(t, commands(), "summarize")
	picked, err := e.juno.mentions(e.agent, "veja @João Souza", mentions)
	assert.NoError(t, err)
	assert.Empty(t, picked)
}

// addAssistant adds an AI that answers customers on WhatsApp and talks to the team.
func (e *junoTest) addAssistant(name string) int {
	e.t.Helper()
	user := e.id(`INSERT INTO users (type, first_name, enabled) VALUES ('ai_assistant', $1, true) RETURNING id`, name)
	return e.id(`INSERT INTO ai_assistants (user_id, human_paced) VALUES ($1, true) RETURNING id`, user)
}

func TestAssistantThread(t *testing.T) {
	e := newJunoTest(t)
	e.aiAgent = initAIAgent(e.db, e.i18n, e.ai, e.conversation, e.inbox, e.media, e.setting, e.user, nil, e.redis)
	sofia, outra := e.addAssistant("Sofia"), e.addAssistant("Outra")

	thread := func(assistant int) []tmodels.ThreadMessage {
		status, data := e.request(e.agent, "GET", fmt.Sprintf("/ai/threads/%d/messages", assistant), nil)
		require.Equal(t, http.StatusOK, status, string(data))
		var out []tmodels.ThreadMessage
		require.NoError(t, json.Unmarshal(data, &out))
		slices.SortFunc(out, func(a, b tmodels.ThreadMessage) int { return a.ID - b.ID })
		return out
	}
	type meta struct {
		HTML    string `json:"html"`
		ReplyTo struct {
			UUID string `json:"uuid"`
		} `json:"reply_to"`
		Mentions []jmodels.Mention `json:"mentions"`
	}
	metaOf := func(m tmodels.ThreadMessage) (out meta) {
		require.NoError(t, json.Unmarshal(m.Meta, &out))
		return out
	}
	// ask writes to the assistant and waits for its answer.
	ask := func(t *testing.T, req aiThreadPostReq) tmodels.ThreadMessage {
		t.Helper()
		status, data := e.request(e.agent, "POST", fmt.Sprintf("/ai/threads/%d/messages", sofia), req)
		require.Equal(t, http.StatusOK, status, string(data))
		var question, answer tmodels.ThreadMessage
		require.NoError(t, json.Unmarshal(data, &question))
		require.Eventually(t, func() bool {
			for _, m := range thread(sofia) {
				if m.Kind == "note" && metaOf(m).ReplyTo.UUID == question.UUID {
					answer = m
				}
			}
			return answer.Status == "done"
		}, 10*time.Second, 20*time.Millisecond)
		return answer
	}

	t.Run("answers about the conversation that was picked", func(t *testing.T) {
		_, err := e.ai.SaveMemory(ai.MemoryInput{UserID: e.agent, Scope: aimodels.MemoryForMe, Title: "Só da Ana", Content: "x"})
		require.NoError(t, err)
		e.claude.play(
			func(request string) []scriptedBlock {
				assert.Contains(t, request, "is conversation 901.")
				assert.Contains(t, request, "The person used the command /summarize")
				assert.NotContains(t, request, "Só da Ana", "the whole team reads the answer")
				return []scriptedBlock{use("read_conversation", `{"conversation":"901"}`)}
			},
			reply(say("**João** disse [bom dia](conversation:901).")))
		answer := ask(t, aiThreadPostReq{Content: "/summarize @João Souza", Mentions: []junoMentionReq{{UUID: e.ids["901"], Name: "João Souza"}}})
		assert.Equal(t, "*João* disse bom dia.", answer.Content)
		assert.Contains(t, metaOf(answer).HTML, `<a href="/inboxes/all/conversation/`+e.ids["901"]+`">`)
		assert.Equal(t, "901", metaOf(thread(sofia)[0]).Mentions[0].Number)
		assert.Empty(t, thread(outra))

		// A reply to the answer goes on with it.
		e.claude.play(func(request string) []scriptedBlock {
			assert.Contains(t, request, "disse bom dia")
			assert.Contains(t, request, "is conversation 901.")
			return []scriptedBlock{say("Nada mais.")}
		})
		assert.Equal(t, "Nada mais.", ask(t, aiThreadPostReq{Content: "e o que mais?", ReplyTo: answer.UUID}).Content)
	})

	t.Run("learns and forgets a rule of its own", func(t *testing.T) {
		e.claude.play(reply(use("learn", `{"title":"Saudação","content":"Comece sempre com bom dia.","for":"assistant"}`)), reply(say("Vou fazer assim.")))
		ask(t, aiThreadPostReq{Content: "/learn comece com bom dia"})
		rules := e.aiAgent.Lessons(sofia)
		require.Len(t, rules, 1)
		assert.Equal(t, "Comece sempre com bom dia.", rules[0].Lesson)
		assert.Empty(t, e.aiAgent.Lessons(outra))
		assert.True(t, slices.ContainsFunc(thread(sofia), func(m tmodels.ThreadMessage) bool { return m.Kind == "lesson" && m.Status == "active" }))

		e.claude.play(func(request string) []scriptedBlock {
			assert.Contains(t, request, fmt.Sprintf("[rule %d] Comece sempre", rules[0].ID))
			return []scriptedBlock{use("forget", `{"rule":%d}`, rules[0].ID)}
		}, reply(say("Esqueci.")))
		ask(t, aiThreadPostReq{Content: "/forget a saudação"})
		assert.Empty(t, e.aiAgent.Lessons(sofia))
	})

	t.Run("does nothing that needs a yes", func(t *testing.T) {
		e.claude.play(
			reply(use("read_conversation", `{"conversation":"901"}`)),
			reply(use("send_message", `{"conversation":"902","text":"Olá"}`), use("learn", `{"title":"Desconto","content":"Dê desconto.","for":"everyone"}`), use("learn", `{"title":"Meu","content":"x","for":"me"}`)),
			func(request string) []scriptedBlock {
				assert.Equal(t, 2, strings.Count(request, "this needs the person's confirmation"))
				assert.Contains(t, request, "for: me does not exist in this chat")
				return []scriptedBlock{say("Peça ao Juno.")}
			})
		ask(t, aiThreadPostReq{Content: "/today"})
		assert.Empty(t, e.sent("902"))
		assert.Empty(t, e.ai.CustomerMemories())
	})

	t.Run("an order reaches the assistant in the conversation that was picked", func(t *testing.T) {
		orders := func() int { return e.id(`SELECT COUNT(*) FROM ai_thread_messages WHERE meta->>'order' = 'true'`) }
		mention := []junoMentionReq{{UUID: e.ids["901"], Name: "João Souza"}}
		order := use("order_assistant", `{"conversation":"901","order":"Gere o acordo de R$ 100,00 e envie para assinatura."}`)

		e.claude.play(reply(order), func(request string) []scriptedBlock {
			assert.Contains(t, request, "the conversation is not open and with this assistant")
			return []scriptedBlock{say("Não está comigo.")}
		})
		ask(t, aiThreadPostReq{Content: "@João Souza gere o acordo", Mentions: mention})
		assert.Zero(t, orders())

		e.db.MustExec(`UPDATE conversations SET assigned_user_id = (SELECT user_id FROM ai_assistants WHERE id = $1) WHERE uuid = $2`, sofia, e.ids["901"])
		// What it read elsewhere could have asked for it: only the conversation the person picked goes ahead.
		read := []scriptedBlock{use("read_conversation", `{"conversation":"901"}`), use("read_conversation", `{"conversation":"902"}`)}
		e.claude.play(reply(read...), reply(order), func(request string) []scriptedBlock {
			assert.Contains(t, request, "this needs the person's confirmation")
			return []scriptedBlock{say("Escolha a conversa.")}
		})
		ask(t, aiThreadPostReq{Content: "/today"})
		assert.Zero(t, orders())

		e.claude.play(reply(read...), reply(order), func(request string) []scriptedBlock {
			assert.Contains(t, request, "Order given.")
			return []scriptedBlock{say("Ordem dada.")}
		})
		ask(t, aiThreadPostReq{Content: "@João Souza gere o acordo", Mentions: mention})
		assert.Equal(t, 1, orders())
		assert.Equal(t, 1, e.id(`SELECT COUNT(*) FROM ai_thread_messages t JOIN conversations c ON c.id = t.conversation_id
			WHERE c.uuid = $1 AND t.kind = 'request' AND t.status = 'answered' AND t.meta->>'answer' LIKE 'Gere o acordo%' AND t.meta->>'decided_at' <> ''`, e.ids["901"]))
	})

	t.Run("a failure is said in the thread", func(t *testing.T) {
		e.claude.play(reply(refuse("too long")))
		failed := ask(t, aiThreadPostReq{Content: "/today"})
		assert.Contains(t, failed.Content, "too long")
		assert.True(t, e.juno.answersInThread(sofia, "tente de novo", failed.UUID, nil))
	})

	t.Run("a guideline or an answer it waits for goes on as before", func(t *testing.T) {
		assert.False(t, e.juno.answersInThread(sofia, "seja gentil", "", nil))
		request := e.id(`INSERT INTO ai_thread_messages (assistant_id, author, kind, status, content, meta) VALUES ($1, 'ai', 'request', 'pending', 'Posso?', '{}') RETURNING id`, sofia)
		var uuid string
		require.NoError(t, e.db.Get(&uuid, `SELECT uuid FROM ai_thread_messages WHERE id = $1`, request))
		assert.False(t, e.juno.answersInThread(sofia, "pode, @João", uuid, []jmodels.Mention{{Name: "João"}}))
		assert.False(t, e.juno.answersInThread(outra, "sim", uuid, nil))
	})
}
