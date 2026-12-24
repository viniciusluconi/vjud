package viajud

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/jmoiron/sqlx/types"
)

const (
	casesPerPage = 30
	// maxIndexedText keeps each document under Postgres' 1 MB limit for a text search vector.
	maxIndexedText = 200_000
	indexInterval  = 2 * time.Minute
)

var (
	nonDigitRe = regexp.MustCompile(`\D+`)
	wordRe     = regexp.MustCompile(`[\pL\pN]+`)

	activeParty  = `autor(?:a|es|as)?|requerentes?|exequentes?|reclamantes?|promoventes?|embargantes?|impetrantes?|apelantes?|agravantes?|recorrentes?|credor(?:a|es)?|demandantes?|interessad[oa]s?`
	passiveParty = `r[ée]us?|r[ée]|requerid[oa]s?|executad[oa]s?|reclamad[oa]s?|promovid[oa]s?|embargad[oa]s?|impetrad[oa]s?|apelad[oa]s?|agravad[oa]s?|recorrid[oa]s?|devedor(?:a|es)?|demandad[oa]s?`
	partyLabelRe = regexp.MustCompile(`(?i)^(?:(` + activeParty + `)|(` + passiveParty + `))\s*:$`)
	partiesEnd   = map[string]bool{"informações adicionais": true, "ações": true, "eventos": true, "lembretes": true, "assuntos": true}
)

type searchState struct{ mu sync.Mutex }

// CaseRow is a case in the list of all cases.
type CaseRow struct {
	ID          int64      `json:"id"`
	Number      string     `json:"numero"`
	System      string     `json:"sistema"`
	SystemName  string     `json:"sistema_nome"`
	Plaintiff   string     `json:"autor"`
	Defendant   string     `json:"reu"`
	Class       string     `json:"classe"`
	Court       string     `json:"juizo"`
	LastEvent   string     `json:"ultimo_evento"`
	LastEventAt string     `json:"ultimo_evento_data"`
	Version     int        `json:"versao"`
	Listed      bool       `json:"na_lista"`
	Status      string     `json:"status"`
	Origin      string     `json:"origem"`
	UpdatedAt   *time.Time `json:"atualizado_em"`
}

// CasePage is a page of the list of all cases.
type CasePage struct {
	Cases   []CaseRow      `json:"processos"`
	Total   int            `json:"total"`
	Page    int            `json:"pagina"`
	Pages   int            `json:"paginas"`
	PerPage int            `json:"por_pagina"`
	Counts  map[string]int `json:"contagem"`
}

type caseIndexRow struct {
	ID        int64          `db:"id"`
	System    string         `db:"sistema"`
	Number    string         `db:"numero"`
	Data      types.JSONText `db:"dados"`
	Result    types.JSONText `db:"resultado"`
	Folder    *string        `db:"pasta"`
	Version   int            `db:"versao"`
	Status    string         `db:"status"`
	Present   bool           `db:"presente"`
	UpdatedAt *time.Time     `db:"atualizado_em"`
	Marker    *string        `db:"marca"`
}

const caseIndexColumns = `p.id, p.sistema, p.numero, p.dados, p.resultado, p.pasta, p.versao, p.status, p.presente = 1 AS presente, COALESCE(p.atualizado_em, p.visto_em) AS atualizado_em`

var caseFilterSQL = map[string]string{"todos": "TRUE", "na_lista": "p.presente = 1", "fora": "p.presente = 0", "pecas": "p.versao > 0"}

// searchSQL limits the cases to those that match $1 (words, prefix match on the last) or $2 (digits of the number).
const searchSQL = `($1 = '' AND $2 = '' OR ($2 <> '' AND regexp_replace(p.numero, '\D', '', 'g') LIKE '%' || $2 || '%')
	OR ($1 <> '' AND p.id IN (SELECT processo_id FROM viajud.busca WHERE vetor @@ to_tsquery('simple', $1))))`

