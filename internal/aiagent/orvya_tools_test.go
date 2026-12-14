package aiagent

import (
	"strings"
	"testing"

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
