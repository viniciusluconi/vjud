package calculo

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"github.com/zerodha/logf"
)

// Series of the Banco Central's time series system (SGS) and of the IBGE (SIDRA).
const (
	sgsSelicDiaria = 11
	sgsSelicMensal = 4390
	sgsTaxaLegal   = 29543
	urlSGS         = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.%d/dados?formato=json&dataInicial=%s&dataFinal=%s"
	urlSIDRA       = "https://apisidra.ibge.gov.br/values/t/3065/n1/all/v/355/p/all"

	chaveAtualizacao = "indices_atualizados_em" // the last update that got every series
	chaveFalhas      = "indices_falhas"         // the series the last attempt did not get

	validadeIndices  = 12 * time.Hour
	esperaInicial    = 5 * time.Second
	intervaloLaco    = 30 * time.Minute
	limiteRequisicao = 60 * time.Second
	limiteResposta   = 32 << 20
)

var (
	sgsPrecos = []struct {
		serie  string
		codigo int
	}{{"ipca15", 7478}, {"ipca", 433}, {"inpc", 188}}
	inicioPrecos    = time.Date(1994, 7, 1, 0, 0, 0, 0, time.UTC)
	inicioSelic     = time.Date(2002, 12, 1, 0, 0, 0, 0, time.UTC)
	inicioTaxaLegal = time.Date(2024, 8, 1, 0, 0, 0, 0, time.UTC)
	seriesStatus    = []Opcao{{"ipca15", "IPCA-15 (IBGE)"}, {"selic", "Selic mensal"}, {"taxa_legal", "Taxa legal (BCB)"},
		{"ipca", "IPCA (IBGE)"}, {"inpc", "INPC (IBGE)"}}
)

// Indices keeps the official indexes up to date in viajud.indices and serves them to the engine.
//
//   - IPCA-15: SGS 7478, or SIDRA table 3065 when the SGS fails. IPCA: SGS 433. INPC: SGS 188.
//   - Monthly Selic: the daily rates (SGS 11) compounded with all their decimals. Months without them keep SGS 4390. The
//     current month, still incomplete, is not stored.
//   - Legal rate: SGS 29543 (Res. CMN 5.171/2024, art. 8). A month not published yet is calculated by the formula of art. 2.
//
// Values are stored as the shortest decimal of the float, so reading them back gives the engine the same bits.
type Indices struct {
	db     *sqlx.DB
	lo     *logf.Logger
	client *http.Client
	agora  func() time.Time

	atualizando atomic.Bool
}

// NovoIndices returns the index store. Run keeps it up to date.
func NovoIndices(db *sqlx.DB, lo *logf.Logger, client *http.Client) *Indices {
	if client == nil {
		client = &http.Client{}
	}
	return &Indices{db: db, lo: lo, client: client, agora: time.Now}
}

// Serie implements Series.
func (i *Indices) Serie(nome string) (map[string]float64, error) {
	linhas := []Indice{}
	if err := i.db.Select(&linhas, `SELECT competencia, valor, fonte FROM viajud.indices WHERE serie = $1`, nome); err != nil {
		i.lo.Error("error fetching index series", "series", nome, "error", err)
		return nil, err
	}
	pontos := make(map[string]float64, len(linhas))
	for _, l := range linhas {
		pontos[l.Competencia] = float64(l.Valor)
	}
	return pontos, nil
}

// Indice is a stored value, in percent.
type Indice struct {
	Competencia string  `db:"competencia" json:"competencia"`
	Valor       Num     `db:"valor" json:"valor"`
	Fonte       *string `db:"fonte" json:"fonte"`
}

// Scan implements sql.Scanner for the decimal text in the database.
func (n *Num) Scan(src any) error {
	s := ""
	switch v := src.(type) {
	case string:
		s = v
	case []byte:
		s = string(v)
	default:
		return fmt.Errorf("unsupported type for a decimal: %T", src)
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return err
	}
	*n = Num(f)
	return nil
}

