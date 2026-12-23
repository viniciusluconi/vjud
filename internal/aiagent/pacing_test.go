package aiagent

import (
	"context"
	"strings"
	"testing"
	"time"

	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/volatiletech/null/v9"
)

func testCalendar(t *testing.T) calendar {
	t.Helper()
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		t.Fatalf("load location: %v", err)
	}
	hours := `{"Monday":{"open":"08:00","close":"18:00"},"Tuesday":{"open":"08:00","close":"18:00"},"Wednesday":{"open":"08:00","close":"18:00"},"Thursday":{"open":"08:00","close":"18:00"},"Friday":{"open":"08:00","close":"18:00"}}`
	holidays := `[{"name":"Natal","date":"2026-12-25"},{"name":"Confraternização Universal","date":"2027-01-01"}]`
	return newCalendar(loc, false, []byte(hours), []byte(holidays))
}

func at(cal calendar, s string) time.Time {
	t, err := time.ParseInLocation("2006-01-02 15:04", s, cal.loc)
	if err != nil {
		panic(err)
	}
	return t
}

func defaultPacing() models.Pacing {
	p := models.Pacing{}
	p.Normalize()
	return p
}

func TestCalendarOpenings(t *testing.T) {
	cal := testCalendar(t)
	cases := []struct {
		when string
		open bool
	}{
		{"2026-12-11 10:00", true},  // Friday
		{"2026-12-11 07:59", false}, // before opening
		{"2026-12-11 18:00", false}, // closing time is exclusive
		{"2026-12-12 10:00", false}, // Saturday
		{"2026-12-25 10:00", false}, // Christmas (Friday)
	}
	for _, c := range cases {
		if got := cal.isOpen(at(cal, c.when)); got != c.open {
			t.Errorf("isOpen(%s) = %v, want %v", c.when, got, c.open)
		}
	}
	if got := cal.nextOpen(at(cal, "2026-12-11 18:30")); !got.Equal(at(cal, "2026-12-14 08:00")) {
		t.Errorf("nextOpen(Friday evening) = %v, want Monday 08:00", got)
	}
	if got := cal.nextBusinessDayOpening(at(cal, "2026-12-24 10:00")); !got.Equal(at(cal, "2026-12-28 08:00")) {
		t.Errorf("next business day after 24/12 = %v, want Monday 28/12 08:00 (25/12 is a holiday)", got)
	}
	if got := cal.nextBusinessDayOpening(at(cal, "2026-12-31 09:00")); !got.Equal(at(cal, "2027-01-04 08:00")) {
		t.Errorf("next business day after 31/12 = %v, want Monday 04/01 08:00", got)
	}
}

func TestDecidePacedWithinHours(t *testing.T) {
	cal := testCalendar(t)
	st := pacedState{ConversationID: 7, LastInboundID: 100, LastInboundAt: at(cal, "2026-12-10 10:00")}
	d := decidePaced(st, cal, defaultPacing(), true)
	min, max := at(cal, "2026-12-10 10:05"), at(cal, "2026-12-10 10:12")
	if d.Due.Before(min) || d.Due.After(max) {
		t.Fatalf("due = %v, want between %v and %v (2 min quiet + 3..10 min)", d.Due, min, max)
	}
	// The delay is stable for the same message, so repeated sweeps agree.
	if again := decidePaced(st, cal, defaultPacing(), true); !again.Due.Equal(d.Due) {
		t.Fatalf("due changed between sweeps: %v vs %v", d.Due, again.Due)
	}
	if !d.WindowEnd.Equal(st.LastInboundAt.Add(24*time.Hour - 5*time.Minute)) {
		t.Fatalf("window end = %v", d.WindowEnd)
	}
}

