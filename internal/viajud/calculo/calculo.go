// Package calculo is the office's court calculation engine: monetary correction and default interest on the instalments
// of a debt, partial payments and percentages, plus the statement required by art. 524 of the CPC.
//
// Rules:
//   - Correction by the chosen index (IPCA-15 by default) from each instalment's base date, pro rata die or month by month.
//   - Simple interest, pro rata die, from each instalment's own start. Until 29/08/2024 it is the Selic, never together
//     with correction over the same period (art. 406 of the CC, Tema 1.368/STJ), or the fixed rate of the title. Before
//     11/01/2003 the Selic gives way to 0,5% a month (art. 1.062 of the CC/1916). From 30/08/2024 (Lei 14.905/2024) it is
//     the legal rate (art. 406, §§ 1 to 3, of the CC; Res. CMN 5.171/2024) or a fixed rate.
//   - Payments settle interest before principal (art. 354 of the CC), oldest debts first.
//   - Percentages (fine and fees of art. 523, § 1, of the CPC and the like) apply to the updated debt.
//
// The figures end up in petitions and were validated in the Python version, so the arithmetic reproduces it bit by bit:
// float64 throughout, money rounded half up from the shortest decimal of the float. testdata/gerar.py compares the two.
// Products that are then added are wrapped in float64(), or some architectures would fuse the two operations.
package calculo