// Tabela returns the last n values of a series, newest first.
func (i *Indices) Tabela(serie string, n int) ([]Indice, error) {
	linhas := []Indice{}
	if err := i.db.Select(&linhas, `SELECT competencia, valor, fonte FROM viajud.indices WHERE serie = $1
		ORDER BY competencia DESC LIMIT $2`, serie, n); err != nil {
		i.lo.Error("error fetching index table", "series", serie, "error", err)
		return nil, err
	}
	return linhas, nil
}

// EstadoIndices tells how far each series goes and when all of them were last updated.
type EstadoIndices struct {
	Series       []EstadoSerie `json:"series"`
	AtualizadoEm *string       `json:"atualizado_em"`
	Atualizando  bool          `json:"atualizando"`
}

// EstadoSerie is the coverage of a series. The pointers are nil when it is empty.
type EstadoSerie struct {
	Serie       string  `json:"serie"`
	Nome        string  `json:"nome"`
	Meses       int     `json:"meses"`
	Inicio      *string `json:"inicio"`
	Fim         *string `json:"fim"`
	UltimoValor *Num    `json:"ultimo_valor"`
	Fonte       *string `json:"fonte"`
	// Falhou says the last update did not get this series, so its values are the ones stored before.
	Falhou bool `json:"falhou"`
}

// Status returns the state of the series shown in the form.
func (i *Indices) Status() (EstadoIndices, error) {
	out := EstadoIndices{Series: make([]EstadoSerie, 0, len(seriesStatus)), Atualizando: i.atualizando.Load()}
	var cobertura []struct {
		Serie  string `db:"serie"`
		Meses  int    `db:"meses"`
		Inicio string `db:"inicio"`
		Indice
	}
	if err := i.db.Select(&cobertura, `SELECT DISTINCT ON (serie) serie, COUNT(*) OVER s AS meses,
		MIN(competencia) OVER s AS inicio, competencia, valor, fonte
		FROM viajud.indices WINDOW s AS (PARTITION BY serie) ORDER BY serie, competencia DESC`); err != nil {
		i.lo.Error("error fetching index status", "error", err)
		return out, err
	}
	var falhas pq.StringArray
	if err := i.db.Select(&falhas, `SELECT UNNEST(STRING_TO_ARRAY(valor, ',')) FROM viajud.config WHERE chave = $1`, chaveFalhas); err != nil {
		i.lo.Error("error fetching index failures", "error", err)
		return out, err
	}
	for _, s := range seriesStatus {
		e := EstadoSerie{Serie: s.ID, Nome: s.Nome, Falhou: slices.Contains(falhas, s.ID)}
		for _, c := range cobertura {
			if c.Serie == s.ID {
				e.Meses, e.Inicio, e.Fim, e.UltimoValor, e.Fonte = c.Meses, &c.Inicio, &c.Competencia, &c.Valor, c.Fonte
			}
		}
		out.Series = append(out.Series, e)
	}
	t, err := i.atualizadoEm()
	if err != nil {
		return out, err
	}
	if !t.IsZero() {
		s := t.In(Brasil).Format("2006-01-02T15:04:05-07:00")
		out.AtualizadoEm = &s
	}
	return out, nil
}

// atualizadoEm returns the time of the last complete update, or zero when there was none.
func (i *Indices) atualizadoEm() (time.Time, error) {
	var valores []string
	if err := i.db.Select(&valores, `SELECT valor FROM viajud.config WHERE chave = $1 AND valor IS NOT NULL`, chaveAtualizacao); err != nil {
		i.lo.Error("error fetching index update time", "error", err)
		return time.Time{}, err
	}
	for _, v := range valores {
		// The second format, in UTC, is what the Python version stored.
		for _, f := range []string{time.RFC3339, time.DateTime} {
			if t, err := time.Parse(f, v); err == nil {
				return t, nil
			}
		}
	}
	return time.Time{}, nil
}

