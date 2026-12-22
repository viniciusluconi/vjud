package calculo

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Regra is a combination of correction, interest and fixed rate used in the calculation.
type Regra struct {
	Correcao *string
	Juros    string
	Taxa     *Num
}

func (k chaveRegra) regra() Regra {
	r := Regra{Juros: k.juros}
	if k.correcao != "" {
		r.Correcao = &k.correcao
	}
	if k.temTaxa {
		t := Num(k.taxa)
		r.Taxa = &t
	}
	return r
}

// MarshalJSON encodes the rule as [correcao, juros, taxa].
func (r Regra) MarshalJSON() ([]byte, error) { return json.Marshal([]any{r.Correcao, r.Juros, r.Taxa}) }

// repr is the rule as Python prints the list, which is what orders the rules.
func (r Regra) repr() string {
	correcao, taxa := "None", "None"
	if r.Correcao != nil {
		correcao = "'" + *r.Correcao + "'"
	}
	if r.Taxa != nil {
		taxa = pyFloat(float64(*r.Taxa))
	}
	return "[" + correcao + ", '" + r.Juros + "', " + taxa + "]"
}

// LinhaIndice is a competence and the value of each series applied in it, nil when not published.
type LinhaIndice struct {
	Competencia string
	Valores     map[string]*float64
}

// MarshalJSON encodes the row flat: {"competencia": "2024-08", "ipca15": 0.19}.
func (l LinhaIndice) MarshalJSON() ([]byte, error) {
	b := []byte(`{"competencia":` + strconv.Quote(l.Competencia))
	for _, s := range slices.Sorted(maps.Keys(l.Valores)) {
		b = append(b, `,`+strconv.Quote(s)+`:`...)
		v := []byte("null")
		if p := l.Valores[s]; p != nil {
			var err error
			if v, err = Num(*p).MarshalJSON(); err != nil {
				return nil, err
			}
		}
		b = append(b, v...)
	}
	return append(b, '}'), nil
}

// JSON returns the result for the API and for storage, with the texts the screens show.
func (r *Resultado) JSON() any {
	return struct {
		*Resultado
		Placeholders   map[string]string `json:"placeholders"`
		CriteriosTexto []string          `json:"criterios_texto"`
		RotuloJuros    string            `json:"rotulo_juros"`
		TotaisParcelas Totais            `json:"totais_parcelas"`
	}{r, Placeholders(r), CriteriosTexto(r), rotuloJuros(r), r.totais()}
}

func (r *Resultado) totais() Totais {
	var t Totais
	for _, p := range r.Parcelas {
		t.Valor += p.Valor
		t.ValorCorrigido += p.ValorCorrigido
		t.JurosValor += p.JurosValor
		t.Total += p.Total
	}
	return t
}

// decimalBR swaps the separators of a plain decimal and groups the thousands: 1234.5 is 1.234,5.
func decimalBR(s string) string {
	s, negativo := strings.CutPrefix(s, "-")
	inteiro, fracao, temFracao := strings.Cut(s, ".")
	var b strings.Builder
	if negativo {
		b.WriteByte('-')
	}
	for i, c := range []byte(inteiro) {
		if i > 0 && (len(inteiro)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteByte(c)
	}
	if temFracao {
		b.WriteString("," + fracao)
	}
	return b.String()
}

func fmtNum(v float64, casas int) string {
	return decimalBR(strconv.FormatFloat(v, 'f', casas, 64))
}

// valorBR is the amount without the currency sign, as in the statement's columns.
func valorBR(d Dinheiro) string { return fmtNum(d.Reais(), 2) }

// FmtMoeda formats an amount: R$ 1.234,56. It goes by the cents, exact even where a float no longer is.
func FmtMoeda(v Dinheiro) string {
	sinal := ""
	if v < 0 {
		sinal, v = "-", -v
	}
	return sinal + "R$ " + decimalBR(fmt.Sprintf("%d.%02d", v/100, v%100))
}

// FmtData formats an ISO date as dd/mm/yyyy. Anything else comes back as it is.
func FmtData(s string) string {
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		return s
	}
	return fmtDia(d)
}

