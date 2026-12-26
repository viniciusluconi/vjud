package aiagent

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"

	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	"github.com/volatiletech/null/v9"
)

func TestParseReturnTime(t *testing.T) {
	cal := testCalendar(t)
	cases := []struct {
		in   string
		want string
		ok   bool
	}{
		{"2026-12-16 10:30", "2026-12-16 10:30", true},
		{"2026-12-16T14:00", "2026-12-16 14:00", true},
		{"16/12/2026 09:15", "2026-12-16 09:15", true},
		// A date alone means the morning of that day.
		{"2026-12-16", "2026-12-16 10:00", true},
		{"16/12/2026", "2026-12-16 10:00", true},
		{"amanhã", "", false},
		{"", "", false},
	}
	for _, c := range cases {
		got, ok := parseReturnTime(c.in, cal.loc)
		if ok != c.ok {
			t.Errorf("parseReturnTime(%q) ok = %v, want %v", c.in, ok, c.ok)
			continue
		}
		if ok && !got.Equal(at(cal, c.want)) {
			t.Errorf("parseReturnTime(%q) = %s, want %s", c.in, got, c.want)
		}
	}
}

func TestReturnFromDeadline(t *testing.T) {
	cal := testCalendar(t)
	// Tuesday afternoon.
	now := at(cal, "2026-12-15 15:00")
	cases := []struct {
		deadline string
		want     string
	}{
		{"até 17/12", "2026-12-17 10:00"},
		{"amanhã", "2026-12-16 10:00"},
		{"Retorno até sexta-feira", "2026-12-18 10:00"},
		// Today: a couple of hours from now, while the office is open.
		{"hoje", "2026-12-15 17:00"},
		// No day named: the next business day's morning.
		{"assim que possível", "2026-12-16 10:00"},
		// Christmas is a holiday and the 26th and 27th a weekend: the next opening.
		{"25/12", "2026-12-28 08:00"},
	}
	for _, c := range cases {
		got := returnFromDeadline(c.deadline, now, cal)
		if !got.Equal(at(cal, c.want)) {
			t.Errorf("returnFromDeadline(%q) = %s, want %s", c.deadline, got.In(cal.loc).Format("2006-01-02 15:04"), c.want)
		}
	}
}

func TestThreadKindOfNote(t *testing.T) {
	for kind, want := range map[string]string{
		noteUrgencyExecute:  threadKindRequest,
		noteUrgencyDecide:   threadKindRequest,
		noteUrgencyUrgent:   threadKindRequest,
		noteUrgencyRegister: threadKindNote,
		noteUrgencyOptOut:   threadKindNote,
	} {
		if got := threadKindOfNote(kind); got != want {
			t.Errorf("threadKindOfNote(%q) = %q, want %q", kind, got, want)
		}
	}
}

func TestThreadPreview(t *testing.T) {
	cal := testCalendar(t)
	contact := &threadContact{Name: "Maria Souza", Phone: "+55 11 91234-5678"}

	got := threadPreview(threadKindRequest, threadMeta{NoteKind: noteUrgencyExecute, Contact: contact, Lines: []noteLine{{Label: "Devedor", Text: "Maria Souza"}, {Label: "Pedido", Text: "reenviar o boleto"}}}, "", time.Time{}, cal.loc)
	if got != "Execução: Maria Souza — reenviar o boleto" {
		t.Errorf("request preview = %q", got)
	}

	got = threadPreview(threadKindConfirm, threadMeta{Contact: contact, Parts: []string{"Oi, Maria!", "Segue o boleto."}}, "", time.Time{}, cal.loc)
	if got != "Posso enviar?: Maria Souza — Oi, Maria! Segue o boleto." {
		t.Errorf("confirm preview = %q", got)
	}

	got = threadPreview(threadKindSchedule, threadMeta{Contact: &threadContact{Phone: "+55 11 91234-5678"}, Subject: "confirmar o pagamento"}, "", at(cal, "2026-12-16 10:00"), cal.loc)
	if !strings.HasPrefix(got, "Retorno agendado: +55 11 91234-5678 — ") || !strings.HasSuffix(got, "16/12/2026 10:00 confirmar o pagamento") {
		t.Errorf("schedule preview = %q", got)
	}

	if got := threadPreview(threadKindLesson, threadMeta{}, "Quando pedirem a segunda via, reenvie o link.", time.Time{}, cal.loc); got != "Aprendi: Quando pedirem a segunda via, reenvie o link." {
		t.Errorf("lesson preview = %q", got)
	}

	if got := threadPreview(threadKindNote, threadMeta{Text: "Enviei ao devedor:\nOi, Maria!"}, "Enviei ao devedor:\nOi, Maria!", time.Time{}, cal.loc); got != "Enviei ao devedor: Oi, Maria!" {
		t.Errorf("assistant note preview = %q", got)
	}

	long := threadPreview(threadKindNote, threadMeta{}, strings.Repeat("palavra ", 60), time.Time{}, cal.loc)
	if n := len([]rune(long)); n != threadPreviewChar || !strings.HasSuffix(long, "…") {
		t.Errorf("long preview has %d characters: %q", n, long)
	}
}