func (i *Indices) gravar(ctx context.Context, serie string, pontos map[string]float64, fonte string) error {
	if len(pontos) == 0 {
		return nil
	}
	competencias, valores := make([]string, 0, len(pontos)), make([]string, 0, len(pontos))
	for c, v := range pontos {
		competencias = append(competencias, c)
		valores = append(valores, pyFloat(v))
	}
	if _, err := i.db.ExecContext(ctx, `INSERT INTO viajud.indices (serie, competencia, valor, fonte)
		SELECT $1, c, v, $4 FROM UNNEST($2::TEXT[], $3::TEXT[]) AS p(c, v)
		ON CONFLICT (serie, competencia) DO UPDATE SET valor = EXCLUDED.valor, fonte = EXCLUDED.fonte`,
		serie, pq.Array(competencias), pq.Array(valores), fonte); err != nil {
		i.lo.Error("error saving index series", "series", serie, "error", err)
		return err
	}
	return nil
}

func (i *Indices) baixar(ctx context.Context, url string, v any) error {
	ctx, cancel := context.WithTimeout(ctx, limiteRequisicao)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Viajud/2.0")
	req.Header.Set("Accept", "application/json")
	resp, err := i.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("HTTP Error %d: %s", resp.StatusCode, http.StatusText(resp.StatusCode))
	}
	d := json.NewDecoder(io.LimitReader(resp.Body, limiteResposta))
	d.UseNumber()
	return d.Decode(v)
}

// lerValor reads a published value, which comes as text with a point or a comma.
func lerValor(v any) (float64, error) {
	s := strings.ReplaceAll(aparar(pyTexto(v)), ",", ".")
	f, ok := pyParaFloat(s)
	if !ok {
		return 0, fmt.Errorf("could not convert string to float: %q", s)
	}
	return f, nil
}

type ponto struct {
	data  time.Time
	valor float64
}

// sgs downloads a series in windows of up to ten years, the most the service accepts.
func (i *Indices) sgs(ctx context.Context, codigo int, inicio time.Time) ([]ponto, error) {
	var out []ponto
	fim := diaBrasil(i.agora())
	for a := inicio; !a.After(fim); {
		b := time.Date(a.Year()+9, 12, 31, 0, 0, 0, 0, time.UTC)
		if fim.Before(b) {
			b = fim
		}
		var itens []struct {
			Data  string `json:"data"`
			Valor any    `json:"valor"`
		}
		if err := i.baixar(ctx, fmt.Sprintf(urlSGS, codigo, a.Format("02/01/2006"), b.Format("02/01/2006")), &itens); err != nil {
			return nil, err
		}
		for _, item := range itens {
			d, err := time.Parse("2/1/2006", item.Data)
			if err != nil {
				return nil, err
			}
			v, err := lerValor(item.Valor)
			if err != nil {
				return nil, err
			}
			out = append(out, ponto{d, v})
		}
		a = time.Date(b.Year()+1, 1, 1, 0, 0, 0, 0, time.UTC)
	}
	return out, nil
}

func (i *Indices) baixarMensal(ctx context.Context, codigo int, inicio time.Time) (map[string]float64, error) {
	lista, err := i.sgs(ctx, codigo, inicio)
	if err != nil {
		return nil, err
	}
	pontos := map[string]float64{}
	for _, p := range lista {
		pontos[competencia(p.data)] = p.valor
	}
	return pontos, nil
}

// mesAtual is the competence in course in the office's calendar.
func (i *Indices) mesAtual() string { return competencia(diaBrasil(i.agora())) }

func (i *Indices) baixarSelicMensal(ctx context.Context) (map[string]float64, error) {
	pontos, err := i.baixarMensal(ctx, sgsSelicMensal, inicioSelic)
	atual := i.mesAtual()
	for c := range pontos {
		if c >= atual {
			delete(pontos, c)
		}
	}
	return pontos, err
}

