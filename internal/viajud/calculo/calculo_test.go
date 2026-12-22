package calculo

import (
	"bytes"
	"encoding/json"
	"errors"
	"math"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"
)

// constante returns a series with the same value from 1995 to 2027.
func constante(v float64) map[string]float64 {
	s := map[string]float64{}
	for d := time.Date(1995, 1, 1, 0, 0, 0, 0, time.UTC); d.Year() <= 2027; d = mesSeguinte(d) {
		s[competencia(d)] = v
	}
	return s
}

// seriesTeste returns constant series, with the given ones changed.
func seriesTeste(mudar map[string]float64) SeriesFixas {
	s := SeriesFixas{}
	for nome, v := range map[string]float64{"ipca15": 0.5, "selic": 1, "taxa_legal": 0.4, "ipca": 0.45, "inpc": 0.42} {
		if m, ok := mudar[nome]; ok {
			v = m
		}
		s[nome] = constante(v)
	}
	return s
}

func objeto(t *testing.T, s string) map[string]any {
	t.Helper()
	d := json.NewDecoder(strings.NewReader(s))
	d.UseNumber()
	var v map[string]any
	if err := d.Decode(&v); err != nil {
		t.Fatalf("decoding %s: %v", s, err)
	}
	return v
}

func calcular(t *testing.T, spec string, s Series) *Resultado {
	t.Helper()
	r, err := NovoMotor(s).Calcular(objeto(t, spec))
	if err != nil {
		t.Fatalf("Calcular(%s): %v", spec, err)
	}
	return r
}

func perto(t *testing.T, nome string, got Num, want float64) {
	t.Helper()
	if math.Abs(float64(got)-want) > 1e-9 {
		t.Errorf("%s = %v, want %v", nome, got, want)
	}
}

func igual(t *testing.T, nome string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s = %#v, want %#v", nome, got, want)
	}
}

func TestCorrecao(t *testing.T) {
	s := seriesTeste(map[string]float64{"ipca15": 1})
	r := calcular(t, `{"criterio":"correcao","data_calculo":"2023-03-01","parcelas":[{"valor":1000,"data":"2023-01-01"}]}`, s)
	perto(t, "whole months", r.Parcelas[0].Fator, 1.01*1.01)
	igual(t, "total", r.Total, Dinheiro(102010))

	r = calcular(t, `{"criterio":"correcao","data_calculo":"2023-03-15","parcelas":[{"valor":1000,"data":"2023-01-01"}]}`, s)
	perto(t, "partial month", r.Parcelas[0].Fator, 1.01*1.01*math.Pow(1.01, 14.0/31))

	// January and February count whole and March stays out.
	r = calcular(t, `{"criterio":"correcao","metodo_correcao":"mensal","data_calculo":"2023-03-15","parcelas":[{"valor":1000,"data":"2023-01-20"}]}`, s)
	perto(t, "monthly", r.Parcelas[0].Fator, 1.01*1.01)
}

func TestLegalSelicAteOMarcoETaxaLegalDepois(t *testing.T) {
	r := calcular(t, `{"criterio":"legal","data_calculo":"2024-10-01","parcelas":[{"valor":1000,"data":"2024-01-01","juros_desde":"2024-01-01"}]}`, seriesTeste(nil))
	selic := 7*0.01 + 0.01*29/31
	legal := 0.004*2/31 + 0.004
	f := math.Pow(1.005, 2.0/31) * 1.005
	perto(t, "factor", r.Parcelas[0].Fator, f)
	perto(t, "interest", r.Parcelas[0].JurosPct, (selic+legal)*100)
	igual(t, "criteria", CriteriosTexto(r), []string{
		"Data de atualização: 01/10/2024 (correção monetária até 09/2024)",
		"Índice de correção: IPCA-15 (IBGE)",
		"Juros de mora: Taxa Legal (Lei 14.905/2024) com retroação do Tema 1368/STJ",
	})
}

func TestResumoUsaUltimaCompetenciaComIndice(t *testing.T) {
	s := seriesTeste(map[string]float64{"ipca15": 0})
	delete(s["ipca15"], "2026-11")
	r := calcular(t, `{"data_calculo":"2026-11-19","parcelas":[{"valor":100,"data":"2026-10-01","juros_desde":"2026-10-01"}]}`, s)
	igual(t, "criteria", CriteriosTexto(r)[0], "Data de atualização: 19/11/2026 (correção monetária até 10/2026)")
}

func TestCorrecaoAntesDosJurosESelicSemCorrecao(t *testing.T) {
	r := calcular(t, `{"criterio":"legal","data_calculo":"2024-06-01","parcelas":[{"valor":1000,"data":"2024-01-01","juros_desde":"2024-03-01"}]}`, seriesTeste(nil))
	perto(t, "factor", r.Parcelas[0].Fator, 1.005*1.005)
	perto(t, "interest", r.Parcelas[0].JurosPct, 3)
}