func TestThreadHistoryText(t *testing.T) {
	cal := testCalendar(t)
	meta, _ := json.Marshal(threadMeta{DecidedBy: "Ana", Answer: "pode oferecer 10% de desconto"})
	answered := threadHistoryText(models.ThreadMessage{Kind: threadKindRequest, Status: threadAnswered, Content: "IA · DECISÃO\nPedido: desconto", Meta: meta}, cal.loc)
	if !strings.HasSuffix(answered, "\n[A equipe (Ana) respondeu: pode oferecer 10% de desconto]") {
		t.Errorf("answered request:\n%s", answered)
	}

	pending := threadHistoryText(models.ThreadMessage{Kind: threadKindRequest, Status: threadPending, Content: "IA · EXECUÇÃO"}, cal.loc)
	if !strings.HasSuffix(pending, "[Pedido aguardando a equipe.]") {
		t.Errorf("pending request:\n%s", pending)
	}

	meta, _ = json.Marshal(threadMeta{Subject: "confirmar o pagamento", Draft: "Oi! Conseguiu pagar?", Guidance: []threadGuidance{{By: "Ana", Text: "pergunte também do comprovante"}}})
	sched := threadHistoryText(models.ThreadMessage{Kind: threadKindSchedule, Status: threadScheduled, DueAt: null.TimeFrom(at(cal, "2026-12-16 10:00")), Meta: meta}, cal.loc)
	for _, want := range []string{
		"Retorno ao devedor agendado por você para qua 16/12/2026 10:00: confirmar o pagamento",
		"Mensagem prevista: Oi! Conseguiu pagar?",
		"[Agendado; ainda não chegou a hora.]",
		"[Orientação da equipe (Ana) para este retorno: pergunte também do comprovante]",
	} {
		if !strings.Contains(sched, want) {
			t.Errorf("schedule history lacks %q:\n%s", want, sched)
		}
	}
}

func TestReturnTurn(t *testing.T) {
	cal := testCalendar(t)
	now := at(cal, "2026-12-16 10:00")
	sched := models.ThreadMessage{Kind: threadKindSchedule, CreatedAt: at(cal, "2026-12-15 15:00")}
	schedMeta := threadMeta{Subject: "confirmar o pagamento", Draft: "Oi! Conseguiu pagar?", Guidance: []threadGuidance{{By: "Ana", Text: "pergunte do comprovante"}}}

	turn := returnTurn(sched, schedMeta, schedMeta, now, cal.loc)
	if turn.Role != aimodels.RoleUser {
		t.Fatalf("role = %q", turn.Role)
	}
	for _, want := range []string{"AVISO DO SISTEMA", "confirmar o pagamento", "Mensagem que você previu na época: Oi! Conseguiu pagar?", "- Ana: pergunte do comprovante", "<mensagem>"} {
		if !strings.Contains(turn.Content, want) {
			t.Errorf("schedule turn lacks %q:\n%s", want, turn.Content)
		}
	}
	// The schedule's guidance shows once.
	if n := strings.Count(turn.Content, "pergunte do comprovante"); n != 1 {
		t.Errorf("guidance shows %d times:\n%s", n, turn.Content)
	}

	confirm := models.ThreadMessage{Kind: threadKindConfirm}
	confirmMeta := threadMeta{Parts: []string{"Oi!", "Conseguiu pagar?"}, Guidance: []threadGuidance{{By: "Bia", Text: "mais curto"}}}
	turn = returnTurn(confirm, confirmMeta, schedMeta, now, cal.loc)
	for _, want := range []string{"reescrever a mensagem", "(confirmar o pagamento)", "Mensagem que você tinha escrito: Oi! Conseguiu pagar?", "- Ana: pergunte do comprovante", "- Bia: mais curto"} {
		if !strings.Contains(turn.Content, want) {
			t.Errorf("confirm turn lacks %q:\n%s", want, turn.Content)
		}
	}
}

