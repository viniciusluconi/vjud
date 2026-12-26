package calculo

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

// fonteFalsa answers the requests with the body registered for a part of the URL, or 503.
type fonteFalsa struct {
	corpos map[string]string
	urls   []string
}

func (f *fonteFalsa) RoundTrip(r *http.Request) (*http.Response, error) {
	f.urls = append(f.urls, r.URL.String())
	resp := &http.Response{StatusCode: http.StatusServiceUnavailable, Body: io.NopCloser(strings.NewReader("")), Request: r}
	for parte, corpo := range f.corpos {
		// A series longer than ten years comes in windows: the values are in the last one.
		if strings.Contains(r.URL.String(), parte) {
			if !strings.Contains(parte, "sidra") && !strings.Contains(r.URL.RawQuery, "/2024&") && !strings.HasSuffix(r.URL.RawQuery, "/2024") {
				corpo = "[]"
			}
			resp.StatusCode, resp.Body = http.StatusOK, io.NopCloser(strings.NewReader(corpo))
		}
	}
	return resp, nil
}

func TestIndices(t *testing.T) {
	db := testutil.NewDB(t, "viajud_indices")
	lo := logf.New(logf.Opts{Writer: io.Discard})
	fonte := &fonteFalsa{corpos: map[string]string{
		"sidra":     `[{"D3C":"Mês (Código)","V":"Valor"},{"D3C":"202407","V":"0.30"},{"D3C":"202408","V":"0.19"},{"D3C":"202409","V":"..."},{"D3C":"202410","V":"0.54"}]`,
		"sgs.433/":  `[{"data":"01/07/2024","valor":"0.38"},{"data":"01/08/2024","valor":"-0.02"}]`,
		"sgs.188/":  `[{"data":"01/07/2024","valor":"0,26"}]`,
		"sgs.4390/": `[{"data":"01/06/2024","valor":"0.79"},{"data":"01/07/2024","valor":"0.91"},{"data":"01/11/2024","valor":"0.50"}]`,
		"sgs.11/": `[{"data":"01/07/2024","valor":"0.039270"},{"data":"02/07/2024","valor":"0.039270"},{"data":"01/08/2024","valor":"0.039270"},
			{"data":"01/10/2024","valor":"0.9"},{"data":"01/11/2024","valor":"0.040168"}]`,
		"sgs.29543/": `[{"data":"01/08/2024","valor":"0.605500"}]`,
	}}
	i := NovoIndices(db, &lo, &http.Client{Transport: fonte})
	// December in Greenwich and still November in the office, so November is the current month.
	i.agora = func() time.Time { return time.Date(2024, 12, 1, 1, 0, 0, 0, time.UTC) }

	st, err := i.Status()
	if err != nil {
		t.Fatal(err)
	}
	igual(t, "empty state", st.Series[0], EstadoSerie{Serie: "ipca15", Nome: "IPCA-15 (IBGE)"})
	igual(t, "never updated", st.AtualizadoEm, (*string)(nil))

	r := i.Atualizar(context.Background())
	if !r.OK {
		t.Fatalf("Atualizar: %+v", r)
	}
	igual(t, "first window", fonte.urls[0], "https://api.bcb.gov.br/dados/serie/bcdata.sgs.7478/dados?formato=json&dataInicial=01/07/1994&dataFinal=31/12/2003")
	igual(t, "IPCA-15 summary", r.Series["ipca15"], ResumoSerie{OK: true, Meses: 3, Ultimo: "2024-10", Fonte: "IBGE/SIDRA 3065"})

	for serie, want := range map[string]map[string]float64{
		"ipca15": {"2024-07": 0.3, "2024-08": 0.19, "2024-10": 0.54},
		"ipca":   {"2024-07": 0.38, "2024-08": -0.02},
		"inpc":   {"2024-07": 0.26},
		// June only exists in the monthly series. November is the current month.
		"selic": {"2024-06": 0.79, "2024-07": 0.07855542, "2024-08": 0.03927, "2024-10": 0.9},
		// August is official. October lacks September's figures and November comes from the formula.
		"taxa_legal": {"2024-08": 0.6055, "2024-09": 0, "2024-11": 0.358066},
	} {
		got, err := i.Serie(serie)
		if err != nil {
			t.Fatal(err)
		}
		igual(t, serie, got, want)
	}

	tab, err := i.Tabela("taxa_legal", 2)
	if err != nil {
		t.Fatal(err)
	}
	calculada := "Calculada (Res. CMN 5.171/2024, art. 2º)"
	igual(t, "table", tab, []Indice{{"2024-11", 0.358066, &calculada}, {"2024-09", 0, &calculada}})

	if st, err = i.Status(); err != nil {
		t.Fatal(err)
	}
	inicio, fim, valor, sgs := "2024-07", "2024-08", Num(-0.02), "BCB/SGS 433"
	igual(t, "state", st.Series[3], EstadoSerie{"ipca", "IPCA (IBGE)", 2, &inicio, &fim, &valor, &sgs, false})
	igual(t, "update time", *st.AtualizadoEm, "2024-11-30T22:00:00-03:00")

	// One series down: only it is out of date, and the update is not taken for a complete one.
	estado := func() (falhas []string, em string) {
		st, err := i.Status()
		if err != nil {
			t.Fatal(err)
		}
		for _, s := range st.Series {
			if s.Falhou {
				falhas = append(falhas, s.Serie)
			}
		}
		return falhas, *st.AtualizadoEm
	}
	i.agora = func() time.Time { return time.Date(2024, 12, 1, 14, 0, 0, 0, time.UTC) }
	ipca := fonte.corpos["sgs.433/"]
	delete(fonte.corpos, "sgs.433/")
	i.Atualizar(context.Background())
	falhas, em := estado()
	igual(t, "one down", []any{falhas, em}, []any{[]string{"ipca"}, "2024-11-30T22:00:00-03:00"})
	fonte.corpos["sgs.433/"] = ipca
	i.Atualizar(context.Background())
	falhas, em = estado()
	igual(t, "back", []any{falhas, em}, []any{[]string(nil), "2024-12-01T11:00:00-03:00"})

	// With everything down, each series says so and keeps its values.
	fonte.corpos = nil
	r = i.Atualizar(context.Background())
	igual(t, "down", []any{r.OK, r.Series["ipca15"].Erro, r.Series["taxa_legal_calculada"].OK}, []any{false, "HTTP Error 503: Service Unavailable", true})
	if s, _ := i.Serie("ipca15"); len(s) != 3 {
		t.Errorf("values lost in a failed update: %v", s)
	}

	i.atualizando.Store(true)
	igual(t, "at the same time", i.Atualizar(context.Background()), ResumoAtualizacao{Erro: "Atualização já em andamento."})
	i.atualizando.Store(false)

	// The Python version stored the time in UTC without saying so.
	db.MustExec(`UPDATE viajud.config SET valor = '2024-11-30 10:00:00' WHERE chave = 'indices_atualizados_em'`)
	if em, err := i.atualizadoEm(); err != nil || !em.Equal(time.Date(2024, 11, 30, 10, 0, 0, 0, time.UTC)) {
		t.Errorf("atualizadoEm = %v, %v", em, err)
	}
}

func TestMotorSemSeries(t *testing.T) {
	falha := errors.New("no database")
	_, err := NovoMotor(seriesQuebradas{falha}).Calcular(objeto(t, `{"parcelas":[{"valor":1,"data":"2024-01-01"}]}`))
	var recusa *ErroCalculo
	if !errors.Is(err, falha) || errors.As(err, &recusa) {
		t.Errorf("Calcular without series: %v", err)
	}
}

type seriesQuebradas struct{ err error }

func (s seriesQuebradas) Serie(string) (map[string]float64, error) { return nil, s.err }