func TestDecidePacedOffHoursGoesToNextMorning(t *testing.T) {
	cal := testCalendar(t)
	for _, when := range []string{"2026-12-11 19:00", "2026-12-12 11:00", "2026-12-13 22:00"} {
		st := pacedState{ConversationID: 9, LastInboundID: 55, LastInboundAt: at(cal, when)}
		d := decidePaced(st, cal, defaultPacing(), true)
		if d.Due.Before(at(cal, "2026-12-14 08:00")) || !d.Due.Before(at(cal, "2026-12-14 09:30")) {
			t.Errorf("message at %s: due = %v, want Monday between 08:00 and 09:30", when, d.Due)
		}
	}
	// Friday 19:00 -> Monday morning is past the 24-hour window.
	st := pacedState{ConversationID: 9, LastInboundID: 55, LastInboundAt: at(cal, "2026-12-11 19:00")}
	d := decidePaced(st, cal, defaultPacing(), true)
	if !d.Due.After(d.WindowEnd) {
		t.Errorf("expected the window to close before Monday's reply: due %v, window end %v", d.Due, d.WindowEnd)
	}
	// Late afternoon: quiet + delay pass the 18:00 close -> next morning.
	st = pacedState{ConversationID: 3, LastInboundID: 8, LastInboundAt: at(cal, "2026-12-10 17:58")}
	d = decidePaced(st, cal, defaultPacing(), true)
	if d.Due.Before(at(cal, "2026-12-11 08:00")) || !d.Due.Before(at(cal, "2026-12-11 09:30")) {
		t.Errorf("message at 17:58: due = %v, want next morning", d.Due)
	}
}

func TestDecidePacedOfficePause(t *testing.T) {
	cal := testCalendar(t)
	// The office wrote this morning: the pause lasts until the next business day and the
	// customer's message is left to the team, not answered the next morning.
	st := pacedState{ConversationID: 4, LastInboundID: 20, LastInboundAt: at(cal, "2026-12-10 10:00"), LastOfficeAt: at(cal, "2026-12-10 09:30")}
	d := decidePaced(st, cal, defaultPacing(), true)
	if !d.OfficePaused {
		t.Fatalf("message after this morning's office message must be left to the team: %+v", d)
	}
	if d.Due.Before(at(cal, "2026-12-11 08:00")) {
		t.Fatalf("due = %v, the pause must last until Friday morning", d.Due)
	}
	// The office wrote yesterday: the pause is over.
	st.LastOfficeAt = at(cal, "2026-12-09 16:00")
	d = decidePaced(st, cal, defaultPacing(), true)
	if d.OfficePaused || d.Due.After(at(cal, "2026-12-10 10:12")) {
		t.Fatalf("decision = %+v, the pause from yesterday should not affect today's reply", d)
	}
	// Office on Friday afternoon: what the customer writes over the weekend is not answered.
	st = pacedState{ConversationID: 4, LastInboundID: 21, LastInboundAt: at(cal, "2026-12-12 11:00"), LastOfficeAt: at(cal, "2026-12-11 14:00")}
	if d = decidePaced(st, cal, defaultPacing(), true); !d.OfficePaused {
		t.Fatalf("saturday message after friday's office message: %+v, want silence", d)
	}
	// Monday the pause is over.
	st = pacedState{ConversationID: 4, LastInboundID: 22, LastInboundAt: at(cal, "2026-12-14 09:00"), LastOfficeAt: at(cal, "2026-12-11 14:00")}
	if d = decidePaced(st, cal, defaultPacing(), true); d.OfficePaused {
		t.Fatalf("monday message: %+v, the pause from friday is over", d)
	}
	// No office message.
	if d = decidePaced(pacedState{ConversationID: 4, LastInboundID: 23, LastInboundAt: at(cal, "2026-12-10 10:00")}, cal, defaultPacing(), true); d.OfficePaused {
		t.Fatalf("no office message: %+v", d)
	}
	// Disabled pause.
	p := defaultPacing()
	p.OfficePauseDisabled = true
	d = decidePaced(pacedState{ConversationID: 4, LastInboundID: 20, LastInboundAt: at(cal, "2026-12-10 10:00"), LastOfficeAt: at(cal, "2026-12-10 09:30")}, cal, p, true)
	if d.OfficePaused || d.Due.After(at(cal, "2026-12-10 10:12")) {
		t.Fatalf("decision = %+v with the pause disabled", d)
	}
}

