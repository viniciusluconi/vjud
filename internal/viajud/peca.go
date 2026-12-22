package viajud

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/abhinavxd/libredesk/internal/viajud/calculo"
)

var (
	markupHeadRe = regexp.MustCompile(`(?im)^(@(?:ENDERE[CÇ]AMENTO|AUTOS|PRE[AÂ]MBULO|T[IÍ]TULO|CENTRO)\s*:|#\s+)`)
	preambleRe   = regexp.MustCompile(`(?im)^@PRE[AÂ]MBULO:\s*\S`)
	dateLineRe   = regexp.MustCompile(`(?m)^@DATA\s*:`)
	fenceRe      = regexp.MustCompile("^```[a-z]*\\s*|\\s*```$")
	markerRe     = regexp.MustCompile(`\{\{\s*([A-Z_]+)\s*\}\}`)
	closingRe    = regexp.MustCompile(`(?i)^\s*(termos em que|nestes termos|pede deferimento|cascavel\s*[,/-]|\*{0,2}[ée]rico henrique|\*{0,2}vinicius luconi|` +
		`\*{0,2}oab/pr|\d{1,2} de [a-zç]+ de \d{4}\.?$)`)

	// These two run on text without accents (plain).
	dispenseRe = regexp.MustCompile(`\b(nao|dispens\w*|apenas|somente|so|exclusivamente|sem)\b`)
	missingRe  = regexp.MustCompile(`^(?:(?:nao (?:e possivel|ha como|foi possivel)|inviavel|sem peca)\b[^.]{0,160}?)?` +
		`(?:(?:por|pela|em razao da)\s+)?(?:faltam?|falta de|ausencia de|sem|aguardando|aguarda-se|aguardar)` +
		`\s+(?:a |o |os |uma |previa )?` +
		`(?:document(?:os?|acao)|comprovante|procuracao|autorizacao|anuencia|confirmacao do cliente|dados essenciais)\b`)
)

var noDraftReasons = []string{"mera_ciencia", "ato_atendido", "sem_medida_cabivel"}

// normalizeResult fixes fields the AI returned with the wrong type, so one bad answer cannot break the lists.
func normalizeResult(res object) object {
	for _, k := range []string{"providencia", "justificativa", "cliente", "polo_cliente", "parte_contraria", "fase", "ato_pendente",
		"modelo_utilizado", "mensagem_cliente", "regra_sugerida", "motivo_sem_peca", "nome_arquivo"} {
		if v, ok := res[k]; ok {
			if _, isText := v.(string); !isText {
				res[k] = strings.Join(textList(v), "; ")
			}
		}
	}
	for _, k := range []string{"documentos_anexar", "riscos", "observacoes"} {
		if v, ok := res[k]; ok {
			res[k] = anyList(textList(v))
		}
	}
	for _, k := range []string{"prazo", "calculo"} {
		if v, ok := res[k]; ok {
			if _, isObj := v.(map[string]any); !isObj {
				res[k] = map[string]any{}
			}
		}
	}
	return res
}

func textList(v any) []string {
	var in []any
	switch t := v.(type) {
	case string:
		in = []any{t}
	case []any:
		in = t
	}
	var out []string
	for _, x := range in {
		if s := fmt.Sprint(x); x != nil && strings.TrimSpace(s) != "" {
			out = append(out, s)
		}
	}
	return out
}

func anyList(in []string) []any {
	out := make([]any, len(in))
	for i, s := range in {
		out[i] = s
	}
	return out
}

func addNote(res object, note string) {
	notes := textList(res["observacoes"])
	if !slices.Contains(notes, note) {
		res["observacoes"] = anyList(append(notes, note))
	}
}

// checkDelivery returns what is wrong with the AI's answer, or "". A petition that was asked for must
// come complete; going without one is only accepted in triage, for a concrete reason.
func checkDelivery(res object, request string, fixing bool) string {
	text := strings.TrimSpace(res.str("peca"))
	if res.boolean("gerar_peca") {
		body := slices.ContainsFunc(strings.Split(text, "\n"), func(l string) bool {
			l = strings.TrimSpace(l)
			return l != "" && !strings.HasPrefix(l, "@") && !strings.HasPrefix(l, "#")
		})
		if markupHeadRe.MatchString(text) && (body || preambleRe.MatchString(text)) {
			return ""
		}
		return "Entregue o texto integral da peça no campo peca, com a marcação do escritório e os pedidos."
	}
	situation, reason := res.str("situacao_sem_peca"), strings.TrimSpace(res.str("motivo_sem_peca"))
	if declined, ok := res["gerar_peca"].(bool); ok && !declined && text == "" && reason != "" && !fixing {
		missing := missingRe.MatchString(plain(reason))
		if situation == "dispensa_expressa" && dispenseRe.MatchString(plain(reason)) && !missing && strings.Contains(foldCase.String(request), foldCase.String(reason)) {
			return ""
		}
		if request == "" && slices.Contains(noDraftReasons, situation) && !res.boolean("depende_do_cliente") && !missing {
			return ""
		}
	}
	msg := "Redija a peça com os elementos confirmados, mesmo se faltar documento, cálculo ou anuência. Entregue gerar_peca=true, a peça completa no campo peca e eventuais conferências no relatório."
	if request == "" && !fixing {
		msg += " Se realmente não houver providência, indique a situação de triagem prevista na tarefa e identifique o ato concreto em motivo_sem_peca."
	}
	return msg
}