// ListCases searches the cases by number, party, court and the text of the case files.
func (m *Manager) ListCases(query, filter string, page int) (CasePage, error) {
	if caseFilterSQL[filter] == "" {
		filter = "todos"
	}
	out := CasePage{Cases: []CaseRow{}, PerPage: casesPerPage, Counts: map[string]int{}}
	query = clip(strings.TrimSpace(query), 200)
	words, digits := searchTerms(query)
	if query != "" {
		m.indexCases()
	}
	var counts struct {
		All     int `db:"todos"`
		Listed  int `db:"na_lista"`
		Outside int `db:"fora"`
		Drafted int `db:"pecas"`
	}
	if err := m.db.Get(&counts, `SELECT COUNT(*) AS todos, COUNT(*) FILTER (WHERE p.presente = 1) AS na_lista, COUNT(*) FILTER (WHERE p.presente = 0) AS fora,
		COUNT(*) FILTER (WHERE p.versao > 0) AS pecas FROM viajud.processos p WHERE `+searchSQL, words, digits); err != nil {
		return out, m.dbError("counting viajud cases", err)
	}
	out.Counts = map[string]int{"todos": counts.All, "na_lista": counts.Listed, "fora": counts.Outside, "pecas": counts.Drafted}
	out.Total = out.Counts[filter]
	out.Pages = max(1, (out.Total+casesPerPage-1)/casesPerPage)
	out.Page = max(1, min(page, out.Pages))
	var rows []caseIndexRow
	if err := m.db.Select(&rows, `SELECT `+caseIndexColumns+` FROM viajud.processos p WHERE `+searchSQL+` AND `+caseFilterSQL[filter]+`
		ORDER BY COALESCE(p.atualizado_em, p.visto_em) DESC NULLS LAST, p.id DESC LIMIT $3 OFFSET $4`, words, digits, casesPerPage, (out.Page-1)*casesPerPage); err != nil {
		return out, m.dbError("listing viajud cases", err)
	}
	for _, r := range rows {
		out.Cases = append(out.Cases, m.caseRow(r))
	}
	return out, nil
}

// searchTerms turns what was typed into a text search expression and, when it looks like a case number,
// its digits. Words lose their accents, like the index.
func searchTerms(q string) (words, digits string) {
	if d := nonDigitRe.ReplaceAllString(q, ""); len(d) >= 4 && len(d)*2 > len([]rune(squeeze(q))) {
		return "", d
	}
	terms := wordRe.FindAllString(plain(q), 12)
	for i, t := range terms {
		terms[i] = "'" + t + "'"
	}
	if len(terms) == 0 {
		return "", ""
	}
	terms[len(terms)-1] += ":*"
	return strings.Join(terms, " & "), ""
}

func (m *Manager) caseRow(r caseIndexRow) CaseRow {
	data, res, pkg := parseObject(r.Data), parseObject(r.Result), m.readPackage(r.Folder)
	row := CaseRow{ID: r.ID, Number: r.Number, System: r.System, SystemName: m.systemName(r.System), Version: r.Version, Listed: r.Present, Status: r.Status,
		Origin: "lista", UpdatedAt: r.UpdatedAt, Class: data.obj("capa").str("classe"), Court: data.obj("capa").str("juizo")}
	if data.obj("cadastro") != nil {
		row.Origin = "cadastro"
	}
	plaintiffs, defendants := coverParties(pkg.str("cabecalho"))
	row.Plaintiff, row.Defendant = joinParties(plaintiffs), joinParties(defendants)
	var first object
	if n := data.objects("intimacoes"); len(n) > 0 {
		first = n[0]
	}
	lines := first.strings("linhas")
	if row.Plaintiff == "" && row.Defendant == "" {
		row.Plaintiff, row.Defendant = strings.TrimSpace(res.str("cliente")), strings.TrimSpace(res.str("parte_contraria"))
		if row.Plaintiff == "" && row.Defendant == "" {
			if len(lines) > 0 {
				row.Plaintiff = lines[0]
			} else {
				row.Plaintiff = first.str("partes")
			}
		}
	}
	if row.Court == "" && len(lines) > 1 {
		row.Court = lines[1]
	}
	last := -1
	for _, e := range pkg.objects("eventos") {
		if e.num("seq") > last {
			last = e.num("seq")
			row.LastEvent, row.LastEventAt = e.str("descricao"), e.str("data")
		}
	}
	if row.LastEvent == "" {
		row.LastEvent, row.LastEventAt = first.str("evento"), first.str("data_envio")
	}
	row.Plaintiff, row.Defendant, row.Court = clip(row.Plaintiff, 200), clip(row.Defendant, 200), clip(row.Court, 200)
	row.LastEvent, row.LastEventAt = clip(squeeze(row.LastEvent), 160), clip(row.LastEventAt, 10)
	return row
}

func joinParties(names []string) string { return strings.Join(names[:min(3, len(names))], "; ") }

// coverParties reads the parties from the cover of the case, as each court writes it.
func coverParties(text string) (active, passive []string) {
	lines := strings.Split(text, "\n")
	for i := range lines {
		lines[i] = squeeze(lines[i])
	}
	// Projudi: "Exequente:" with the name on the next line.
	for i := 0; i+1 < len(lines); i++ {
		f := partyLabelRe.FindStringSubmatch(lines[i])
		name := lines[i+1]
		if f == nil || name == "" || strings.HasSuffix(name, ":") {
			continue
		}
		if f[1] != "" {
			active = append(active, name)
		} else {
			passive = append(passive, name)
		}
	}
	if len(active)+len(passive) > 0 {
		return active, passive
	}
	// eproc: a table with one line per pair of parties, each name followed by "(", the document and ")".
	start := -1
	for i, l := range lines {
		if strings.EqualFold(l, "partes e representantes") {
			start = i
			break
		}
	}
	if start < 0 {
		return nil, nil
	}
	n := 0
	for j := start + 2; j < len(lines) && !partiesEnd[strings.ToLower(lines[j])]; j++ {
		closes := false
		for k := j + 1; k < min(j+3, len(lines)); k++ {
			closes = closes || strings.HasPrefix(lines[k], ")")
		}
		if lines[j] != "(" || !closes || lines[j-1] == "" || strings.Contains(lines[j-1], "Tipo de Usuário") {
			continue
		}
		if n%2 == 0 {
			active = append(active, lines[j-1])
		} else {
			passive = append(passive, lines[j-1])
		}
		n++
	}
	return active, passive
}