func TestCC1916AntesDe2003(t *testing.T) {
	r := calcular(t, `{"criterio":"legal","data_calculo":"2003-02-01","parcelas":[{"valor":1000,"data":"2002-11-01","juros_desde":"2002-11-01"}]}`, seriesTeste(nil))
	perto(t, "interest", r.Parcelas[0].JurosPct, (0.005*2+0.005*10/31+0.01*21/31)*100)
	perto(t, "factor", r.Parcelas[0].Fator, 1.005*1.005*math.Pow(1.005, 10.0/31))
	if !strings.Contains(CriteriosTexto(r)[2], "1.062") {
		t.Errorf("criteria without art. 1.062: %q", CriteriosTexto(r)[2])
	}
}

func TestTituloJurosFixosAteOMarco(t *testing.T) {
	r := calcular(t, `{"criterio":"titulo","taxa_anterior":1,"data_calculo":"2024-10-01","parcelas":[{"valor":1000,"data":"2024-08-01","juros_desde":"2024-08-01"}]}`,
		seriesTeste(map[string]float64{"ipca15": 0, "taxa_legal": 0.5}))
	perto(t, "interest", r.Parcelas[0].JurosPct, (0.01*29/31+0.005*2/31+0.005)*100)
}

func TestImputacaoJurosPrimeiro(t *testing.T) {
	s := seriesTeste(map[string]float64{"ipca15": 0})
	base := `{"criterio":"contratual","taxa_anterior":1,"taxa_posterior":1,"data_calculo":"2024-12-01",
		"parcelas":[{"valor":1000,"data":"2024-09-01","juros_desde":"2024-09-01"}]`
	igual(t, "no payment", calcular(t, base+`}`, s).Total, Dinheiro(103000))

	r := calcular(t, base+`,"abatimentos":[{"valor":20,"data":"2024-11-01"}]}`, s)
	igual(t, "interest paid", r.Abatimentos[0].Juros, Dinheiro(2000))
	igual(t, "principal paid", r.Abatimentos[0].Capital, Dinheiro(0))
	igual(t, "subtotal", r.Subtotal, Dinheiro(101000))
	igual(t, "deducted", r.Abatido, Dinheiro(2000))

	r = calcular(t, base+`,"abatimentos":[{"valor":520,"data":"2024-11-01"}]}`, s)
	igual(t, "principal paid", r.Abatimentos[0].Capital, Dinheiro(50000))
	igual(t, "subtotal", r.Subtotal, Dinheiro(50500))
}

func TestPagamentoExcedente(t *testing.T) {
	r := calcular(t, `{"criterio":"correcao","data_calculo":"2024-12-01","parcelas":[{"valor":100,"data":"2024-09-01"}],
		"abatimentos":[{"valor":500,"data":"2024-10-01"}]}`, seriesTeste(map[string]float64{"ipca15": 0}))
	igual(t, "subtotal", r.Subtotal, Dinheiro(0))
	igual(t, "warnings", r.Avisos, []string{"O pagamento de 01/10/2024 supera o débito em R$ 400,00."})
}

func TestAcrescimos(t *testing.T) {
	r := calcular(t, `{"criterio":"correcao","data_calculo":"2024-12-01","parcelas":[{"valor":1000,"data":"2024-12-01"}],
		"acrescimos":[{"descricao":"Multa","percentual":10},{"descricao":"Honorários","percentual":10}]}`, seriesTeste(nil))
	igual(t, "subtotal", r.Subtotal, Dinheiro(100000))
	igual(t, "fine", r.Acrescimos[0].Valor, Dinheiro(10000))
	igual(t, "total", r.Total, Dinheiro(120000))
}

func TestIndiceFaltanteAvisa(t *testing.T) {
	s := seriesTeste(nil)
	delete(s["ipca15"], "2025-03")
	r := calcular(t, `{"criterio":"correcao","data_calculo":"2025-05-01","parcelas":[{"valor":1000,"data":"2025-01-01"}]}`, s)
	igual(t, "warnings", r.Avisos, []string{"IPCA-15 sem valor para 03/2025: considerado 0%. Atualize os índices ou confira as datas."})
	perto(t, "factor", r.Parcelas[0].Fator, 1.005*1.005*1.005)
}