func TestParseLearnt(t *testing.T) {
	lesson, ids := parseLearnt("Segue:\n```json\n{\"aprendizado\": \"Quando o devedor pedir a segunda via, reenvie o link.\", \"substitui\": [3, \"#5\"]}\n```")
	if lesson != "Quando o devedor pedir a segunda via, reenvie o link." || !slices.Equal(ids, []int{3, 5}) {
		t.Errorf("parseLearnt = %q, %v", lesson, ids)
	}
	for _, raw := range []string{`{"aprendizado": "vazio"}`, `{"aprendizado": ""}`, "nada a aprender", `{"aprendizado": `} {
		if lesson, _ := parseLearnt(raw); lesson != "" {
			t.Errorf("parseLearnt(%q) = %q, want nothing", raw, lesson)
		}
	}
	long, _ := parseLearnt(`{"aprendizado": "` + strings.Repeat("a", 900) + `"}`)
	if n := len([]rune(long)); n != maxLessonChars {
		t.Errorf("long lesson has %d characters", n)
	}
}

func TestLessonHasPersonalData(t *testing.T) {
	for s, want := range map[string]bool{
		"Quando o devedor pedir desconto acima do limite, acione a equipe.": false,
		"Quando o devedor tiver duas parcelas em atraso, ofereça 10%.":      false,
		"O CPF 123.456.789-09 já pagou.":                                    true,
		"Processo 0001234-56.2024.8.26.0100 encerrado.":                     true,
		"Ligue para (11) 91234-5678.":                                       true,
		"Escreva para maria@exemplo.com.":                                   true,
	} {
		if got := lessonHasPersonalData(s); got != want {
			t.Errorf("lessonHasPersonalData(%q) = %v, want %v", s, got, want)
		}
	}
}

func TestLessonsInPrompt(t *testing.T) {
	cal := testCalendar(t)
	if lessonsBlock(nil, cal.loc) != "" {
		t.Fatal("no lessons should add nothing")
	}
	block := lessonsBlock([]models.Lesson{
		{CreatedAt: at(cal, "2026-12-14 10:00"), Lesson: "Quando pedirem a segunda via, reenvie o link."},
		{CreatedAt: at(cal, "2026-12-15 11:00"), Lesson: "Quando o devedor xingar, não responda."},
	}, cal.loc)
	if !strings.HasPrefix(block, "ORIENTAÇÕES QUE A EQUIPE JÁ DEU") ||
		!strings.Contains(block, "\n- (14/12/2026) Quando pedirem a segunda via, reenvie o link.\n- (15/12/2026) Quando o devedor xingar, não responda.") {
		t.Fatalf("lessons block:\n%s", block)
	}

	a := models.Assistant{Name: "Atendimento", Instructions: "INSTR", Guardrails: "GUARD"}
	p := buildPacedSystemPromptWithLessons(a, at(cal, "2026-12-15 15:00"), cal, block)
	iInstr, iLessons := strings.Index(p, "INSTRUÇÕES DO ESCRITÓRIO"), strings.Index(p, "ORIENTAÇÕES QUE A EQUIPE JÁ DEU")
	iGuard, iMarker := strings.Index(p, "LIMITES QUE VOCÊ NUNCA PODE VIOLAR"), strings.Index(p, aimodels.VolatileContextMarker)
	if iInstr < 0 || iLessons < iInstr || iGuard < iLessons || iMarker < iGuard {
		t.Fatalf("lessons must sit after the instructions and before the guardrails and the cache marker:\n%s", p)
	}
	if buildPacedSystemPrompt(a, at(cal, "2026-12-15 15:00"), cal) != buildPacedSystemPromptWithLessons(a, at(cal, "2026-12-15 15:00"), cal, "") {
		t.Fatal("without lessons the prompt must not change")
	}
}

func TestClipAndCapitalize(t *testing.T) {
	if got := clip("  olá mundo  ", 20); got != "olá mundo" {
		t.Errorf("clip short = %q", got)
	}
	if got := clip("ação rápida demais", 6); got != "ação…" {
		t.Errorf("clip long = %q", got)
	}
	if got := capitalize("execução"); got != "Execução" {
		t.Errorf("capitalize = %q", got)
	}
}

// An order is not an answer to something the assistant asked, and what it is told has to say so.
func TestOrderTurn(t *testing.T) {
	cal := testCalendar(t)
	now := at(cal, "2026-12-15 15:00")
	meta, _ := json.Marshal(threadMeta{Order: true, Answer: "Gere o acordo", DecidedBy: "Ana"})
	msg := models.ThreadMessage{Kind: threadKindRequest, Status: threadAnswered, Content: "Gere o acordo", Meta: meta}
	if got := threadHistoryText(msg, cal.loc); got != "Ordem da equipe (Ana) para esta conversa: Gere o acordo" {
		t.Errorf("history text = %q", got)
	}
	turn := suggestionApprovalTurn(&acceptedSuggestion{answer: "Gere o acordo", order: true, parsed: aiSuggestion{DecidedBy: "Ana"}}, now, cal.loc).Content
	if !strings.Contains(turn, "mandou você fazer isto nesta conversa:\nGere o acordo") || strings.Contains(turn, "respondeu ao seu pedido") {
		t.Errorf("order turn = %q", turn)
	}
}
