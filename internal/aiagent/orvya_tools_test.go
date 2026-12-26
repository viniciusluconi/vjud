package aiagent

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/orvya"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestPickAgreementForNote(t *testing.T) {
	open1 := orvya.Agreement{ID: "a1", LawsuitID: "p1", Status: "OPEN"}
	open2 := orvya.Agreement{ID: "a2", LawsuitID: "p2", Status: "OPEN"}
	done := orvya.Agreement{ID: "a3", LawsuitID: "p1", Status: "DONE"}

	if got, _ := pickAgreementForNote([]orvya.Agreement{done, open1}); got == nil || got.ID != "a1" {
		t.Fatalf("the only agreement in progress should be picked, got %+v", got)
	}
	if got, choices := pickAgreementForNote([]orvya.Agreement{open1, open2}); got != nil || len(choices) != 2 {
		t.Fatalf("two agreements in progress must be asked about, got %+v %d", got, len(choices))
	}
	if got, _ := pickAgreementForNote([]orvya.Agreement{done}); got == nil || got.ID != "a3" {
		t.Fatalf("a single closed agreement is still the one, got %+v", got)
	}
	if got, choices := pickAgreementForNote(nil); got != nil || len(choices) != 0 {
		t.Fatalf("no agreement means nothing to annotate, got %+v %d", got, len(choices))
	}
}

func TestNoteDoneForbidsPromises(t *testing.T) {
	msg := orvyaNoteDone("1234567-00.2026.8.16.0001")
	for _, want := range []string{"registrado no sistema", "Não prometa retorno", "não use acionar_equipe", "Registrar não é aceitar"} {
		if !containsFold(msg, want) {
			t.Fatalf("done message lacks %q", want)
		}
	}
}

func containsFold(s, sub string) bool {
	return strings.Contains(strings.ToLower(s), strings.ToLower(sub))
}

func TestDescribeAgreementsUsesOnlyTheAgreementInProgress(t *testing.T) {
	stale, _ := orvya.ParseInstallments("PARCELA 01 - VENCIMENTO: 20/06/2026 - VALOR: R$ 3.000,00 - STATUS: Recebido em 20/06/2026\n" +
		"PARCELA 02 - VENCIMENTO: 20/10/2026 - VALOR: R$ 1.000,00 - STATUS: PENDENTE\n" +
		"PARCELA 02 - VENCIMENTO: 20/10/2026 - VALOR: R$ 1.000,00 - STATUS: PENDENTE")
	current, _ := orvya.ParseInstallments("PARCELA 01 - VENCIMENTO: 20/06/2026 - VALOR: R$ 3.000,00 - STATUS: Recebido em 20/06/2026\n" +
		"PARCELA 02 - VENCIMENTO: 20/10/2026 - VALOR: R$ 1.000,00 - STATUS: Recebido em 20/10/2026\n" +
		"PARCELA 03 - VENCIMENTO: 20/12/2026 - VALOR: R$ 1.000,00 - STATUS: PENDENTE")
	ags := []orvya.Agreement{
		{ID: "old", LawsuitID: "p1", Status: "DONE", Installments: stale, Problems: []string{"parcela duplicada"}},
		{ID: "new", LawsuitID: "p1", Status: "OPEN", Installments: current},
		{ID: "other", LawsuitID: "p2", Status: "CANCELED"},
	}
	out := describeAgreements(ags, map[string]string{"p1": "0001", "p2": "0002"}, time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC), nil)
	if strings.Contains(out, "DADOS_INCOMPLETOS") {
		t.Fatalf("the stale copy must not block the agreement in progress:\n%s", out)
	}
	if !strings.Contains(out, "Em aberto: 1 (R$ 1.000,00)") || !strings.Contains(out, "Próxima a vencer: 20/12/2026") {
		t.Fatalf("the agreement in progress must be described:\n%s", out)
	}
	if strings.Count(out, "20/10/2026, R$ 1.000,00, em aberto") != 0 || !strings.Contains(out, "Acordo anterior do processo 0001") {
		t.Fatalf("the stale copy must be named but its installments left out:\n%s", out)
	}
	if !strings.Contains(out, "Acordo do processo 0002 · cancelado") {
		t.Fatalf("an agreement on a lawsuit with nothing in progress keeps its own description:\n%s", out)
	}
}