func TestExtenso(t *testing.T) {
	for v, want := range map[Dinheiro]string{
		1234567:   "doze mil trezentos e quarenta e cinco reais e sessenta e sete centavos",
		100000000: "um milhão de reais",
		120000000: "um milhão e duzentos mil reais",
		200050000: "dois milhões e quinhentos reais",
		101:       "um real e um centavo",
		10000:     "cem reais",
		50:        "cinquenta centavos",
		200100:    "dois mil e um reais",
		110000:    "mil e cem reais",
		115000:    "mil cento e cinquenta reais",
		2100:      "vinte e um reais",
		11500:     "cento e quinze reais",
	} {
		igual(t, FmtMoeda(v), Extenso(v), want)
	}
}

func TestPlanilhaDeDebitos(t *testing.T) {
	s := seriesTeste(nil)
	r := calcular(t, `{"criterio":"legal","data_calculo":"2026-11-21","parcelas":[{"valor":500,"data":"2024-05-10","juros_desde":"2024-05-10"}]}`, s)
	linhas := strings.Split(Markup(r, false), "\n")
	igual(t, "first lines", linhas[:2], []string{"@FECHO: nenhum", "@TITULO Planilha de débitos judiciais"})
	igual(t, "header", linhas[5], "| Nº | Descrição | Data | Valor original | Valor corrigido | Juros (Taxa Legal) | Período dos juros | Total |")
	if !strings.Contains(linhas[6], "| 10/05/2024 a 21/11/2026 |") {
		t.Errorf("instalment without its interest period: %s", linhas[6])
	}
	if m := Markup(r, true); !strings.HasPrefix(m, "@ANEXO\n@QUEBRA\n") {
		t.Errorf("annex starts with %.40q", m)
	}

	r = calcular(t, `{"criterio":"contratual","taxa_anterior":1,"taxa_posterior":1,"data_calculo":"2026-11-21","parcelas":[{"valor":100,"data":"2025-01-10","juros_desde":"2025-01-10"}]}`, s)
	igual(t, "fixed rate label", rotuloJuros(r), "Juros (1,00% a.m.)")
	r = calcular(t, `{"criterio":"correcao","data_calculo":"2026-11-21","parcelas":[{"valor":100,"data":"2025-01-10"}]}`, s)
	igual(t, "label without interest", rotuloJuros(r), "Juros")
	igual(t, "period without interest", periodoJuros(r.Parcelas[0], "2026-11-21"), "sem juros")
}

// TestTiposDoChamador covers specs built in Go or decoded without json.Number, which the Python cases do not reach.
func TestTiposDoChamador(t *testing.T) {
	want := calcular(t, `{"data_calculo":"2024-12-01","parcelas":[{"valor":1000,"data":"2024-07-15"}]}`, seriesTeste(nil))
	got, err := NovoMotor(seriesTeste(nil)).Calcular(map[string]any{
		"data_calculo": time.Date(2024, 12, 2, 1, 0, 0, 0, time.UTC),
		"parcelas":     []map[string]any{{"valor": 1000.0, "data": "2024-07-15", "juros_desde": nil}},
	})
	if err != nil {
		t.Fatal(err)
	}
	igual(t, "result", got, want)

	_, err = NovoMotor(seriesTeste(nil)).Calcular(map[string]any{"data_calculo": 20241201.0, "parcelas": []any{}})
	igual(t, "message", err, error(&ErroCalculo{Mensagem: "Data inválida em data do cálculo: «20241201»."}))
}

// resposta is what the original answered: a result, a refusal, or a crash.
type resposta[T any] struct {
	OK    *T     `json:"ok"`
	Erro  string `json:"erro"`
	Falha string `json:"falha"`
}

// conferir checks the error against the original's and tells whether there is a result to compare.
func (r resposta[T]) conferir(t *testing.T, entrada any, err error) bool {
	t.Helper()
	var recusa *ErroCalculo
	switch {
	case r.OK != nil && err == nil:
		return true
	case r.OK == nil && errors.As(err, &recusa) && (r.Falha != "" || recusa.Mensagem == r.Erro):
	default:
		t.Errorf("%v: error %v, original %+v", entrada, err, r)
	}
	return false
}

// canonico rewrites a JSON document with sorted keys. Numbers stay as they are written.
func canonico(t *testing.T, b []byte) string {
	t.Helper()
	d := json.NewDecoder(bytes.NewReader(b))
	d.UseNumber()
	var v any
	if err := d.Decode(&v); err != nil {
		t.Fatalf("decoding: %v", err)
	}
	out, err := json.MarshalIndent(v, "", " ")
	if err != nil {
		t.Fatalf("encoding: %v", err)
	}
	return string(out)
}

func comparar(t *testing.T, nome, got, want string) {
	t.Helper()
	if got == want {
		return
	}
	g, w := strings.Split(got, "\n"), strings.Split(want, "\n")
	for i := range min(len(g), len(w)) {
		if g[i] != w[i] {
			t.Errorf("%s: line %d is %q, original %q", nome, i+1, g[i], w[i])
			return
		}
	}
	t.Errorf("%s: %d lines, original %d", nome, len(g), len(w))
}