// runSearchIndexer keeps the index up to date in the background, so a search rarely has to wait for it.
func (m *Manager) runSearchIndexer(ctx context.Context) {
	t := time.NewTicker(indexInterval)
	defer t.Stop()
	for {
		m.indexCases()
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// indexCases reindexes the cases that changed since the last time.
func (m *Manager) indexCases() {
	m.search.mu.Lock()
	defer m.search.mu.Unlock()
	var rows []caseIndexRow
	if err := m.db.Select(&rows, `SELECT `+caseIndexColumns+`, e.marca FROM viajud.processos p LEFT JOIN viajud.busca_estado e ON e.processo_id = p.id
		WHERE e.processo_id IS NULL OR e.marca NOT LIKE COALESCE(p.atualizado_em, p.visto_em, 'epoch')::TEXT || '|%'`); err != nil {
		m.lo.Error("error finding viajud cases to index", "error", err)
		return
	}
	for _, r := range rows {
		if err := m.indexCase(r); err != nil {
			m.lo.Error("error indexing viajud case", "case_id", r.ID, "error", err)
		}
	}
}

func (m *Manager) indexCase(r caseIndexRow) error {
	stamp := ""
	folder := m.workFolder(r.Folder)
	if folder != "" {
		if st, err := os.Stat(filepath.Join(folder, packageJSON)); err == nil {
			stamp = fmt.Sprint(st.ModTime().Unix())
		}
	}
	tx, err := m.db.Beginx()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	add := func(kind, ref, title, text string) error {
		_, err := tx.Exec(`INSERT INTO viajud.busca (processo_id, tipo, ref, vetor) VALUES ($1, $2, $3, setweight(to_tsvector('simple', $4), 'A') || to_tsvector('simple', $5))`,
			r.ID, kind, ref, plain(title), plain(clip(text, maxIndexedText)))
		return err
	}
	sameFiles := r.Marker != nil && strings.HasSuffix(*r.Marker, "|"+stamp)
	// The documents only change when they are collected again; progress messages touch just the case itself.
	if _, err := tx.Exec(`DELETE FROM viajud.busca WHERE processo_id = $1 AND (tipo = 'processo' OR NOT $2)`, r.ID, sameFiles); err != nil {
		return err
	}
	row := m.caseRow(r)
	if err := add("processo", "", strings.Join([]string{r.Number, nonDigitRe.ReplaceAllString(r.Number, ""), row.Plaintiff, row.Defendant}, " "), m.caseText(r, row)); err != nil {
		return err
	}
	if !sameFiles && folder != "" {
		for _, d := range m.readPackage(r.Folder).objects("documentos") {
			if d.str("txt") == "" {
				continue
			}
			// A video or a photo filed in the case is still found by its name.
			text, err := readDocumentText(filepath.Join(folder, packageDocs, filepath.Base(d.str("txt"))))
			if err != nil && !errors.Is(err, errNotText) {
				continue
			}
			if err := add("documento", d.str("ref"), d.str("ref")+" "+d.str("rotulo"), text); err != nil {
				return err
			}
		}
	}
	if _, err := tx.Exec(`INSERT INTO viajud.busca_estado (processo_id, marca) SELECT id, COALESCE(atualizado_em, visto_em, 'epoch')::TEXT || '|' || $2 FROM viajud.processos WHERE id = $1
		ON CONFLICT (processo_id) DO UPDATE SET marca = EXCLUDED.marca`, r.ID, stamp); err != nil {
		return err
	}
	return tx.Commit()
}

// caseText is everything searchable about the case besides its documents.
func (m *Manager) caseText(r caseIndexRow, row CaseRow) string {
	parts := []string{row.SystemName, row.Court, row.Class}
	for _, a := range parseObject(r.Data).objects("intimacoes") {
		for k, v := range a {
			if s, ok := v.(string); ok && k != "url" {
				parts = append(parts, s)
			}
		}
		parts = append(parts, a.strings("linhas")...)
	}
	res := parseObject(r.Result)
	for _, k := range []string{"cliente", "parte_contraria", "polo_cliente", "fase", "ato_pendente", "providencia", "justificativa", "modelo_utilizado"} {
		parts = append(parts, res.str(k))
	}
	return strings.Join(parts, "\n")
}
