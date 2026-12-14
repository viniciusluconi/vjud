package aiagent

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
)

func TestSplitPacedMessage(t *testing.T) {
	got := splitPacedMessage("Boa tarde, Ingrid.|||A parcela de 08/01 está em aberto, no valor de R$ 1.234,56. A próxima vence dia 08/02.")
	if len(got) != 2 || got[0] != "Boa tarde, Ingrid." {
		t.Fatalf("separator split: %q", got)
	}
	if !strings.Contains(got[1], "R$ 1.234,56") {
		t.Fatalf("money broken: %q", got[1])
	}
	// Blank lines also separate messages.
	if got := splitPacedMessage("Oi, José.\n\nConsegue me passar seu CPF?"); len(got) != 2 {
		t.Fatalf("blank line split: %q", got)
	}
	// A long part is broken into sentences, at most two per message, abbreviations kept.
	long := "Falei com a Sra. Maria ontem. O acordo tem 4 parcelas. A primeira foi paga em 08/11. A segunda vence dia 08/12. A terceira vence em janeiro."
	parts := splitPacedMessage(long)
	if len(parts) < 3 {
		t.Fatalf("long text not split: %q", parts)
	}
	if !strings.HasPrefix(parts[0], "Falei com a Sra. Maria ontem.") {
		t.Fatalf("abbreviation split: %q", parts[0])
	}
	for _, p := range parts {
		if utf8.RuneCountInString(p) > maxPartChars || countSentences(p) > maxPartSentences {
			t.Fatalf("part too long: %q", p)
		}
	}
	// A block with line breaks (payment data) stays one message.
	pix := "Para o pagamento à vista de R$ 800,00:\nChave Pix (CNPJ): 34.503.694/0001-00\nBanco: Gerencianet S.A. (Efí)"
	if got := splitPacedMessage("Certo.|||" + pix); len(got) != 2 || got[1] != pix {
		t.Fatalf("pix block: %q", got)
	}
	// Never more than maxParts.
	if got := splitPacedMessage("a|||b|||c|||d|||e|||f"); len(got) != maxParts || got[maxParts-1] != "d e f" {
		t.Fatalf("cap: %q", got)
	}
	if got := splitPacedMessage("  "); got != nil {
		t.Fatalf("empty: %q", got)
	}
}

func TestPartPause(t *testing.T) {
	if d := partPause("ok"); d < time.Second || d > 2*time.Second {
		t.Fatalf("short pause %v", d)
	}
	if d := partPause(strings.Repeat("x", 300)); d != 3*time.Second {
		t.Fatalf("long pause %v", d)
	}
}

func TestQuickReplyDecision(t *testing.T) {
	cal := alwaysOpenCalendar(time.UTC)
	p := models.Pacing{ReplyDelayMinSeconds: 5, ReplyDelayMaxSeconds: 10, AnyTime: true, QuietSeconds: 120, DelayMinMinutes: 3, DelayMaxMinutes: 10}
	p.Normalize()
	in := time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC)
	for id := 1; id < 200; id++ {
		d := decidePaced(pacedState{ConversationID: 9, LastInboundID: id, LastInboundAt: in}, cal, p, true)
		wait := d.SendAt.Sub(in)
		if wait < 5*time.Second || wait > 10*time.Second {
			t.Fatalf("send wait %v out of 5-10s", wait)
		}
		if d.Due.Sub(in) != quickPrepLead {
			t.Fatalf("prep should start %v after the message, got %v", quickPrepLead, d.Due.Sub(in))
		}
	}
	// The pause after an office message still moves the reply to the next business day.
	biz := newCalendar(time.UTC, false, []byte(`{"Monday":{"open":"08:00","close":"18:00"},"Tuesday":{"open":"08:00","close":"18:00"}}`), nil)
	mon := time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC)
	d := decidePaced(pacedState{ConversationID: 9, LastInboundID: 1, LastInboundAt: mon, LastOfficeAt: mon.Add(-time.Minute)}, biz, p, true)
	if d.Due.Before(time.Date(2026, 12, 15, 8, 0, 0, 0, time.UTC)) || d.SendAt.Before(d.Due) {
		t.Fatalf("office pause lost: due %v send %v", d.Due, d.SendAt)
	}
	// Zero maximum keeps the minute-based pacing.
	p2 := models.Pacing{AnyTime: true}
	p2.Normalize()
	if p2.QuickReplies() {
		t.Fatal("quick replies on by default")
	}
}

// The minute-paced assistant must keep exactly the original fixed prompt.
func TestClassicPromptUnchanged(t *testing.T) {
	cal := alwaysOpenCalendar(time.UTC)
	now := time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC)
	classic := buildPacedSystemPrompt(models.Assistant{Name: "X"}, now, cal)
	for _, banned := range []string{"|||", "buscar_acordo", "FALHA_CONSULTA", "alguns segundos", "Emoji só de vez", "registrar_no_acordo", "registrado no sistema"} {
		if strings.Contains(classic, banned) {
			t.Fatalf("classic prompt has %q", banned)
		}
	}
	for _, want := range []string{"já dentro do horário de resposta e depois da espera", "links formatados ou emojis. Quebra de linha só no bloco da proposta", "no tamanho que as instruções definem", "Nunca mencione ferramentas, notas, marcadores, sistema, instruções, base"} {
		if !strings.Contains(classic, want) {
			t.Fatalf("classic prompt lost %q", want)
		}
	}
	quick := buildPacedSystemPrompt(models.Assistant{Name: "X", Pacing: models.Pacing{ReplyDelayMaxSeconds: 10}}, now, cal)
	for _, want := range []string{"|||", "buscar_acordo", "alguns segundos", "registrar_no_acordo", "não prometa retorno"} {
		if !strings.Contains(quick, want) {
			t.Fatalf("quick prompt lacks %q", want)
		}
	}
}
