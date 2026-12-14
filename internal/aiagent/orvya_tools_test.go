package aiagent

import (
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/orvya"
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