// The case of 2026-12-15: the office wrote, the debtor answered "Ok" seconds later, and the
// assistant answered it the next morning. It must stay silent instead.
func TestOfficeReplyThenCustomerOkStaysSilent(t *testing.T) {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	cal := newCalendar(loc, false,
		[]byte(`{"Monday":{"open":"08:00","close":"18:00"},"Tuesday":{"open":"08:00","close":"18:00"},"Wednesday":{"open":"08:00","close":"18:00"},"Thursday":{"open":"08:00","close":"18:00"},"Friday":{"open":"08:00","close":"18:00"}}`),
		[]byte(`[]`))
	p := models.Pacing{AnyTime: true, QuietSeconds: 120, DelayMinMinutes: 3, DelayMaxMinutes: 10, MorningSpreadMinutes: 90, ReplyDelayMinSeconds: 30, ReplyDelayMaxSeconds: 60, BusinessHoursID: 2}
	office := time.Date(2026, 12, 14, 13, 28, 6, 0, loc)
	ok := time.Date(2026, 12, 14, 13, 28, 32, 0, loc)
	if d := decidePaced(pacedState{ConversationID: 12, LastInboundID: 345, LastInboundAt: ok, LastOfficeAt: office}, cal, p, true); !d.OfficePaused {
		t.Fatalf("reply after the office message: %+v, want silence", d)
	}
}

func TestDecidePacedAlwaysOpenAndNonWhatsApp(t *testing.T) {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	cal := alwaysOpenCalendar(loc)
	st := pacedState{ConversationID: 1, LastInboundID: 2, LastInboundAt: time.Date(2026, 12, 12, 23, 0, 0, 0, loc)}
	d := decidePaced(st, cal, defaultPacing(), false)
	if d.Due.After(st.LastInboundAt.Add(12 * time.Minute)) {
		t.Fatalf("always-open due = %v", d.Due)
	}
	if !d.WindowEnd.IsZero() {
		t.Fatalf("non-WhatsApp channel must not have a window")
	}
}

func TestSanitizePacedReply(t *testing.T) {
	in := "[qui 11/12/2026 15:42 · VOCÊ (IA)]\n**Bom dia.** O parcelado é só por boleto.\n[[confirm]]\nDeu certo?"
	got := sanitizePacedReply(in)
	if got != "Bom dia. O parcelado é só por boleto.\n\nDeu certo?" && got != "Bom dia. O parcelado é só por boleto.\nDeu certo?" {
		t.Fatalf("sanitize = %q", got)
	}
	if sanitizePacedReply("## Título\nTexto") != "Título\nTexto" {
		t.Fatalf("heading not stripped: %q", sanitizePacedReply("## Título\nTexto"))
	}
}

