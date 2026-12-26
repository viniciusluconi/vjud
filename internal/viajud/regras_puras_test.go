package viajud

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCheckDelivery(t *testing.T) {
	full := object{"gerar_peca": true, "peca": "@AUTOS: 1\nRequer."}
	decline := func(situation, reason string) object {
		return object{"gerar_peca": false, "peca": "", "situacao_sem_peca": situation, "motivo_sem_peca": reason}
	}
	assert.Empty(t, checkDelivery(full, "", false))
	assert.NotEmpty(t, checkDelivery(object{"gerar_peca": true, "peca": "só um texto"}, "", false), "the office's markup is missing")
	assert.NotEmpty(t, checkDelivery(object{"gerar_peca": true, "peca": "@AUTOS: 1"}, "", false), "there is no body")
	assert.Empty(t, checkDelivery(decline("ato_atendido", "A petição foi juntada no mov. 30."), "", false))
	assert.NotEmpty(t, checkDelivery(decline("ato_atendido", "A petição foi juntada no mov. 30."), "peça a citação", false), "a petition was asked for")
	assert.NotEmpty(t, checkDelivery(decline("sem_medida_cabivel", "Falta de documento do cliente."), "", false), "a missing document is not a reason")
	assert.NotEmpty(t, checkDelivery(decline("sem_medida_cabivel", "Não é possível redigir por ausência de procuração."), "", false))
	assert.Empty(t, checkDelivery(decline("dispensa_expressa", "só análise, não gere peça"), "Quero SÓ análise, não gere peça.", false))
	assert.NotEmpty(t, checkDelivery(decline("dispensa_expressa", "não gere peça"), "gere a peça", false), "the person never said that")
	assert.NotEmpty(t, checkDelivery(decline("mera_ciencia", "Ciência."), "", true), "a correction must deliver the petition")
}

func TestRouteDraft(t *testing.T) {
	pkg := func(doc string) string {
		return "## Intimações\nintimação\n## Capa e dados do processo\ncontestação antiga\n## Documentos coletados (íntegra)\n" + doc
	}
	for name, c := range map[string]struct {
		pkg, guidance, adjustment, template string
		correction                          bool
		level, effort                       string
	}{
		"old history is ignored":    {pkg: pkg("intime-se"), level: levelStandard, effort: "medium"},
		"simple act":                {pkg: pkg("Junte-se a procuração"), level: levelStandard, effort: "low"},
		"sentence":                  {pkg: pkg("Proferida SENTENÇA"), level: levelAdvanced, effort: "high"},
		"guidance wins":             {pkg: pkg("SENTENÇA"), guidance: "apenas juntar comprovante", level: levelStandard, effort: "low"},
		"template":                  {pkg: pkg("intime-se"), template: "peticao-busca-endereco.md", level: levelStandard, effort: "low"},
		"adjustment with new claim": {pkg: pkg("x"), adjustment: "acrescente jurisprudência", level: levelAdvanced, effort: "high"},
		"plain adjustment":          {pkg: pkg("SENTENÇA"), adjustment: "troque o nome", level: levelStandard, effort: "medium"},
		"correction":                {pkg: pkg("SENTENÇA"), correction: true, level: levelMax, effort: "high"},
	} {
		got := routeDraft(c.pkg, c.guidance, c.adjustment, c.template, c.correction)
		assert.Equal(t, c.level, got.level, name)
		assert.Equal(t, c.effort, got.effort, name)
	}
	_, ok := stronger(choice{level: levelMax}, "")
	assert.False(t, ok)
	_, ok = stronger(fixedChoice(taskDraft), "")
	assert.False(t, ok)
	assert.Equal(t, levelStandard, pick(taskRule, levelFast, "", "").level)
}

func TestRoutineTemplate(t *testing.T) {
	assert.Equal(t, "peticao-busca-endereco.md", routineTemplate("Gerar petição de busca de endereço"))
	assert.Equal(t, "peticao-busca-endereco.md", routineTemplate("peticao-busca-endereco"))
	assert.Empty(t, routineTemplate("pedir alvará"))
	assert.Empty(t, routineTemplate(""))
}

func TestReadingPlan(t *testing.T) {
	at := func(h, m int) time.Time { return time.Date(2026, 12, 22, h, m, 0, 0, officeZone) }
	ptr := func(t time.Time) *time.Time { return &t }
	p := plan{every: time.Hour, start: 7 * 60, end: 20 * 60}
	assert.True(t, p.open(at(7, 0)))
	assert.False(t, p.open(at(20, 0)))
	assert.Equal(t, at(7, 0).AddDate(0, 0, 1), p.adjust(at(21, 0)))
	assert.True(t, plan{start: 22 * 60, end: 6 * 60}.open(at(23, 0)))

	on := System{ID: "projudi", Configured: true}
	assert.Equal(t, at(10, 0), p.next(on, listRow{UpdatedAt: ptr(at(9, 0))}))
	assert.Equal(t, at(9, 7), p.next(on, listRow{UpdatedAt: ptr(at(8, 0)), TriedAt: ptr(at(9, 2)), Failures: 2}))
	assert.True(t, p.next(System{ID: "x"}, listRow{}).IsZero())
	assert.True(t, p.next(System{ID: "x", Configured: true, Suspension: []byte(`{"tipo":"credenciais"}`)}, listRow{}).IsZero(), "repeating a refused login locks the account")

	systems := []System{on, {ID: "eproc", Configured: true}}
	rows := map[string]listRow{"projudi": {UpdatedAt: ptr(at(9, 0))}, "eproc": {UpdatedAt: ptr(at(8, 0))}}
	assert.Equal(t, []string{"eproc", "projudi"}, wantedReadings(p, systems, rows, nil, at(12, 0)))
	assert.Equal(t, []string{"eproc"}, wantedReadings(p, systems, rows, nil, at(9, 30)))
	request := map[string]bool{"projudi": true}
	assert.Equal(t, []string{"projudi", "eproc"}, wantedReadings(p, systems, rows, request, at(12, 0)))
	assert.Equal(t, []string{"projudi"}, wantedReadings(p, systems, rows, request, at(23, 0)), "a request ignores the hours")
	assert.Empty(t, wantedReadings(p, systems, rows, nil, at(23, 0)))
	systems[0].Reading = true
	assert.Empty(t, wantedReadings(p, systems, rows, nil, at(12, 0)), "one court at a time")

	next := func(h int) time.Time { return at(h, 0).AddDate(0, 0, 1) }
	assert.Equal(t, 2*time.Hour, p.openFor(at(9, 0), at(11, 0)))
	assert.Equal(t, 3*time.Hour, p.openFor(at(18, 0), next(8)), "the night does not count")
	assert.Equal(t, 13*time.Hour, p.openFor(at(20, 0), next(23)))
	assert.Zero(t, p.openFor(at(12, 0), at(9, 0)))
	assert.Equal(t, 9*time.Hour, plan{start: 22 * 60, end: 6 * 60}.openFor(at(20, 0), next(23)))
	assert.Equal(t, 24*time.Hour, plan{}.openFor(at(9, 0), next(9)))
}