// TestDiferencial compares the engine with the answers of the original in Python (testdata/gerar.py), to the character.
func TestDiferencial(t *testing.T) {
	b, err := os.ReadFile("testdata/casos.json")
	if err != nil {
		t.Fatal(err)
	}
	var dados struct {
		Hoje            string                 `json:"hoje"`
		Series          map[string]SeriesFixas `json:"series"`
		Opcoes          json.RawMessage        `json:"opcoes"`
		Datas           [][2]json.RawMessage   `json:"datas"`
		Numeros         [][2]json.RawMessage   `json:"numeros"`
		Moedas          [][3]any               `json:"moedas"`
		Arredondamentos [][2]json.Number       `json:"arredondamentos"`
		Potencias       [][3]float64           `json:"potencias"`
		Somas           [][2]json.RawMessage   `json:"somas"`
		TaxasLegais     [][3]float64           `json:"taxas_legais"`
		Casos           []struct {
			Entrada map[string]any `json:"entrada"`
			Series  string         `json:"series"`
			resposta[struct {
				JSON   json.RawMessage `json:"json"`
				Markup *string         `json:"markup"`
				Avulso *string         `json:"avulso"`
			}]
		} `json:"casos"`
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.UseNumber()
	if err := d.Decode(&dados); err != nil {
		t.Fatal(err)
	}
	ler := func(b []byte, v any) {
		t.Helper()
		d := json.NewDecoder(bytes.NewReader(b))
		d.UseNumber()
		if err := d.Decode(v); err != nil {
			t.Fatal(err)
		}
	}

	opcoes, err := json.Marshal(Opcoes())
	if err != nil {
		t.Fatal(err)
	}
	comparar(t, "opcoes", canonico(t, opcoes), canonico(t, dados.Opcoes))
	for _, c := range dados.Datas {
		var entrada any
		var r resposta[string]
		ler(c[0], &entrada)
		ler(c[1], &r)
		d, err := lerDataCampo(entrada, "teste")
		if r.conferir(t, entrada, err) {
			igual(t, "date "+pyTexto(entrada), iso(d), *r.OK)
		}
	}
	for _, c := range dados.Numeros {
		var entrada any
		var r resposta[string]
		ler(c[0], &entrada)
		ler(c[1], &r)
		f, err := lerNumero(entrada, "teste")
		if r.conferir(t, entrada, err) {
			igual(t, "number "+pyTexto(entrada), pyFloat(f), *r.OK)
		}
	}
	for _, c := range dados.Moedas {
		v, err := c[0].(json.Number).Int64()
		if err != nil {
			t.Fatal(err)
		}
		igual(t, "amount", FmtMoeda(Dinheiro(v)), c[1])
		igual(t, "in words", Extenso(Dinheiro(v)), c[2])
	}
	for _, c := range dados.Arredondamentos {
		f, _ := c[0].Float64()
		got, err := ParaDinheiro(f)
		want, _ := c[1].Int64()
		if err != nil || got != Dinheiro(want) {
			t.Errorf("ParaDinheiro(%s) = %d, %v, want %d", c[0], got, err, want)
		}
	}
	for _, c := range dados.Potencias {
		igual(t, "power", pow(c[0], c[1]), c[2])
	}
	for _, c := range dados.Somas {
		var vs []float64
		var want float64
		ler(c[0], &vs)
		ler(c[1], &want)
		igual(t, "sum", pySoma(vs), want)
	}
	for _, c := range dados.TaxasLegais {
		igual(t, "legal rate", taxaLegalFormula(c[0], c[1]), c[2])
	}

	hoje, err := time.ParseInLocation("2006-01-02", dados.Hoje, Brasil)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range dados.Casos {
		entrada, err := json.Marshal(c.Entrada)
		if err != nil {
			t.Fatal(err)
		}
		m := &Motor{Series: dados.Series[c.Series], Agora: func() time.Time { return hoje }}
		r, err := m.Calcular(c.Entrada)
		if !c.conferir(t, string(entrada), err) {
			continue
		}
		got, err := json.Marshal(r.JSON())
		if err != nil {
			t.Fatal(err)
		}
		comparar(t, "json of "+string(entrada), canonico(t, got), canonico(t, c.OK.JSON))
		if c.OK.Markup != nil {
			comparar(t, "markup of "+string(entrada), Markup(r, true), *c.OK.Markup)
		}
		if c.OK.Avulso != nil {
			comparar(t, "standalone markup of "+string(entrada), Markup(r, false), *c.OK.Avulso)
		}
	}
	t.Logf("%d cases compared", len(dados.Casos))
}