// An agreement the parser cannot read must not be described to the team as wrong, and the debtor
// is promised a return only when the answer depends on its installments.
func TestDescribeAgreementsIncompleteIsPrecise(t *testing.T) {
	in, problems := orvya.ParseInstallments("PARCELA 01 - VENCIMENTO: 08/01/2027 - VALOR: R$ 300,00 - STATUS: PENDENTE\n" +
		"PARCELA 02 - VENCIMENTO: 30/02/2027 - VALOR: R$ 300,00 - STATUS: PENDENTE")
	ags := []orvya.Agreement{{ID: "a", LawsuitID: "p1", Status: "OPEN", Installments: in, Problems: problems}}
	out := describeAgreements(ags, map[string]string{"p1": "0001234-56.2026.8.16.0001"}, time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC), nil)
	for _, want := range []string{"DADOS_INCOMPLETOS", "parcela 02 com vencimento inválido (30/02/2027)", "não depende disso", "não diga que vai conferir nada", "sem dizer que o acordo está errado"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "R$ 300,00") {
		t.Fatalf("installments of an unreadable agreement must not be given:\n%s", out)
	}
}

type saoPaulo struct{}

func (saoPaulo) GetAppTimezone() string { return "America/Sao_Paulo" }

// At 22h in São Paulo it is already tomorrow in UTC.
func TestInstallmentOfTheDayIsNotOverdueAtNight(t *testing.T) {
	lo := logf.New(logf.Opts{})
	settings, err := ai.New(ai.Opts{DB: testutil.NewDB(t, "aiagent"), Lo: &lo, I18n: testutil.NewI18n(t), Settings: saoPaulo{}})
	if err != nil {
		t.Fatal(err)
	}
	env := orvyaEnv{m: &Manager{ai: settings}}
	in, _ := orvya.ParseInstallments("PARCELA 01 - VENCIMENTO: 14/12/2026 - VALOR: R$ 300,00 - STATUS: PENDENTE")
	ags := []orvya.Agreement{{ID: "a", LawsuitID: "p1", Status: "OPEN", Installments: in}}
	for hour, overdue := range map[int]bool{22: false, 25: true} {
		now := env.now(ai.WithNow(t.Context(), time.Date(2026, 12, 14, hour+3, 0, 0, 0, time.UTC)))
		if out := describeAgreements(ags, nil, now, nil); strings.Contains(out, "vencida(s)") != overdue {
			t.Fatalf("at %s:\n%s", now, out)
		}
	}
}

func TestOrvyaMessagesDoNotForceAPromise(t *testing.T) {
	if !strings.Contains(orvyaUnavailableMsg, "pare aí") || !strings.Contains(orvyaUnavailableMsg, "Só se a resposta depender") {
		t.Fatalf("FALHA_CONSULTA must only promise a return when the answer needs the data: %s", orvyaUnavailableMsg)
	}
	if !strings.Contains(notifyTeamNext, "pare na resposta") {
		t.Fatalf("acionar_equipe's result must not push a deadline: %s", notifyTeamNext)
	}
}

func TestContactNameFromOrvya(t *testing.T) {
	cases := []struct{ orvyaName, first, last, wantFirst, wantLast string }{
		{"Ana Paula de Souza", "ZEZINHO", "", "Ana", "Paula de Souza"},
		{"ANA PAULA DE SOUZA - Devedora", "Ana", "Souza - Devedora", "ANA", "PAULA DE SOUZA - Devedora"},
		{"Bruno  Lima", "Bruninho", "", "Bruno", "Lima"},
	}
	for _, c := range cases {
		f, l := contactNameFromOrvya(c.orvyaName, c.first, c.last)
		if f != c.wantFirst || l != c.wantLast {
			t.Fatalf("%q over %q %q: got %q %q", c.orvyaName, c.first, c.last, f, l)
		}
	}
}