func TestDeadlinesText(t *testing.T) {
	assert.Equal(t, "1 prazo vence hoje", deadlinesText(1, 0, "amanhã"))
	assert.Equal(t, "2 prazos vencem amanhã", deadlinesText(0, 2, "amanhã"))
	assert.Equal(t, "2 prazos vencem hoje e 1 até segunda-feira", deadlinesText(2, 1, "até segunda-feira"))
}

// A list that must be read goes before the case files still in line.
func TestHeldCollections(t *testing.T) {
	q := newQueues()
	for i := range 2 {
		q.add(&job{caseID: int64(i + 1), system: "projudi", mode: modeDraft})
	}
	q.add(&job{caseID: 3, system: "eproc", mode: modeDraft})
	q.hold([]string{"projudi"})
	collect, _ := q.take(1)
	require.Len(t, collect, 1)
	assert.Equal(t, "eproc", collect[0].system)
	assert.True(t, q.collecting("eproc"))
	assert.False(t, q.collecting("projudi"))
	q.hold(nil)
	collect, _ = q.take(1)
	require.Len(t, collect, 1)
	assert.Equal(t, int64(1), collect[0].caseID)
	q.hold([]string{"projudi"})
	q.release("projudi")
	collect, _ = q.take(1)
	assert.Empty(t, collect)
	assert.Equal(t, 1, q.waiting("projudi"))
}

func TestPeriods(t *testing.T) {
	day := func(m time.Month, d int) time.Time { return time.Date(2026, m, d, 0, 0, 0, 0, officeZone) }
	cal := newCalendar(day(12, 22)) // Tuesday
	var p Periods
	for _, d := range []time.Time{day(12, 22), day(12, 21), day(12, 20), day(12, 14), day(12, 13), day(11, 30), day(11, 1), day(10, 31)} {
		p.add(cal, d)
	}
	assert.Equal(t, Periods{Today: 1, Yesterday: 1, Week: 2, LastWeek: 2, Month: 5, LastMonth: 2}, p)
	assert.Equal(t, day(2, 1).AddDate(0, 0, 0), newCalendar(day(3, 31)).lastMonth)
	assert.Equal(t, day(12, 21), dayOf(time.Date(2026, 12, 22, 2, 59, 0, 0, time.UTC)), "the office day, not UTC's")
}

func TestSituation(t *testing.T) {
	s := func(v string) *string { return &v }
	for want, c := range map[string]Case{
		"cumprido":         {System: "projudi", Status: "concluido", FilingState: s("cumprido"), FilingReceipt: s("1")},
		"protocolado":      {System: "eproc", Status: "concluido", FilingState: s("cumprido"), FilingReceipt: s("1")},
		"renunciado":       {System: "eproc", Status: "sem_peca", FilingState: s("cumprido"), FilingReceipt: s("1"), EprocWaived: true},
		"incerto":          {System: "projudi", Status: "concluido", FilingState: s("incerto")},
		"renuncia_incerta": {System: "projudi", Status: "sem_peca", WaiverState: s("incerto")},
		"renunciando":      {System: "projudi", Status: "protocolando", WaiverState: s("enviando")},
		"falhou":           {System: "projudi", Status: "concluido", FilingState: s("falhou")},
		"nova":             {System: "projudi", Status: "concluido", NewNotice: true},
		"analisando":       {System: "projudi", Status: "analisando", WaiverState: s("falhou")},
	} {
		assert.Equal(t, want, c.situation())
	}
}

func TestOfficialSites(t *testing.T) {
	for url, ok := range map[string]bool{"https://www.stj.jus.br/x": true, "https://planalto.gov.br/": true, "http://stj.jus.br": false,
		"https://stj.jus.br.evil.com": false, "https://evil.com/stj.jus.br": false, "https://user@stj.jus.br": false} {
		assert.Equal(t, ok, isOfficial(url), url)
	}
}

func TestInstructionsAreEmbedded(t *testing.T) {
	for _, n := range instructionOrder {
		require.NotEmpty(t, readMotor("instrucoes/"+n), n)
	}
	assert.Greater(t, len(listMotor("modelos")), 30)
	assert.Empty(t, listMotor("referencias"), "the folder's own LEIA-ME is not a reference")
}