func TestCalendarBlockAndPrompt(t *testing.T) {
	cal := testCalendar(t)
	block := calendarBlock(at(cal, "2026-12-11 15:42"), cal)
	for _, want := range []string{"sexta-feira, 11/12/2026, 15:42", "Hoje é dia útil", "Próximo dia útil: segunda-feira, 14/12/2026", "25/12 (Natal)"} {
		if !strings.Contains(block, want) {
			t.Errorf("calendar block missing %q:\n%s", want, block)
		}
	}
	block = calendarBlock(at(cal, "2026-12-24 10:00"), cal)
	if !strings.Contains(block, "Próximo dia útil: segunda-feira, 28/12/2026") {
		t.Errorf("christmas eve block:\n%s", block)
	}
	block = calendarBlock(at(cal, "2026-12-10 10:00"), cal)
	if !strings.Contains(block, "11/12/2026 (amanhã)") {
		t.Errorf("thursday block should say tomorrow:\n%s", block)
	}
	a := models.Assistant{Name: "Atendimento FL", Description: "QUEM", Instructions: "INSTR", Guardrails: "GUARD"}
	p := buildPacedSystemPrompt(a, at(cal, "2026-12-11 15:42"), cal)
	iDesc, iInstr, iGuard := strings.Index(p, "QUEM VOCÊ É\nQUEM"), strings.Index(p, "INSTRUÇÕES DO ESCRITÓRIO"), strings.Index(p, "LIMITES QUE VOCÊ NUNCA PODE VIOLAR\nGUARD")
	iMarker, iDate := strings.Index(p, aimodels.VolatileContextMarker), strings.Index(p, "DATA E HORA\nAgora: sexta-feira")
	if iDesc < 0 || iInstr < iDesc || iGuard < iInstr || iMarker < iGuard || iDate < iMarker {
		t.Fatalf("prompt sections out of order (the date must come after the cache marker, at the end):\n%s", p)
	}
	// The cacheable part must not change between two calls a minute apart.
	p2 := buildPacedSystemPrompt(a, at(cal, "2026-12-11 15:43"), cal)
	if p[:iMarker] != p2[:strings.Index(p2, aimodels.VolatileContextMarker)] {
		t.Fatalf("stable prompt part changed with the time")
	}
	for _, banned := range []string{"[[confirm]]", "[[suggestions]]", "markdown (bold"} {
		if strings.Contains(p, banned) {
			t.Errorf("paced prompt must not carry %q", banned)
		}
	}
}

func TestPreviewNowSimulatesResponseHours(t *testing.T) {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	cal := newCalendar(loc, false,
		[]byte(`{"Monday":{"open":"08:00","close":"18:00"},"Tuesday":{"open":"08:00","close":"18:00"},"Wednesday":{"open":"08:00","close":"18:00"},"Thursday":{"open":"08:00","close":"18:00"},"Friday":{"open":"08:00","close":"18:00"}}`),
		[]byte(`[{"name":"Natal","date":"2026-12-25"}]`))
	friNight := time.Date(2026, 12, 11, 22, 3, 0, 0, loc)
	if got, want := previewNow(cal, friNight), time.Date(2026, 12, 14, 8, 45, 0, 0, loc); !got.Equal(want) {
		t.Errorf("friday night -> %v, want %v", got, want)
	}
	open := time.Date(2026, 12, 14, 10, 30, 0, 0, loc)
	if got := previewNow(cal, open); !got.Equal(open) {
		t.Errorf("open hours must stay as is, got %v", got)
	}
	christmasEve := time.Date(2026, 12, 24, 19, 0, 0, 0, loc)
	if got, want := previewNow(cal, christmasEve), time.Date(2026, 12, 28, 8, 45, 0, 0, loc); !got.Equal(want) {
		t.Errorf("christmas eve night -> %v, want %v (skips the holiday and the weekend)", got, want)
	}
	if got := previewNow(alwaysOpenCalendar(loc), friNight); !got.Equal(friNight) {
		t.Errorf("always open must stay as is, got %v", got)
	}
}