// calculationSpec is the input of the calculation engine asked for by the analysis, or nil.
func (m *Manager) calculationSpec(res object, number string) map[string]any {
	c := res.obj("calculo")
	if !c.boolean("necessario") {
		return nil
	}
	spec := map[string]any{}
	for _, k := range []string{"criterio", "indice", "indice_anterior", "taxa_anterior", "taxa_posterior", "credor", "devedor"} {
		if v := c[k]; v != nil && v != "" {
			spec[k] = v
		}
	}
	setDefault := func(k, v string) {
		if _, ok := spec[k]; !ok {
			spec[k] = v
		}
	}
	setDefault("criterio", "legal")
	setDefault("indice", m.config("indice_padrao"))
	spec["metodo_correcao"] = m.config("metodo_correcao")
	spec["data_calculo"] = firstOf(c.str("data_calculo"), officeNow().Format("2006-01-02"))
	spec["autos"] = number
	parcels := []any{}
	for _, p := range c.objects("parcelas") {
		e := map[string]any{"descricao": p["descricao"], "valor": p["valor"], "data": p["data"]}
		if s := p.str("juros_desde"); s != "" {
			e["juros_desde"] = s
		}
		parcels = append(parcels, e)
	}
	spec["parcelas"] = parcels
	spec["abatimentos"] = c.list("abatimentos")
	spec["acrescimos"] = c.list("acrescimos")
	return spec
}

// petitionText prepares the petition for the generator: no closing written by hand, the date line, the
// calculated values in place of the markers and, when asked, the statement at the end.
func petitionText(draft string, calc *calculo.Resultado, statementAtEnd bool) string {
	draft = fenceRe.ReplaceAllString(strings.TrimSpace(draft), "")
	lines := strings.Split(strings.ReplaceAll(draft, "\r\n", "\n"), "\n")
	for len(lines) > 0 && (strings.TrimSpace(lines[len(lines)-1]) == "" || closingRe.MatchString(lines[len(lines)-1])) {
		lines = lines[:len(lines)-1]
	}
	text := strings.Join(lines, "\n")
	if !dateLineRe.MatchString(text) {
		text += "\n@DATA: " + longDate(officeNow())
	}
	text += "\n"
	if calc == nil {
		return text
	}
	values := calculo.Placeholders(calc)
	text = markerRe.ReplaceAllStringFunc(text, func(s string) string {
		if v, ok := values[markerRe.FindStringSubmatch(s)[1]]; ok {
			return v
		}
		return s
	})
	if statementAtEnd {
		text += calculo.Markup(calc, true)
	}
	return text
}

func leftMarkers(text string) []string {
	var out []string
	for _, f := range markerRe.FindAllStringSubmatch(text, -1) {
		out = append(out, "{{"+f[1]+"}}")
	}
	slices.Sort(out)
	return slices.Compact(out)
}

func hasDraft(files []File) bool {
	return slices.ContainsFunc(files, func(f File) bool { return strings.HasPrefix(f.Type, "peca_") })
}

// report is the internal report of a version, for the office and never for the court.
func report(number, system string, res object, files []File, calc *calculo.Resultado, version int, adjustment string) string {
	list := func(items []string) string {
		if len(items) == 0 {
			return "- (nenhum)"
		}
		return "- " + strings.Join(items, "\n- ")
	}
	state := "Sem peça"
	if hasDraft(files) {
		state = "Peça gerada"
	} else if res.boolean("depende_do_cliente") {
		state += " · **Depende do cliente**"
	}
	p := res.obj("prazo")
	b := []string{"# " + number + " · " + system, "", fmt.Sprintf("**Situação:** %s · versão %d", state, version), ""}
	if adjustment != "" {
		b = append(b, "**Ajuste pedido nesta versão:** "+adjustment, "")
	}
	b = append(b, "## Ficha do processo",
		fmt.Sprintf("- Cliente: %s (%s)", res.str("cliente"), res.str("polo_cliente")),
		"- Parte contrária: "+res.str("parte_contraria"), "- Fase: "+res.str("fase"), "",
		"## O que está pendente", res.str("ato_pendente"), "",
		"## Providência", fmt.Sprintf("**%s**. %s", res.str("providencia"), res.str("justificativa")))
	if s := res.str("modelo_utilizado"); s != "" {
		b = append(b, "Modelo utilizado: "+s)
	}
	if s := res.str("motivo_sem_peca"); s != "" {
		b = append(b, "**Por que não há peça:** "+s)
	}
	b = append(b, "", "## Prazo (confirme no sistema)", "- Base legal: "+p.str("base_legal"), "- Contagem: "+p.str("contagem"),
		"- Termo final estimado: "+p.str("termo_final_estimado"), "- Observação: "+p.str("observacao"), "")
	if calc != nil {
		b = append(b, "## Cálculo", fmt.Sprintf("- Total atualizado até %s: **%s**", calculo.FmtData(calc.Parametros.DataCalculo), calculo.FmtMoeda(calc.Total)))
		for _, s := range calculo.CriteriosTexto(calc) {
			b = append(b, "- "+s)
		}
		if sources := res.obj("calculo").strings("fontes"); len(sources) > 0 {
			b = append(b, "- Fontes dos dados:")
			for _, s := range sources {
				b = append(b, "  - "+s)
			}
		}
		if warnings := calc.Avisos; len(warnings) > 0 {
			b = append(b, "- Avisos do cálculo:")
			for _, s := range warnings {
				b = append(b, "  - "+s)
			}
		}
		b = append(b, "")
	}
	b = append(b, "## Documentos a anexar", list(textList(res["documentos_anexar"])), "", "## Riscos", list(textList(res["riscos"])), "",
		"## Observações", list(textList(res["observacoes"])), "")
	if s := strings.TrimSpace(res.str("mensagem_cliente")); s != "" {
		b = append(b, "## Mensagem para o cliente", s, "")
	}
	names := make([]string, len(files))
	for i, f := range files {
		names[i] = f.Name
	}
	b = append(b, "## Arquivos", list(names))
	return strings.Join(b, "\n") + "\n"
}