func TestTeamNoteLayout(t *testing.T) {
	n := teamNoteContent{
		Kind: noteUrgencyExecute,
		Lines: []noteLine{
			{Label: "Devedor", Text: readableNumbers("Ana Souza, CPF 12345678901 · " + formatPhoneBR("554599998888"))},
			{Label: "Processo", Text: readableNumbers("00012345620268160001 · Loja X")},
			{Label: "Pedido", Text: "Quer pagar a parcela de janeiro no dia 20 <b>."},
			{Label: "Prazo prometido ao devedor", Text: ""},
		},
		Todo:       noteTodo([]byte(`["Confirmar ao devedor o vencimento da parcela de janeiro", " - Decidir o pedido"]`), ""),
		Suggestion: noteSuggestion([]byte(`[{"texto":"Confirmado no Orvya:","detalhes":["- 20/01/2027 - R$ 500,00"]},{"texto":"Informar que pode pagar com o boleto, mesmo vencido."},{"texto":"  "}]`)),
	}
	html := n.html()
	want := "<p><strong>IA · EXECUÇÃO</strong></p>" +
		"<p><strong>Devedor:</strong> Ana Souza, CPF 123.456.789-01 · (45) 9999-8888<br>" +
		"<strong>Processo:</strong> 0001234-56.2026.8.16.0001 · Loja X<br>" +
		"<strong>Pedido:</strong> Quer pagar a parcela de janeiro no dia 20 &lt;b&gt;.</p>" +
		"<p><strong>O que fazer:</strong></p><ol><li>Confirmar ao devedor o vencimento da parcela de janeiro</li><li>Decidir o pedido</li></ol>" +
		"<p><strong>Sugestão:</strong></p><ol><li>Confirmado no Orvya:<ul><li>20/01/2027 - R$ 500,00</li></ul></li><li>Informar que pode pagar com o boleto, mesmo vencido.</li></ol>"
	if html != want {
		t.Fatalf("html:\n%s\nwant:\n%s", html, want)
	}
	text := n.text()
	if !strings.Contains(text, "Sugestão:\n1. Confirmado no Orvya:\n   • 20/01/2027 - R$ 500,00\n2. Informar") || strings.Contains(text, "Prazo") {
		t.Fatal(text)
	}
	n.Lines[3].Text = "até amanhã, 16/12"
	if !strings.Contains(n.html(), "<br><strong>Prazo prometido ao devedor:</strong> até amanhã, 16/12</p>") {
		t.Fatal(n.html())
	}
	var meta map[string]any
	if err := json.Unmarshal(suggestionMeta(n), &meta); err != nil {
		t.Fatal(err)
	}
	if sg := meta["ai_suggestion"].(map[string]any); sg["status"] != suggestionPending || len(sg["items"].([]any)) != 2 {
		t.Fatalf("suggestion meta: %v", meta)
	}
	if suggestionMeta(teamNoteContent{Kind: noteUrgencyExecute}) != nil {
		t.Fatal("a note without suggestion has no meta")
	}

	reg := teamNoteContent{Kind: noteUrgencyRegister, Quote: "[IA WhatsApp 15/12/2026 07:23] Devedor informou."}
	if got := reg.text(); !strings.Contains(got, "IA · REGISTRO\n_[IA WhatsApp") || !strings.HasSuffix(got, "Nada a fazer: só registro.") {
		t.Fatal(got)
	}
	if got := noteTodo([]byte(`"Reenviar o boleto"`), ""); len(got) != 1 || got[0] != "Reenviar o boleto" {
		t.Fatalf("a single string is one item: %q", got)
	}
	if got := noteTodo(nil, "Conferir o cadastro"); len(got) != 1 {
		t.Fatalf("the older field still works: %q", got)
	}
	if got := noteSuggestion([]byte(`["Dizer que o boleto vale mesmo vencido"]`)); len(got) != 1 || got[0].Text != "Dizer que o boleto vale mesmo vencido" {
		t.Fatalf("plain strings are items: %v", got)
	}
}

func TestSuggestionDecisionLine(t *testing.T) {
	if got := suggestionDecisionLine(map[string]any{}); got != "" {
		t.Fatal(got)
	}
	cases := map[string]string{
		suggestionPending:  "aguardando a decisão",
		suggestionAccepted: "(Maria) aceitou",
		suggestionRejected: "(Maria) recusou esta sugestão: não a use",
	}
	for status, want := range cases {
		got := suggestionDecisionLine(map[string]any{"ai_suggestion": map[string]any{"status": status, "decided_by": "Maria"}})
		if !strings.Contains(got, want) {
			t.Fatalf("%s: %q", status, got)
		}
	}
	s := &acceptedSuggestion{NoteAt: time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC), parsed: aiSuggestion{DecidedBy: "Maria", Items: []suggestionItem{{Text: "Informar que pode pagar com o boleto"}}}}
	turn := suggestionApprovalTurn(s, time.Date(2026, 12, 15, 10, 5, 0, 0, time.UTC), time.UTC)
	if turn.Role != aimodels.RoleUser || !strings.Contains(turn.Content, "NOTA INTERNA DA EQUIPE (Maria)") || !strings.Contains(turn.Content, "1. Informar que pode pagar com o boleto") {
		t.Fatal(turn.Content)
	}
}