func TestExtractPacedMessageDropsLeakedReasoning(t *testing.T) {
	leaked := "Fernanda aceitou as 5x, então preciso fechar com o resumo e pedir confirmação antes de acionar a equipe.\n\n" +
		"Conferindo a conta: 5 × R$ 200,00 = R$ 1.000,00.\n\nBoa tarde ou bom dia? São 10:30, então é bom dia.\n\n" +
		"<mensagem>Bom dia, Fernanda. Então fica assim: 5x de R$ 200,00, a primeira em 08/01 e as demais todo dia 08. Posso seguir?</mensagem>"
	msg, outside, blocked := extractPacedMessage(leaked)
	if blocked != "" || msg != "Bom dia, Fernanda. Então fica assim: 5x de R$ 200,00, a primeira em 08/01 e as demais todo dia 08. Posso seguir?" {
		t.Fatalf("msg = %q, blocked = %q", msg, blocked)
	}
	if !strings.Contains(outside, "Conferindo a conta") {
		t.Fatalf("outside text not reported: %q", outside)
	}

	// Without the marking nothing may be sent, however clean the text looks.
	if msg, _, blocked := extractPacedMessage("Fernanda aceitou as 5x. Bom dia, Fernanda. Posso seguir?"); msg != "" || blocked == "" {
		t.Fatalf("untagged answer must be blocked, got msg=%q", msg)
	}
	// Internal terms inside the marking block the send.
	if msg, _, blocked := extractPacedMessage("<mensagem>Vou usar acionar_equipe agora.</mensagem>"); msg != "" || !strings.Contains(blocked, "acionar_equipe") {
		t.Fatalf("internal term must block, got msg=%q blocked=%q", msg, blocked)
	}
	if _, _, blocked := extractPacedMessage("<mensagem>Isso está fora da minha alçada.</mensagem>"); blocked == "" {
		t.Fatalf("'alçada' must block")
	}
	// The last marked message wins; a missing closing tag still yields the text.
	if msg, _, _ := extractPacedMessage("<mensagem>rascunho</mensagem> <mensagem>Bom dia, José. Posso seguir?"); msg != "Bom dia, José. Posso seguir?" {
		t.Fatalf("last message = %q", msg)
	}
	// Empty marking blocks too.
	if _, _, blocked := extractPacedMessage("<mensagem>  </mensagem>"); blocked == "" {
		t.Fatalf("empty message must block")
	}
	// The ODSign walkthrough legitimately says "seguir as instruções": it must pass.
	if msg, _, blocked := extractPacedMessage("<mensagem>É só abrir o link que a ODSign enviou, seguir as instruções e tirar a foto do documento.</mensagem>"); blocked != "" || msg == "" {
		t.Fatalf("legit message blocked: %q", blocked)
	}
}

func TestPacedPromptAsksForTaggedMessage(t *testing.T) {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	p := buildPacedSystemPrompt(models.Assistant{Name: "Assistente"}, time.Date(2026, 12, 14, 10, 30, 0, 0, loc), alwaysOpenCalendar(loc))
	if !strings.Contains(p, "<mensagem> e </mensagem>") || !strings.Contains(p, "Nunca escreva isso no texto") {
		t.Fatalf("prompt must ask for the <mensagem> marking and keep reasoning out of the text")
	}
}

func TestSilenceToolStopsOnlyOnRepeat(t *testing.T) {
	out := &runOutcome{}
	tool := &silenceTool{outcome: out}
	if _, err := tool.Execute(context.Background(), `{"motivo":"só um emoji, nada pendente"}`); err != nil {
		t.Fatal(err)
	}
	if tool.StopsRun() {
		t.Fatalf("the first call must let the model finish (or call the team first)")
	}
	_, _ = tool.Execute(context.Background(), `{"motivo":"de novo"}`)
	if !tool.StopsRun() || !out.silent || len(out.trace) != 2 {
		t.Fatalf("second call must stop the run; stops=%v silent=%v trace=%v", tool.StopsRun(), out.silent, out.trace)
	}
}