import (
	"cmp"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

var (
	marco  = time.Date(2024, 8, 30, 0, 0, 0, 0, time.UTC) // Lei 14.905/2024 in force
	cc2002 = time.Date(2003, 1, 11, 0, 0, 0, 0, time.UTC) // Civil Code of 2002 in force
)

// Opcao is a choice of the calculation form.
type Opcao struct {
	ID   string `json:"id"`
	Nome string `json:"nome"`
}

// Criterio is a set of interest rules, the main choice of the form.
type Criterio struct {
	ID             string `json:"id"`
	Nome           string `json:"nome"`
	Descricao      string `json:"descricao"`
	JurosAnterior  string `json:"juros_anterior"`
	JurosPosterior string `json:"juros_posterior"`
}

var (
	criterios = []Criterio{
		{"legal", "Legal: Lei 14.905/2024 e Tema 1.368/STJ",
			"Até 29/08/2024, Selic (sem correção em separado); desde 30/08/2024, índice + taxa legal.", "selic", "taxa_legal"},
		{"titulo", "Título judicial: índice + juros fixos até 29/08/2024, depois taxa legal",
			"Quando a sentença fixou juros de 1% a.m.; a partir da Lei 14.905/2024, taxa legal.", "fixo", "taxa_legal"},
		{"contratual", "Contratual: índice + juros fixos em todo o período",
			"Juros convencionados no contrato, aplicados em todo o período.", "fixo", "fixo"},
		{"correcao", "Somente correção monetária", "Sem juros de mora.", "nenhum", "nenhum"},
	}
	indicesCorrecao = []Opcao{{"ipca15", "IPCA-15 (IBGE)"}, {"ipca", "IPCA (IBGE)"}, {"inpc", "INPC (IBGE)"}}
	metodos         = []Opcao{{"pro_rata", "pro rata die"}, {"mensal", "mês a mês"}}
	seriesTodas     = []Opcao{{"ipca15", "IPCA-15"}, {"ipca", "IPCA"}, {"inpc", "INPC"}, {"selic", "Selic"}, {"taxa_legal", "Taxa legal"}}
)

func criterio(id string) (Criterio, bool) {
	i := slices.IndexFunc(criterios, func(c Criterio) bool { return c.ID == id })
	if i < 0 {
		return Criterio{}, false
	}
	return criterios[i], true
}

func nomeOpcao(ops []Opcao, id string) string {
	for _, o := range ops {
		if o.ID == id {
			return o.Nome
		}
	}
	return ""
}

// Opcoes returns the choices of the calculation form. The caller may add to the map.
func Opcoes() map[string]any {
	return map[string]any{
		"criterios": criterios,
		"indices":   indicesCorrecao,
		"metodos":   metodos,
		"marco":     iso(marco),
	}
}

// Series gives the engine the values of an index, in percent by competence ("2024-08").
type Series interface {
	Serie(nome string) (map[string]float64, error)
}

// SeriesFixas is a Series held in memory.
type SeriesFixas map[string]map[string]float64

// Serie implements Series.
func (s SeriesFixas) Serie(nome string) (map[string]float64, error) { return s[nome], nil }

// Motor calculates with the values of its series.
type Motor struct {
	Series Series
	// Agora sets the calculation date when the input has none. Nil is the clock.
	Agora func() time.Time
}

// NovoMotor returns an engine over the given series.
func NovoMotor(s Series) *Motor {
	return &Motor{Series: s}
}

// Dinheiro is an amount in cents.
type Dinheiro int64

// MarshalJSON encodes the amount in reais, as the float the screens expect.
func (d Dinheiro) MarshalJSON() ([]byte, error) { return Num(d.Reais()).MarshalJSON() }

// Reais returns the amount as a float.
func (d Dinheiro) Reais() float64 {
	f, _ := strconv.ParseFloat(strconv.FormatInt(int64(d), 10)+"e-2", 64)
	return f
}

// limiteReais is the first amount that has no name in words here. A calculation that reaches it is refused.
const limiteReais = 1e15

var errIntervalo = recusa("Valor fora do intervalo do cálculo.")

// ParaDinheiro rounds half up to the cent, from the shortest decimal that identifies the float: 1.005 is 1,01.
func ParaDinheiro(x float64) (Dinheiro, error) {
	if math.IsNaN(x) || math.Abs(x) >= limiteReais {
		return 0, errIntervalo
	}
	inteiro, fracao, _ := strings.Cut(strconv.FormatFloat(math.Abs(x), 'f', -1, 64), ".")
	fracao += "000"
	c, err := strconv.ParseInt(inteiro+fracao[:2], 10, 64)
	if err != nil {
		return 0, fmt.Errorf("rounding %v: %w", x, err)
	}
	if fracao[2] >= '5' {
		c++
	}
	if x < 0 {
		c = -c
	}
	return Dinheiro(c), nil
}

// Resultado is a finished calculation. The JSON names are the ones the screens and stored analyses use.
type Resultado struct {
	Parametros   Parametros    `json:"parametros"`
	Parcelas     []Parcela     `json:"parcelas"`
	Abatimentos  []Abatimento  `json:"abatimentos"`
	Bruto        Dinheiro      `json:"bruto"`
	Abatido      Dinheiro      `json:"abatido"`
	Subtotal     Dinheiro      `json:"subtotal"`
	Acrescimos   []Acrescimo   `json:"acrescimos"`
	Total        Dinheiro      `json:"total"`
	Avisos       []string      `json:"avisos"`
	Regras       []Regra       `json:"regras"`
	SeriesUsadas []string      `json:"series_usadas"`
	Indices      []LinhaIndice `json:"indices"`
}

// Parametros is the input after validation. Dates are ISO.
type Parametros struct {
	Criterio       string `json:"criterio"`
	TaxaAnterior   Num    `json:"taxa_anterior"`
	TaxaPosterior  Num    `json:"taxa_posterior"`
	JurosAnterior  string `json:"juros_anterior"`
	JurosPosterior string `json:"juros_posterior"`
	Indice         string `json:"indice"`
	IndiceAnterior string `json:"indice_anterior"`
	MetodoCorrecao string `json:"metodo_correcao"`
	DataCalculo    string `json:"data_calculo"`
	Autos          string `json:"autos"`
	Credor         string `json:"credor"`
	Devedor        string `json:"devedor"`
	Titulo         string `json:"titulo"`
}

// Parcela is an instalment brought to the calculation date, before any payment.
type Parcela struct {
	Descricao      string    `json:"descricao"`
	Data           string    `json:"data"`
	JurosDesde     *string   `json:"juros_desde"`
	Valor          Dinheiro  `json:"valor"`
	Fator          Num       `json:"fator"`
	ValorCorrigido Dinheiro  `json:"valor_corrigido"`
	JurosPct       Num       `json:"juros_pct"`
	JurosValor     Dinheiro  `json:"juros_valor"`
	Total          Dinheiro  `json:"total"`
	Periodos       []Periodo `json:"periodos"`
}

// Periodo is a stretch of an instalment under one rule, [Inicio, Fim).
type Periodo struct {
	Inicio   string  `json:"inicio"`
	Fim      string  `json:"fim"`
	Correcao *string `json:"correcao"`
	Juros    string  `json:"juros"`
	Taxa     *Num    `json:"taxa"`
	Fator    Num     `json:"fator"`
	JurosPct Num     `json:"juros_pct"`
}

// Abatimento is a payment and how it was imputed.
type Abatimento struct {
	Descricao   string   `json:"descricao"`
	Data        string   `json:"data"`
	Valor       Dinheiro `json:"valor"`
	SaldoAntes  Dinheiro `json:"saldo_antes"`
	Juros       Dinheiro `json:"juros"`
	Capital     Dinheiro `json:"capital"`
	SaldoDepois Dinheiro `json:"saldo_depois"`
}

// Acrescimo is a percentage over the updated debt.
type Acrescimo struct {
	Descricao  string   `json:"descricao"`
	Percentual Num      `json:"percentual"`
	Valor      Dinheiro `json:"valor"`
}

// Totais are the column totals of the instalments.
type Totais struct {
	Valor          Dinheiro `json:"valor"`
	ValorCorrigido Dinheiro `json:"valor_corrigido"`
	JurosValor     Dinheiro `json:"juros_valor"`
	Total          Dinheiro `json:"total"`
}

type execucao struct {
	p      *parametros
	series map[string]map[string]float64
	// usados holds each value looked up, by competence and series. Nil is a missing one.
	usados map[string]map[string]*float64
	faltas map[string]map[string]bool
	regras map[chaveRegra]bool
	// err is the first amount out of range.
	err error
}

type chaveRegra struct {
	correcao, juros string
	taxa            float64
	temTaxa         bool
}

func (x *execucao) valor(serie, c string) float64 {
	v, ok := x.series[serie][c]
	if x.usados[c] == nil {
		x.usados[c] = map[string]*float64{}
	}
	if !ok {
		x.usados[c][serie] = nil
		if x.faltas[serie] == nil {
			x.faltas[serie] = map[string]bool{}
		}
		x.faltas[serie][c] = true
		return 0
	}
	x.usados[c][serie] = &v
	return v
}

func (x *execucao) dinheiro(v float64) Dinheiro {
	d, err := ParaDinheiro(v)
	if err != nil && x.err == nil {
		x.err = err
	}
	return d
}

func (x *execucao) somar(a, b Dinheiro) Dinheiro {
	if a+b >= limiteReais*100 && x.err == nil {
		x.err = errIntervalo
	}
	return min(a+b, limiteReais*100)
}

// regra returns the correction index ("" for none), the kind of interest and the fixed rate in force on d.
func (x *execucao) regra(d time.Time, comCorrecao, comJuros bool) (string, string, float64) {
	idx, juros, taxa := x.p.indice, x.p.jurosPosterior, x.p.taxaPosterior
	if d.Before(marco) {
		idx, juros, taxa = x.p.indiceAnterior, x.p.jurosAnterior, x.p.taxaAnterior
		if juros == "selic" && d.Before(cc2002) {
			juros, taxa = "cc1916", 0.5
		}
	}
	if !comJuros {
		juros = "nenhum"
	}
	// The Selic already includes the correction (Tema 1.368/STJ).
	if !comCorrecao || juros == "selic" {
		idx = ""
	}
	return idx, juros, taxa
}

func iso(d time.Time) string         { return d.Format("2006-01-02") }
func competencia(d time.Time) string { return d.Format("2006-01") }

func mesSeguinte(d time.Time) time.Time {
	return time.Date(d.Year(), d.Month()+1, 1, 0, 0, 0, 0, time.UTC)
}

// fracoes calls f with the competence and the share of the month of each civil month in [a, b).
func fracoes(a, b time.Time, f func(c string, fracao float64)) {
	for d := a; d.Before(b); {
		seg := mesSeguinte(d)
		diasMes := seg.AddDate(0, 0, -1).Day()
		if b.Before(seg) {
			seg = b
		}
		f(competencia(d), float64(int(seg.Sub(d)/(24*time.Hour)))/float64(diasMes))
		d = seg
	}
}

// fatores returns the correction factor and the accumulated simple interest (a fraction) in [a, b), and the periods.
func (x *execucao) fatores(a, b time.Time, correcaoDesde time.Time, jurosDesde *time.Time) (float64, float64, []Periodo) {
	fator, juros := 1.0, 0.0
	periodos := []Periodo{}
	if !a.Before(b) {
		return fator, juros, periodos
	}
	pontos := []time.Time{a, b}
	quebras := []time.Time{correcaoDesde, marco, cc2002}
	if jurosDesde != nil {
		quebras = append(quebras, *jurosDesde)
	}
	for _, q := range quebras {
		if a.Before(q) && q.Before(b) {
			pontos = append(pontos, q)
		}
	}
	slices.SortFunc(pontos, time.Time.Compare)
	pontos = slices.CompactFunc(pontos, time.Time.Equal)

	for i, s := range pontos[:len(pontos)-1] {
		e := pontos[i+1]
		idx, tipo, taxa := x.regra(s, !s.Before(correcaoDesde), jurosDesde != nil && !s.Before(*jurosDesde))
		fs, js := 1.0, 0.0
		if idx != "" {
			if x.p.metodo == "mensal" {
				// The month of the start counts whole, the month of the end does not count.
				fim := competencia(e)
				for c := time.Date(s.Year(), s.Month(), 1, 0, 0, 0, 0, time.UTC); competencia(c) < fim; c = mesSeguinte(c) {
					fs *= 1 + x.valor(idx, competencia(c))/100
				}
			} else {
				fracoes(s, e, func(c string, fr float64) {
					fs *= pow(1+x.valor(idx, c)/100, fr)
				})
			}
		}
		if tipo != "nenhum" {
			fracoes(s, e, func(c string, fr float64) {
				r := taxa
				if tipo == "selic" || tipo == "taxa_legal" {
					r = x.valor(tipo, c)
				}
				js += float64(r / 100 * fr)
			})
		}
		fator *= fs
		juros += js

		k := chaveRegra{correcao: idx, juros: tipo}
		if tipo == "fixo" || tipo == "cc1916" {
			k.taxa, k.temTaxa = taxa, true
		}
		x.regras[k] = true
		if idx != "" || tipo != "nenhum" {
			r := k.regra()
			periodos = append(periodos, Periodo{
				Inicio: iso(s), Fim: iso(e), Correcao: r.Correcao, Juros: tipo, Taxa: r.Taxa,
				Fator: Num(fs), JurosPct: Num(js * 100),
			})
		}
	}
	return fator, juros, periodos
}

// componente is the open balance of an instalment while the payments are imputed.
type componente struct {
	ordem            int
	data             time.Time
	principal, juros float64
	ref              time.Time
	jurosDesde       *time.Time
}

func (x *execucao) avancar(c *componente, ate time.Time) {
	if !c.ref.Before(ate) {
		return
	}
	f, j, _ := x.fatores(c.ref, ate, c.data, c.jurosDesde)
	c.juros = f * (c.juros + float64(c.principal*j))
	c.principal *= f
	c.ref = ate
}

// Calcular runs the calculation described by spec, the JSON object the form and the AI send. What the person has to fix
// comes back as *ErroCalculo.
func (m *Motor) Calcular(spec map[string]any) (*Resultado, error) {
	agora := m.Agora
	if agora == nil {
		agora = time.Now
	}
	p, err := normalizar(spec, agora)
	if err != nil {
		return nil, err
	}
	x := &execucao{
		p:      p,
		series: map[string]map[string]float64{},
		usados: map[string]map[string]*float64{},
		faltas: map[string]map[string]bool{},
		regras: map[chaveRegra]bool{},
	}
	for _, s := range seriesTodas {
		if x.series[s.ID], err = m.Series.Serie(s.ID); err != nil {
			return nil, fmt.Errorf("loading series %s: %w", s.ID, err)
		}
	}

	r := &Resultado{
		Parametros: Parametros{
			Criterio: p.criterio, TaxaAnterior: Num(p.taxaAnterior), TaxaPosterior: Num(p.taxaPosterior),
			JurosAnterior: p.jurosAnterior, JurosPosterior: p.jurosPosterior, Indice: p.indice, IndiceAnterior: p.indiceAnterior,
			MetodoCorrecao: p.metodo, DataCalculo: iso(p.dataCalculo), Autos: p.autos, Credor: p.credor, Devedor: p.devedor,
			Titulo: p.titulo,
		},
		Parcelas:    []Parcela{},
		Abatimentos: []Abatimento{},
		Acrescimos:  []Acrescimo{},
		Avisos:      []string{},
	}
	comps := x.parcelas(r)
	if len(p.abatimentos) > 0 {
		x.imputar(r, comps)
	} else {
		r.Subtotal = r.Bruto
	}
	r.Total = r.Subtotal
	for _, a := range p.acrescimos {
		v := x.dinheiro(r.Subtotal.Reais() * a.percentual / 100)
		r.Acrescimos = append(r.Acrescimos, Acrescimo{a.descricao, Num(a.percentual), v})
		r.Total = x.somar(r.Total, v)
	}
	if x.err != nil {
		return nil, x.err
	}

	x.avisarFaltas(r)
	x.indices(r)
	return r, nil
}

// parcelas fills in the instalments and the gross total, and returns their opening balances.
func (x *execucao) parcelas(r *Resultado) []*componente {
	t := x.p.dataCalculo
	comps := make([]*componente, 0, len(x.p.parcelas))
	for i, pc := range x.p.parcelas {
		if pc.data.After(t) {
			r.Avisos = append(r.Avisos, fmt.Sprintf("«%s» tem data-base posterior à data do cálculo: entra pelo valor nominal.", pc.descricao))
		}
		ref := pc.data
		var desde *string
		if pc.jurosDesde != nil {
			s := iso(*pc.jurosDesde)
			desde = &s
			if pc.jurosDesde.Before(ref) {
				ref = *pc.jurosDesde
			}
		}
		f, j, periodos := x.fatores(ref, t, pc.data, pc.jurosDesde)
		corrigido := x.dinheiro(pc.valor * f)
		juros := x.dinheiro(pc.valor * f * j)
		r.Parcelas = append(r.Parcelas, Parcela{
			Descricao: pc.descricao, Data: iso(pc.data), JurosDesde: desde, Valor: x.dinheiro(pc.valor), Fator: Num(f),
			ValorCorrigido: corrigido, JurosPct: Num(j * 100), JurosValor: juros, Total: corrigido + juros, Periodos: periodos,
		})
		r.Bruto = x.somar(r.Bruto, corrigido+juros)
		comps = append(comps, &componente{ordem: i, data: pc.data, principal: pc.valor, ref: ref, jurosDesde: pc.jurosDesde})
	}
	return comps
}

// imputar applies the payments in date order and sets the net debt.
func (x *execucao) imputar(r *Resultado, comps []*componente) {
	t := x.p.dataCalculo
	abatimentos := slices.Clone(x.p.abatimentos)
	slices.SortStableFunc(abatimentos, func(a, b abatimento) int { return a.data.Compare(b.data) })
	for _, ab := range abatimentos {
		if ab.data.After(t) {
			r.Avisos = append(r.Avisos, fmt.Sprintf("Abatimento de %s é posterior à data do cálculo e não foi considerado.", fmtDia(ab.data)))
			continue
		}
		var saldos []float64
		for _, c := range comps {
			x.avancar(c, ab.data)
			if !c.data.After(ab.data) {
				saldos = append(saldos, c.principal+c.juros)
			}
		}
		saldo := pySoma(saldos)

		// Debts already due come first, then the oldest.
		ordem := slices.Clone(comps)
		slices.SortFunc(ordem, func(a, b *componente) int {
			af, bf := a.data.After(ab.data), b.data.After(ab.data)
			if af != bf {
				if af {
					return 1
				}
				return -1
			}
			return cmp.Or(a.data.Compare(b.data), a.ordem-b.ordem)
		})
		resto, juros, capital := ab.valor, 0.0, 0.0
		for _, c := range ordem {
			v := min(resto, c.juros)
			c.juros -= v
			resto -= v
			juros += v
		}
		for _, c := range ordem {
			v := min(resto, c.principal)
			c.principal -= v
			resto -= v
			capital += v
		}
		if resto > 0.005 {
			r.Avisos = append(r.Avisos, fmt.Sprintf("O pagamento de %s supera o débito em %s.", fmtDia(ab.data), FmtMoeda(x.dinheiro(resto))))
		}
		r.Abatimentos = append(r.Abatimentos, Abatimento{
			Descricao: ab.descricao, Data: iso(ab.data), Valor: x.dinheiro(ab.valor), SaldoAntes: x.dinheiro(saldo),
			Juros: x.dinheiro(juros), Capital: x.dinheiro(capital), SaldoDepois: x.dinheiro(max(saldo-juros-capital, 0)),
		})
	}
	saldos := make([]float64, 0, len(comps))
	for _, c := range comps {
		x.avancar(c, t)
		saldos = append(saldos, c.principal+c.juros)
	}
	r.Subtotal = x.dinheiro(max(pySoma(saldos), 0))
	r.Abatido = r.Bruto - r.Subtotal
}

// avisarFaltas explains the competences calculated as 0% for lack of a published value.
func (x *execucao) avisarFaltas(r *Resultado) {
	for _, serie := range slices.Sorted(maps.Keys(x.faltas)) {
		ultimo := "0000-00"
		for c := range x.series[serie] {
			ultimo = max(ultimo, c)
		}
		var recentes, antigos []string
		for _, c := range slices.Sorted(maps.Keys(x.faltas[serie])) {
			if c > ultimo {
				recentes = append(recentes, fmtCompetencia(c))
			} else {
				antigos = append(antigos, fmtCompetencia(c))
			}
		}
		nome := nomeOpcao(seriesTodas, serie)
		if len(recentes) > 0 {
			ate := "nenhum"
			if ultimo != "0000-00" {
				ate = fmtCompetencia(ultimo)
			}
			r.Avisos = append(r.Avisos, fmt.Sprintf("%s de %s ainda não divulgado: o cálculo vai até o último índice publicado (%s), com "+
				"variação nula no período seguinte.", nome, strings.Join(recentes, ", "), ate))
		}
		if len(antigos) > 0 {
			r.Avisos = append(r.Avisos, fmt.Sprintf("%s sem valor para %s: considerado 0%%. Atualize os índices ou confira as datas.",
				nome, strings.Join(antigos, ", ")))
		}
	}
}

// indices lists the rules applied and the values used in each competence.
func (x *execucao) indices(r *Resultado) {
	usadas := map[string]bool{}
	r.Indices = []LinhaIndice{}
	for _, c := range slices.Sorted(maps.Keys(x.usados)) {
		for s := range x.usados[c] {
			usadas[s] = true
		}
		r.Indices = append(r.Indices, LinhaIndice{Competencia: c, Valores: x.usados[c]})
	}
	r.SeriesUsadas = append([]string{}, slices.Sorted(maps.Keys(usadas))...)
	r.Regras = []Regra{}
	for k := range x.regras {
		r.Regras = append(r.Regras, k.regra())
	}
	slices.SortFunc(r.Regras, func(a, b Regra) int { return cmp.Compare(a.repr(), b.repr()) })
}