// baixarSelicDiaria compounds the daily rates of each finished month.
func (i *Indices) baixarSelicDiaria(ctx context.Context) (map[string]float64, error) {
	lista, err := i.sgs(ctx, sgsSelicDiaria, inicioSelic)
	if err != nil {
		return nil, err
	}
	fatores := map[string]float64{}
	for _, p := range lista {
		c := competencia(p.data)
		f, ok := fatores[c]
		if !ok {
			f = 1
		}
		fatores[c] = f * (1 + p.valor/100)
	}
	atual := i.mesAtual()
	pontos := map[string]float64{}
	for c, f := range fatores {
		if c < atual {
			pontos[c] = arredondar((f-1)*100, 8)
		}
	}
	return pontos, nil
}

func (i *Indices) baixarSIDRA(ctx context.Context) (map[string]float64, error) {
	var linhas []map[string]any
	if err := i.baixar(ctx, urlSIDRA, &linhas); err != nil {
		return nil, err
	}
	pontos := map[string]float64{}
	for n, l := range linhas {
		// The first line holds the column names.
		if n == 0 {
			continue
		}
		periodo, _ := l["D3C"].(string)
		if len(periodo) != 6 {
			continue
		}
		// A month without a value comes as "-", "..." or "X".
		if v, err := lerValor(l["V"]); err == nil {
			pontos[periodo[:4]+"-"+periodo[4:]] = v
		}
	}
	return pontos, nil
}

// taxaLegalFormula is art. 2 of Res. CMN 5.171/2024: monthly percentages in, a percentage with six decimals out.
func taxaLegalFormula(selicAnterior, ipca15Anterior float64) float64 {
	return arredondar(max((1+selicAnterior/100)/(1+ipca15Anterior/100)-1, 0)*100, 6)
}

// completarTaxaLegal calculates the months the BCB has not published yet and returns how many.
func (i *Indices) completarTaxaLegal(ctx context.Context) (int, error) {
	selic, err := i.Serie("selic")
	if err != nil {
		return 0, err
	}
	ipca15, err := i.Serie("ipca15")
	if err != nil {
		return 0, err
	}
	var publicados []string
	if err := i.db.SelectContext(ctx, &publicados, `SELECT competencia FROM viajud.indices WHERE serie = 'taxa_legal' AND fonte LIKE 'BCB/SGS%'`); err != nil {
		i.lo.Error("error fetching published legal rates", "error", err)
		return 0, err
	}
	oficiais := map[string]bool{}
	for _, c := range publicados {
		oficiais[c] = true
	}
	pontos := map[string]float64{}
	atual := i.mesAtual()
	for m := inicioTaxaLegal; competencia(m) <= atual; m = mesSeguinte(m) {
		anterior := competencia(m.AddDate(0, -1, 0))
		s, temSelic := selic[anterior]
		p, temIPCA := ipca15[anterior]
		if !oficiais[competencia(m)] && temSelic && temIPCA {
			pontos[competencia(m)] = taxaLegalFormula(s, p)
		}
	}
	return len(pontos), i.gravar(ctx, "taxa_legal", pontos, "Calculada (Res. CMN 5.171/2024, art. 2º)")
}

// ResumoSerie is the outcome of updating a series.
type ResumoSerie struct {
	OK     bool   `json:"ok"`
	Meses  int    `json:"meses"`
	Ultimo string `json:"ultimo,omitempty"`
	Fonte  string `json:"fonte,omitempty"`
	Erro   string `json:"erro,omitempty"`
}

// ResumoAtualizacao is the outcome of an update.
type ResumoAtualizacao struct {
	OK     bool                   `json:"ok"`
	Erro   string                 `json:"erro,omitempty"`
	Series map[string]ResumoSerie `json:"series,omitempty"`
}