func TestAnyTimeRepliesOutsideBusinessHoursButKeepsOfficePause(t *testing.T) {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	cal := newCalendar(loc, false,
		[]byte(`{"Monday":{"open":"08:00","close":"18:00"},"Tuesday":{"open":"08:00","close":"18:00"},"Wednesday":{"open":"08:00","close":"18:00"},"Thursday":{"open":"08:00","close":"18:00"},"Friday":{"open":"08:00","close":"18:00"}}`),
		[]byte(`[]`))
	p := models.Pacing{AnyTime: true, QuietSeconds: 120, DelayMinMinutes: 3, DelayMaxMinutes: 10, MorningSpreadMinutes: 90}
	sat := time.Date(2026, 12, 12, 23, 10, 0, 0, loc)
	d := decidePaced(pacedState{ConversationID: 7, LastInboundID: 70, LastInboundAt: sat}, cal, p, true)
	if d.Due.Before(sat.Add(5*time.Minute)) || d.Due.After(sat.Add(13*time.Minute)) {
		t.Fatalf("saturday night reply due %v, want 5-12 min after %v", d.Due, sat)
	}
	// After an office message the pause still holds until the next business morning, and the
	// customer's message is left to the team.
	office := time.Date(2026, 12, 12, 22, 0, 0, 0, loc)
	d = decidePaced(pacedState{ConversationID: 7, LastInboundID: 71, LastInboundAt: sat, LastOfficeAt: office}, cal, p, true)
	if !d.OfficePaused {
		t.Fatalf("after an office message: %+v, want silence", d)
	}
	if mon := time.Date(2026, 12, 14, 8, 0, 0, 0, loc); d.Due.Before(mon) {
		t.Fatalf("after an office message due %v, want the pause until monday 08:00", d.Due)
	}
}

func TestPacedAnswerCheck(t *testing.T) {
	out := &runOutcome{}
	check := pacedAnswerCheck(out)
	if fix := check("<mensagem>Bom dia.</mensagem>"); fix != "" {
		t.Fatalf("a valid answer must pass, got %q", fix)
	}
	for _, bad := range []string{"", "Bom dia.", "<mensagem></mensagem>", "<mensagem>vou usar acionar_equipe</mensagem>"} {
		if fix := check(bad); !strings.Contains(fix, "<mensagem>") {
			t.Fatalf("answer %q must be sent back, got %q", bad, fix)
		}
	}
	if len(out.trace) != 4 {
		t.Fatalf("each correction must show in the trace, got %v", out.trace)
	}
	out.silent, out.silenceReason = true, "placeholder"
	if fix := check(""); fix != "" || !out.silent {
		t.Fatalf("a silent run with no message must stay silent and not be sent back, got %q silent=%v", fix, out.silent)
	}
	if fix := check("<mensagem>Bom dia.</mensagem>"); fix != "" || out.silent || out.silenceReason != "" {
		t.Fatalf("a valid message written after nao_responder must replace the silence; fix=%q silent=%v", fix, out.silent)
	}
}

// Without the login and the message, the tools of another system take a signed-in customer for a stranger and never accept a
// confirmation.
func TestPacedToolContextIdentifiesTheCustomerAndTheMessage(t *testing.T) {
	conv := cmodels.Conversation{UUID: "conv", InboxID: 5}
	conv.Contact.ID, conv.Contact.Type, conv.Contact.ExternalUserID = 7, "contact", null.StringFrom("ods-10.abc")
	inbound := func(uuid string) cmodels.Message {
		return cmodels.Message{UUID: uuid, Type: cmodels.MessageIncoming, SenderType: cmodels.SenderTypeContact}
	}
	msgs := []cmodels.Message{inbound("first"), {UUID: "reply", Type: cmodels.MessageOutgoing}, inbound("yes"), {UUID: "note", Type: cmodels.MessageOutgoing, Private: true}}
	tctx := pacedToolContext(conv, msgs, &runOutcome{})
	if tctx.ContactExternalID != "ods-10.abc" || tctx.MessageUUID != "yes" || tctx.ContactID != 7 || tctx.ConversationUUID != "conv" || tctx.InboxID != 5 {
		t.Errorf("unexpected tool context: %+v", tctx)
	}
	if tctx := pacedToolContext(conv, nil, &runOutcome{}); tctx.MessageUUID != "" {
		t.Error("no customer message, no confirmation")
	}
}