func fmtDia(d time.Time) string { return d.Format("02/01/") + strconv.Itoa(d.Year()) }

func fmtCompetencia(c string) string { return c[5:] + "/" + c[:4] }

var (
	unidades = []string{"", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze",
		"treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"}
	dezenas  = []string{"", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"}
	centenas = []string{"", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos",
		"oitocentos", "novecentos"}
	escalas = [][2]string{{"", ""}, {"mil", "mil"}, {"milhão", "milhões"}, {"bilhão", "bilhões"}, {"trilhão", "trilhões"}}
)

func ateMil(n int64) string {
	if n == 100 {
		return "cem"
	}
	var partes []string
	if n >= 100 {
		partes = append(partes, centenas[n/100])
		n %= 100
	}
	if n >= 20 {
		partes = append(partes, dezenas[n/10])
		n %= 10
	}
	if n > 0 {
		partes = append(partes, unidades[n])
	}
	return strings.Join(partes, " e ")
}

// inteiroExtenso writes 0 < n < 10^15 in words.
func inteiroExtenso(n int64) string {
	type grupo struct {
		escala int
		valor  int64
	}
	var grupos []grupo
	for i := 0; n > 0; i++ {
		if g := n % 1000; g > 0 {
			grupos = append(grupos, grupo{i, g})
		}
		n /= 1000
	}
	slices.Reverse(grupos)
	saida := ""
	for k, g := range grupos {
		t := ateMil(g.valor)
		switch {
		case g.escala == 1 && g.valor == 1:
			t = "mil"
		case g.escala >= 1 && g.valor == 1:
			t += " " + escalas[g.escala][0]
		case g.escala >= 1:
			t += " " + escalas[g.escala][1]
		}
		if k > 0 {
			sep := " "
			if k == len(grupos)-1 && (g.valor < 100 || g.valor%100 == 0) {
				sep = " e "
			}
			t = sep + t
		}
		saida += t
	}
	return saida
}

// Extenso writes an amount in words: mil e cem reais. The amounts of a Resultado are always in its range, 0 to 10^15 reais.
func Extenso(v Dinheiro) string {
	if v < 0 {
		return "menos " + Extenso(-v)
	}
	if v >= limiteReais*100 {
		return valorBR(v) + " reais"
	}
	inteiro, centavos := int64(v)/100, int64(v)%100
	var partes []string
	if inteiro > 0 {
		t := inteiroExtenso(inteiro)
		if inteiro >= 1_000_000 && inteiro%1_000_000 == 0 {
			t += " de"
		}
		if inteiro == 1 {
			t += " real"
		} else {
			t += " reais"
		}
		partes = append(partes, t)
	}
	switch {
	case centavos == 1:
		partes = append(partes, "um centavo")
	case centavos > 1:
		partes = append(partes, inteiroExtenso(centavos)+" centavos")
	}
	if len(partes) == 0 {
		return "zero real"
	}
	return strings.Join(partes, " e ")
}

func moedaExtenso(v Dinheiro) string { return FmtMoeda(v) + " (" + Extenso(v) + ")" }

// periodosUsados is what the summary texts look at in the periods of all instalments.
type periodosUsados struct {
	juros    map[string]bool
	correcao map[string]bool
	// taxas are the fixed rates, and antes and depois whether there is a fixed one on each side of Lei 14.905/2024.
	taxas         map[Num]bool
	antes, depois bool
}

func (r *Resultado) usados() periodosUsados {
	u := periodosUsados{juros: map[string]bool{}, correcao: map[string]bool{}, taxas: map[Num]bool{}}
	for _, p := range r.Parcelas {
		for _, pp := range p.Periodos {
			u.juros[pp.Juros] = true
			if pp.Correcao != nil {
				u.correcao[*pp.Correcao] = true
			}
			if pp.Juros == "fixo" {
				u.taxas[*pp.Taxa] = true
				if pp.Inicio < iso(marco) {
					u.antes = true
				} else {
					u.depois = true
				}
			}
		}
	}
	return u
}

// taxaUnica returns the fixed rate when there is only one.
func (u periodosUsados) taxaUnica() (string, bool) {
	if len(u.taxas) != 1 {
		return "", false
	}
	for t := range u.taxas {
		return fmtNum(float64(t), 2), true
	}
	return "", false
}

// CriteriosTexto summarizes the calculation for the screen, the petition and the statement.
func CriteriosTexto(r *Resultado) []string {
	p := r.Parametros
	data := FmtData(p.DataCalculo)
	ultima := ""
	for _, l := range r.Indices {
		for _, i := range indicesCorrecao {
			if l.Valores[i.ID] != nil {
				ultima = max(ultima, l.Competencia)
			}
		}
	}
	if ultima != "" {
		data += " (correção monetária até " + fmtCompetencia(ultima) + ")"
	}

	u := r.usados()
	indice := "Sem correção em separado"
	if len(u.correcao) > 1 {
		indice = nomeOpcao(indicesCorrecao, p.IndiceAnterior) + " até 29/08/2024 e " + nomeOpcao(indicesCorrecao, p.Indice) + " desde 30/08/2024"
	} else {
		for i := range u.correcao {
			indice = nomeOpcao(indicesCorrecao, i)
		}
	}

	var partes []string
	if u.juros["cc1916"] {
		partes = append(partes, "0,5% ao mês até 10/01/2003 (art. 1.062 do CC/1916)")
	}
	if u.juros["selic"] && !u.juros["taxa_legal"] {
		partes = append(partes, "Selic até 29/08/2024 (Tema 1368/STJ)")
	}
	if u.juros["fixo"] {
		soFixo := !u.juros["cc1916"] && !u.juros["selic"] && !u.juros["taxa_legal"]
		if taxa, ok := u.taxaUnica(); ok && soFixo {
			partes = append(partes, taxa+"% ao mês")
		} else {
			if u.antes {
				partes = append(partes, fmtNum(float64(p.TaxaAnterior), 2)+"% ao mês até 29/08/2024")
			}
			if u.depois {
				partes = append(partes, fmtNum(float64(p.TaxaPosterior), 2)+"% ao mês desde 30/08/2024")
			}
		}
	}
	if u.juros["taxa_legal"] {
		t := "Taxa Legal (Lei 14.905/2024)"
		if p.JurosAnterior == "selic" {
			t += " com retroação do Tema 1368/STJ"
		} else if u.juros["fixo"] {
			t += " desde 30/08/2024"
		}
		partes = append(partes, t)
	}
	juros := strings.Join(partes, " e ")
	if juros == "" {
		juros = "Sem juros"
	}
	return []string{"Data de atualização: " + data, "Índice de correção: " + indice, "Juros de mora: " + juros}
}

// Placeholders returns the values the petition's text refers to by name.
func Placeholders(r *Resultado) map[string]string {
	return map[string]string{
		"TOTAL_CALCULO":        moedaExtenso(r.Total),
		"TOTAL_CALCULO_NUMERO": FmtMoeda(r.Total),
		"SUBTOTAL_CALCULO":     moedaExtenso(r.Subtotal),
		"DATA_CALCULO":         FmtData(r.Parametros.DataCalculo),
	}
}

// rotuloJuros is the interest column's header: "Juros (Taxa Legal)", "Juros (1,00% a.m.)".
func rotuloJuros(r *Resultado) string {
	u := r.usados()
	var nomes []string
	if u.juros["cc1916"] {
		nomes = append(nomes, "CC/1916")
	}
	// With both, the legal rate governs the calculation and reaches back (Tema 1368/STJ).
	if u.juros["selic"] && !u.juros["taxa_legal"] {
		nomes = append(nomes, "Selic")
	}
	if u.juros["fixo"] {
		if taxa, ok := u.taxaUnica(); ok {
			nomes = append(nomes, taxa+"% a.m.")
		} else {
			nomes = append(nomes, "taxa fixa")
		}
	}
	if u.juros["taxa_legal"] {
		nomes = append(nomes, "Taxa Legal")
	}
	if len(nomes) == 0 {
		return "Juros"
	}
	return "Juros (" + strings.Join(nomes, " e ") + ")"
}

func periodoJuros(p Parcela, dataCalculo string) string {
	if p.JurosDesde == nil {
		return "sem juros"
	}
	return FmtData(*p.JurosDesde) + " a " + FmtData(dataCalculo)
}

func linhaTabela(celulas ...string) string {
	for i, c := range celulas {
		celulas[i] = aparar(strings.ReplaceAll(c, "|", "/"))
	}
	return "| " + strings.Join(celulas, " | ") + " |"
}

const tituloPlanilha = "Planilha de débitos judiciais"

// Markup writes the statement in the document generator's markup: as the annex that closes a petition, or as a document
// of its own.
func Markup(r *Resultado, anexo bool) string {
	p := r.Parametros
	linhas := []string{"@FECHO: nenhum"}
	if anexo {
		linhas = []string{"@ANEXO", "@QUEBRA"}
	}
	titulo := p.Titulo
	if titulo == "" {
		titulo = tituloPlanilha
	}
	linhas = append(linhas, "@TITULO "+titulo)
	cabecalho := func(rotulo, valor string) {
		linhas = append(linhas, "@SEMRECUO **"+rotulo+":** "+valor)
	}
	for _, c := range [][2]string{{"Autos nº", p.Autos}, {"Credor", p.Credor}, {"Devedor", p.Devedor}} {
		if c[1] != "" {
			cabecalho(c[0], c[1])
		}
	}
	for _, c := range CriteriosTexto(r) {
		rotulo, valor, _ := strings.Cut(c, ": ")
		cabecalho(rotulo, valor)
	}

	linhas = append(linhas, linhaTabela("Nº", "Descrição", "Data", "Valor original", "Valor corrigido", rotuloJuros(r),
		"Período dos juros", "Total"))
	for i, l := range r.Parcelas {
		linhas = append(linhas, linhaTabela(strconv.Itoa(i+1), l.Descricao, FmtData(l.Data), valorBR(l.Valor),
			valorBR(l.ValorCorrigido), valorBR(l.JurosValor), periodoJuros(l, p.DataCalculo), valorBR(l.Total)))
	}
	t := r.totais()
	linhas = append(linhas, linhaTabela("", "**Totais**", "", "**"+valorBR(t.Valor)+"**", "**"+valorBR(t.ValorCorrigido)+"**",
		"**"+valorBR(t.JurosValor)+"**", "", "**"+valorBR(t.Total)+"**"))

	if len(r.Abatimentos) > 0 {
		linhas = append(linhas, "# Abatimentos", linhaTabela("Data", "Descrição", "Valor pago", "Imputado nos juros", "Imputado no capital"))
		for _, a := range r.Abatimentos {
			linhas = append(linhas, linhaTabela(FmtData(a.Data), a.Descricao, FmtMoeda(a.Valor), FmtMoeda(a.Juros), FmtMoeda(a.Capital)))
		}
	}

	// Consecutive "|" lines are one table: the space separates the two.
	linhas = append(linhas, "@ESPACO", linhaTabela("Resumo", "Valor"))
	if len(r.Abatimentos) > 0 {
		linhas = append(linhas, linhaTabela("Total das parcelas atualizadas", FmtMoeda(r.Bruto)),
			linhaTabela("(-) Abatimentos atualizados até "+FmtData(p.DataCalculo), FmtMoeda(-r.Abatido)))
	}
	linhas = append(linhas, linhaTabela("Subtotal", FmtMoeda(r.Subtotal)))
	for _, a := range r.Acrescimos {
		linhas = append(linhas, linhaTabela(a.Descricao+" ("+fmtNum(float64(a.Percentual), 2)+"%)", FmtMoeda(a.Valor)))
	}
	linhas = append(linhas, linhaTabela("**Total geral**", "**"+FmtMoeda(r.Total)+"**"))
	return strings.Join(linhas, "\n") + "\n"
}