// Atualizar downloads every series. Each fails on its own, keeping what is stored.
func (i *Indices) Atualizar(ctx context.Context) ResumoAtualizacao {
	if !i.atualizando.CompareAndSwap(false, true) {
		return ResumoAtualizacao{Erro: "Atualização já em andamento."}
	}
	defer i.atualizando.Store(false)

	resumo := map[string]ResumoSerie{}
	falha := func(nome, prefixo string, err error) {
		i.lo.Error("error updating index series", "series", nome, "error", err)
		resumo[nome] = ResumoSerie{Erro: prefixo + cortar(err.Error(), 200)}
	}
	registrar := func(nome, fonte string, pontos map[string]float64, err error) error {
		if err == nil {
			err = i.gravar(ctx, nome, pontos, fonte)
		}
		if err != nil {
			return err
		}
		ultimo := ""
		for c := range pontos {
			ultimo = max(ultimo, c)
		}
		resumo[nome] = ResumoSerie{OK: true, Meses: len(pontos), Ultimo: ultimo, Fonte: fonte}
		return nil
	}

	for _, s := range sgsPrecos {
		pontos, err := i.baixarMensal(ctx, s.codigo, inicioPrecos)
		err = registrar(s.serie, fmt.Sprintf("BCB/SGS %d", s.codigo), pontos, err)
		if err != nil && s.serie == "ipca15" {
			pontos, errSIDRA := i.baixarSIDRA(ctx)
			if registrar(s.serie, "IBGE/SIDRA 3065", pontos, errSIDRA) == nil {
				continue
			}
		}
		if err != nil {
			falha(s.serie, "", err)
		}
	}

	mensal, err := i.baixarSelicMensal(ctx)
	if err == nil {
		err = i.gravar(ctx, "selic", mensal, fmt.Sprintf("BCB/SGS %d", sgsSelicMensal))
	}
	if err != nil {
		falha("selic_mensal", "", err)
	}
	diaria, err := i.baixarSelicDiaria(ctx)
	if err := registrar("selic", fmt.Sprintf("BCB/SGS %d (taxas diárias acumuladas)", sgsSelicDiaria), diaria, err); err != nil {
		falha("selic", "Selic diária indisponível; mantida a série mensal. ", err)
	}
	legal, err := i.baixarMensal(ctx, sgsTaxaLegal, inicioTaxaLegal)
	if err := registrar("taxa_legal", fmt.Sprintf("BCB/SGS %d", sgsTaxaLegal), legal, err); err != nil {
		falha("taxa_legal", "", err)
	}
	if n, err := i.completarTaxaLegal(ctx); err != nil {
		falha("taxa_legal_calculada", "", err)
	} else {
		resumo["taxa_legal_calculada"] = ResumoSerie{OK: true, Meses: n}
	}

	// A shutdown in the middle is not an update: the next start tries again.
	if err := ctx.Err(); err != nil {
		return ResumoAtualizacao{Erro: err.Error(), Series: resumo}
	}
	var falhas []string
	for _, s := range seriesStatus {
		if !resumo[s.ID].OK {
			falhas = append(falhas, s.ID)
		}
	}
	estado := map[string]string{chaveFalhas: strings.Join(falhas, ",")}
	if len(falhas) == 0 {
		// Without the time, Run tries again soon.
		estado[chaveAtualizacao] = i.agora().UTC().Format(time.RFC3339)
	}
	for chave, valor := range estado {
		if _, err := i.db.ExecContext(ctx, `INSERT INTO viajud.config (chave, valor) VALUES ($1, $2)
			ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, chave, valor); err != nil {
			i.lo.Error("error saving index update", "key", chave, "error", err)
		}
	}
	out := ResumoAtualizacao{OK: true, Series: resumo}
	for _, r := range resumo {
		out.OK = out.OK && r.OK
	}
	return out
}

// Run updates the indexes whenever the last complete update is more than 12 hours old, until ctx ends.
func (i *Indices) Run(ctx context.Context) {
	t := time.NewTimer(esperaInicial)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		if ultimo, err := i.atualizadoEm(); err == nil && i.agora().Sub(ultimo) > validadeIndices {
			i.Atualizar(ctx)
		}
		t.Reset(intervaloLaco)
	}
}
