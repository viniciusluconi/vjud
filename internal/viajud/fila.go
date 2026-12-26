package viajud

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/jmoiron/sqlx/types"
	"github.com/lib/pq"
)

// Case is a court case as the lists and its page show it.
type Case struct {
	ID         int64      `db:"id" json:"id"`
	System     string     `db:"sistema" json:"sistema"`
	Number     string     `db:"numero" json:"numero"`
	Present    bool       `db:"presente" json:"presente"`
	Status     string     `db:"status" json:"status"`
	Message    string     `db:"mensagem" json:"mensagem"`
	OwnerID    *int       `db:"bloqueado_por" json:"bloqueado_por"`
	OwnerName  *string    `db:"bloqueado_nome" json:"bloqueado_nome"`
	OwnedSince *time.Time `db:"bloqueado_em" json:"bloqueado_em"`
	SeenAt     *time.Time `db:"visto_em" json:"visto_em"`
	UpdatedAt  *time.Time `db:"atualizado_em" json:"atualizado_em"`
	Version    int        `db:"versao" json:"versao"`

	FilingState     *string `db:"estado_protocolo" json:"estado_protocolo"`
	FilingReceipt   *string `db:"recibo" json:"protocolo"`
	FilingMessage   *string `db:"mensagem_protocolo" json:"mensagem_protocolo"`
	FilingSeen      bool    `db:"ciencia" json:"ciencia_protocolo"`
	FilingUncertain bool    `db:"protocolo_incerto" json:"tem_protocolo_incerto"`
	FiledVersion    *int    `db:"versao_protocolada" json:"-"`
	DeadlineRunning bool    `db:"prazo_correndo" json:"prazo_correndo"`
	DeadlineOpen    bool    `db:"prazo_aberto" json:"prazo_aberto"`
	EprocWaived     bool    `db:"renuncia_eproc_atual" json:"-"`

	Data          types.JSONText `db:"dados" json:"-"`
	Result        types.JSONText `db:"resultado" json:"-"`
	FilesJSON     types.JSONText `db:"arquivos" json:"-"`
	Signature     string         `db:"assinatura" json:"-"`
	DoneSignature *string        `db:"assinatura_gerada" json:"-"`
	Folder        *string        `db:"pasta" json:"-"`
	Guidance      string         `db:"orientacao" json:"-"`

	Notices        []object `json:"intimacoes"`
	ListOnly       bool     `json:"somente_lista"`
	ReadOnly       bool     `json:"somente_leitura"`
	Cover          Cover    `json:"capa"`
	NewNotice      bool     `json:"nova_intimacao"`
	AnalysisIsLast bool     `json:"analise_atual"`
	Collected      bool     `json:"tem_coleta"`
	Summary        *Summary `json:"resumo"`
	Files          []File   `json:"arquivos"`
	HasGuidance    bool     `json:"tem_orientacao"`

	// Projudi only.
	CanWaive        bool           `json:"pode_renunciar"`
	WaiverState     *string        `json:"estado_renuncia"`
	WaiverMessage   string         `json:"mensagem_renuncia"`
	WaiverReceipts  []string       `json:"recibos_renuncia"`
	NoticeWaivers   []NoticeWaiver `json:"renuncia_atos"`
	WaivedInVersion bool           `json:"renuncia_na_versao"`
	WaiverUncertain bool           `json:"tem_renuncia_incerta"`
	// eproc only.
	EprocWaiver *EprocWaiver `json:"renuncia_eproc,omitempty"`

	data   object
	result object
}

// Summary is the part of the analysis the lists show.
type Summary struct {
	Measure          string `json:"providencia"`
	Client           string `json:"cliente"`
	Draft            any    `json:"gerar_peca"`
	DependsOnClient  any    `json:"depende_do_cliente"`
	HasClientMessage bool   `json:"tem_mensagem_cliente"`
	HasSuggestedRule bool   `json:"tem_regra_sugerida"`
	Deadline         string `json:"termo"`
}

// File is a generated or collected file, with its path under the output directory.
type File struct {
	Type  string `json:"tipo"`
	Label string `json:"rotulo"`
	Name  string `json:"nome"`
	Path  string `json:"caminho"`
}

// Waiver is a Projudi waiver record.
type Waiver struct {
	ID        int64          `db:"id" json:"id"`
	CaseID    int64          `db:"processo_id" json:"processo_id"`
	Key       string         `db:"chave" json:"chave"`
	Version   int            `db:"versao" json:"versao"`
	Notice    types.JSONText `db:"ato" json:"ato"`
	UserID    int            `db:"usuario_id" json:"usuario_id"`
	User      *string        `db:"usuario" json:"usuario"`
	State     string         `db:"estado" json:"estado"`
	Seen      bool           `db:"ciencia" json:"ciencia"`
	Receipt   *string        `db:"recibo" json:"recibo"`
	Message   string         `db:"mensagem" json:"mensagem"`
	UpdatedAt time.Time      `db:"atualizado_em" json:"atualizado_em"`
}

func (c *Case) analysisCurrent() bool {
	return c.Version > 0 && c.Signature != "" && c.DoneSignature != nil && *c.DoneSignature == c.Signature
}

const caseQuery = `
	SELECT p.id, p.sistema, p.numero, p.presente = 1 AS presente, p.status, COALESCE(p.mensagem, '') AS mensagem, p.bloqueado_por,
		u.nome AS bloqueado_nome, p.bloqueado_em, p.visto_em, p.atualizado_em, p.versao, p.dados, p.resultado, p.arquivos,
		COALESCE(p.assinatura, '') AS assinatura, p.assinatura_gerada, p.pasta, COALESCE(p.orientacao, '') AS orientacao,
		t.estado AS estado_protocolo, t.recibo, t.mensagem AS mensagem_protocolo, t.versao AS versao_protocolada,
		p.sistema = 'projudi' AND COALESCE(t.ciencia, 0) = 1 AS ciencia,
		EXISTS (SELECT 1 FROM viajud.resumo_protocolos h WHERE h.processo_id = p.id AND h.estado = 'incerto') AS protocolo_incerto,
		-- The app opened the notice but the filing did not finish: the deadline is running. waiverSummary does the same for waivers.
		COALESCE(p.presente = 1 AND t.ciencia = 1 AND t.recibo IS NULL AND t.estado IN ('falhou', 'incerto'), FALSE) AS prazo_correndo,
		-- The petition was filed, but the court still had the notice in a complete reading made after it: some deadline stayed open.
		COALESCE(p.presente = 1 AND t.recibo IS NOT NULL AND t.renuncia = 0 AND l.atualizado_em > t.atualizado_em, FALSE) AS prazo_aberto,
		COALESCE(t.renuncia, 0) = 1 AS renuncia_eproc_atual
	FROM viajud.processos p
	LEFT JOIN LATERAL (
		SELECT versao, estado, ciencia, 0 AS renuncia, recibo, mensagem, atualizado_em FROM viajud.protocolos_projudi WHERE processo_id = p.id AND assinatura = p.assinatura
		UNION ALL
		SELECT versao, estado, ciencia, renuncia, recibo, mensagem, atualizado_em FROM viajud.protocolos_eproc WHERE processo_id = p.id AND assinatura = p.assinatura
	) t ON TRUE
	LEFT JOIN viajud.listas l ON l.sistema = p.sistema
	LEFT JOIN viajud.usuarios u ON u.id = p.bloqueado_por`

const waiverQuery = `
	SELECT r.id, r.processo_id, r.chave, r.versao, r.ato, r.usuario_id, u.nome AS usuario, r.estado, r.ciencia = 1 AS ciencia, r.recibo, r.mensagem, r.atualizado_em
	FROM viajud.renuncias_projudi r LEFT JOIN viajud.usuarios u ON u.id = r.usuario_id
	WHERE r.processo_id = ANY($1) ORDER BY r.id DESC`

// view is what shapes a case beyond its own row.
type view struct {
	systems   map[string]System
	courts    map[string]string
	confirmed []string
}

func (m *Manager) newView() view {
	v := view{systems: map[string]System{}, courts: map[string]string{}}
	for _, s := range m.knownSystems() {
		v.systems[s.ID] = s
	}
	_ = json.Unmarshal([]byte(m.config("juizos_eproc")), &v.courts)
	_ = json.Unmarshal([]byte(m.config("projudi_2g_atos_confirmados")), &v.confirmed)
	return v
}

func (m *Manager) waivers(ids []int64) (map[int64][]Waiver, error) {
	var rows []Waiver
	if err := m.db.Select(&rows, waiverQuery, pq.Array(ids)); err != nil {
		return nil, err
	}
	out := map[int64][]Waiver{}
	for _, w := range rows {
		out[w.CaseID] = append(out[w.CaseID], w)
	}
	return out, nil
}

// fill derives everything the screens show from the row and its waivers.
func (m *Manager) fill(c *Case, v view, history []Waiver) {
	c.data, c.result = parseObject(c.Data), parseObject(c.Result)
	notices := c.data.objects("intimacoes")
	c.Notices = notices
	if c.System == "projudi" && hasAppeal(notices) && len(v.confirmed) > 0 {
		c.Notices = make([]object, len(notices))
		for i, a := range notices {
			c.Notices[i] = a
			if a.str("origem_ato") == "recurso" && slices.Contains(v.confirmed, c.Number+":"+noticeKey(a)) {
				b := object{"grau": 2}
				for k, x := range a {
					if k != "grau" {
						b[k] = x
					}
				}
				c.Notices[i] = b
			}
		}
	}
	if c.Notices == nil {
		c.Notices = []object{}
	}
	secondLevel := v.systems[c.System].SecondLevel
	c.ListOnly = listOnly(c.System, c.data, secondLevel)
	c.ReadOnly = collectableAppeal(c.System, c.data)
	c.Cover = coverOf(c.System, c.data, v.courts)
	c.NewNotice = c.DoneSignature != nil && *c.DoneSignature != "" && *c.DoneSignature != c.Signature
	c.AnalysisIsLast = c.DoneSignature != nil && c.Signature != "" && *c.DoneSignature == c.Signature
	c.Collected = m.hasPackage(c.Folder)
	c.HasGuidance = strings.TrimSpace(c.Guidance) != ""
	c.Files = parseFiles(c.FilesJSON)
	c.WaiverReceipts, c.NoticeWaivers = []string{}, []NoticeWaiver{}
	if c.System == "projudi" {
		c.waiverSummary(notices, history)
	} else {
		w := eprocWaiver(c, secondLevel)
		c.EprocWaiver = &w
	}
	if len(c.result) > 0 {
		c.Summary = &Summary{
			Measure:          c.result.str("providencia"),
			Client:           c.result.str("cliente"),
			Draft:            c.result["gerar_peca"],
			DependsOnClient:  c.result["depende_do_cliente"],
			HasClientMessage: strings.TrimSpace(c.result.str("mensagem_cliente")) != "",
			HasSuggestedRule: strings.TrimSpace(c.result.str("regra_sugerida")) != "",
			Deadline:         c.result.obj("prazo").str("termo_final_estimado"),
		}
	}
	// On eproc a new version may close the deadline the filed one left open. Once there is work on it, its
	// state is what matters and the petition already filed stays in the history.
	if c.DeadlineOpen && isEproc(c.System) && (c.Status != statusConcluido || c.FiledVersion != nil && c.Version > *c.FiledVersion) {
		c.FilingState, c.FilingReceipt, c.FilingMessage = nil, nil, nil
	}
}

func parseFiles(raw []byte) []File {
	files := []File{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &files)
	}
	return files
}

// workFolder maps the folder the robot recorded to this process's data directory.
func (m *Manager) workFolder(folder *string) string {
	if folder == nil || *folder == "" {
		return ""
	}
	return filepath.Join(m.dataDir, dirWork, filepath.Base(*folder))
}

func (m *Manager) hasPackage(folder *string) bool {
	dir := m.workFolder(folder)
	if dir == "" {
		return false
	}
	st, err := os.Stat(filepath.Join(dir, packageText))
	return err == nil && !st.IsDir()
}

// queue lists the cases the court showed at the last reading, without what was already waived, or filed
// with no deadline left open.
func (m *Manager) queue(systems []string, v view) ([]*Case, error) {
	var rows []*Case
	if err := m.db.Select(&rows, caseQuery+` WHERE p.sistema = ANY($1) AND p.presente = 1 ORDER BY array_position($1, p.sistema), p.id`, pq.Array(systems)); err != nil {
		return nil, err
	}
	var ids []int64
	for _, c := range rows {
		if c.System == "projudi" {
			ids = append(ids, c.ID)
		}
	}
	waivers, err := m.waivers(ids)
	if err != nil {
		return nil, err
	}
	out := make([]*Case, 0, len(rows))
	for _, c := range rows {
		if c.FilingReceipt != nil && !c.DeadlineOpen || !dropWaived(c, waivers[c.ID]) {
			continue
		}
		m.fill(c, v, waivers[c.ID])
		out = append(out, c)
	}
	return out, nil
}

// dropWaived takes out of the case the notices whose deadline was waived. It reports false when none is left.
func dropWaived(c *Case, history []Waiver) bool {
	waived := map[string]bool{}
	for _, w := range history {
		if w.State == "cumprido" && w.Receipt != nil {
			waived[w.Key] = true
		}
	}
	if len(waived) == 0 {
		return true
	}
	data := parseObject(c.Data)
	notices := data.objects("intimacoes")
	left := make([]any, 0, len(notices))
	for _, a := range notices {
		if !waived[noticeKey(a)] {
			left = append(left, map[string]any(a))
		}
	}
	if len(left) == len(notices) {
		return true
	}
	if len(left) == 0 {
		return false
	}
	data["intimacoes"] = left
	c.Data, _ = json.Marshal(data)
	return true
}

// Queue is the list of one court, as shown on its screen.
type Queue struct {
	Items []*Case              `json:"itens"`
	Lists map[string]ListState `json:"listas"`
}

// GetQueue returns the notices of a court system and of the second-level sources shown with it.
func (m *Manager) GetQueue(ctx context.Context, system string) (Queue, error) {
	systems, _ := m.Systems(ctx)
	sources := []string{}
	for _, s := range systems {
		if s.ID == system || s.Group == system {
			sources = append(sources, s.ID)
		}
	}
	if !slices.Contains(sources, system) {
		return Queue{}, inputError("Sistema desconhecido.")
	}
	items, err := m.queue(sources, m.newView())
	if err != nil {
		return Queue{}, m.dbError("listing viajud cases", err)
	}
	lists, err := m.listStates(systems)
	if err != nil {
		return Queue{}, m.dbError("fetching viajud lists", err)
	}
	return Queue{Items: items, Lists: lists}, nil
}

func (m *Manager) loadCase(id int64) (*Case, error) {
	var c Case
	if err := m.db.Get(&c, caseQuery+` WHERE p.id = $1`, id); err != nil {
		if noRows(err) {
			return nil, notFoundError("Processo não encontrado.")
		}
		return nil, m.dbError("fetching viajud case", err)
	}
	return &c, nil
}

// Filing is a petition filed (or tried) through the app, or an eproc waiver.
type Filing struct {
	ID        int64          `db:"id" json:"id"`
	Signature string         `db:"assinatura" json:"assinatura"`
	Version   int            `db:"versao" json:"versao"`
	Type      *string        `db:"tipo" json:"tipo,omitempty"`
	Urgent    bool           `db:"urgente" json:"urgente"`
	Holder    *string        `db:"titular" json:"titular,omitempty"`
	Event     *string        `db:"evento" json:"evento,omitempty"`
	Deadlines types.JSONText `db:"prazos" json:"prazos,omitempty"`
	Documents types.JSONText `db:"documentos" json:"documentos,omitempty"`
	Waiver    bool           `db:"renuncia" json:"renuncia"`
	State     string         `db:"estado" json:"estado"`
	Seen      bool           `db:"ciencia" json:"ciencia"`
	Receipt   *string        `db:"recibo" json:"recibo"`
	Message   string         `db:"mensagem" json:"mensagem"`
	UpdatedAt time.Time      `db:"atualizado_em" json:"atualizado_em"`
	UserID    int            `db:"usuario_id" json:"usuario_id"`
	User      *string        `db:"usuario" json:"usuario"`
}

const (
	projudiFilingsQuery = `
		SELECT t.id, t.assinatura, t.versao, t.tipo, t.urgente = 1 AS urgente, t.titular, NULL AS evento, NULL AS prazos, NULL AS documentos,
			FALSE AS renuncia, t.estado, t.ciencia = 1 AS ciencia, t.recibo, t.mensagem, t.atualizado_em, t.usuario_id, u.nome AS usuario
		FROM viajud.protocolos_projudi t LEFT JOIN viajud.usuarios u ON u.id = t.usuario_id WHERE t.processo_id = $1 ORDER BY t.id DESC`
	eprocFilingsQuery = `
		SELECT t.id, t.assinatura, t.versao, NULL AS tipo, FALSE AS urgente, NULL AS titular, t.evento, t.prazos, t.documentos,
			t.renuncia = 1 AS renuncia, t.estado, t.ciencia = 1 AS ciencia, t.recibo, t.mensagem, t.atualizado_em, t.usuario_id, u.nome AS usuario
		FROM viajud.protocolos_eproc t LEFT JOIN viajud.usuarios u ON u.id = t.usuario_id WHERE t.processo_id = $1 ORDER BY t.id DESC`
)

// VersionFiling is the filing made with a version of the petition.
type VersionFiling struct {
	Receipt *string   `json:"recibo"`
	At      time.Time `json:"em"`
	System  string    `json:"sistema"`
}

// CaseVersion is one generation of the petition.
type CaseVersion struct {
	Version    int            `db:"versao" json:"versao"`
	Adjustment *string        `db:"adendo" json:"adendo"`
	CreatedAt  *time.Time     `db:"criado_em" json:"criado_em"`
	FilesJSON  types.JSONText `db:"arquivos" json:"-"`
	User       *string        `db:"usuario" json:"usuario"`
	Name       *string        `db:"nome" json:"nome"`
	Measure    string         `db:"providencia" json:"providencia"`
	Model      *string        `db:"modelo" json:"modelo"`
	NoDraft    bool           `db:"sem_peca" json:"sem_peca"`
	Files      []File         `json:"arquivos"`
	Filing     *VersionFiling `json:"protocolo"`
}

// Certificate is the shared certificate that signs Projudi filings.
type Certificate struct {
	Holder      string `db:"titular" json:"titular"`
	ValidUntil  string `db:"validade" json:"validade"`
	Fingerprint string `db:"digital" json:"digital"`
}

// Collection describes the collected case files.
type Collection struct {
	CollectedAt any      `json:"coletado_em"`
	Events      int      `json:"eventos"`
	Origin      string   `json:"origem"`
	Pages       any      `json:"paginas"`
	Documents   []object `json:"documentos"`
	Warnings    []any    `json:"avisos"`
}

// CaseDetail is a case with everything its page shows.
type CaseDetail struct {
	*Case
	GuidanceText  string            `json:"orientacao"`
	Analysis      object            `json:"resultado"`
	SignatureText string            `json:"assinatura"`
	Filings       []Filing          `json:"protocolos"`
	Waivers       []Waiver          `json:"renuncias"`
	Certificate   *Certificate      `json:"certificado"`
	DocumentTypes map[string]string `json:"tipos_documento"`
	Versions      []CaseVersion     `json:"versoes"`
	Collection    *Collection       `json:"coleta,omitempty"`
}

// Projudi document types used when the movement catalogue cannot be read, i.e. before the notice is opened.
var projudiTypes = map[string]string{
	"alvara":                 "PETIÇÃO - REQUERIMENTO DE ALVARÁ DE LEVANTAMENTO DE VALORES",
	"cancelamento_audiencia": "PETIÇÃO - SOLICITAÇÃO DE CANCELAMENTO DE AUDIÊNCIA",
	"manifestacao":           "PETIÇÃO - MANIFESTAÇÃO DA PARTE",
}

// GetCase returns a case with its analysis, versions, filings and collected files.
func (m *Manager) GetCase(id int64) (CaseDetail, error) {
	c, err := m.loadCase(id)
	if err != nil {
		return CaseDetail{}, err
	}
	d := CaseDetail{Case: c, GuidanceText: c.Guidance, SignatureText: c.Signature, Filings: []Filing{}, Waivers: []Waiver{}, Versions: []CaseVersion{}}
	var history []Waiver
	query, court := eprocFilingsQuery, "eproc"
	if c.System == "projudi" {
		all, err := m.waivers([]int64{id})
		if err != nil {
			return d, m.dbError("fetching viajud waivers", err)
		}
		if history = all[id]; history != nil {
			d.Waivers = history
		}
		query, court = projudiFilingsQuery, "Projudi"
		d.DocumentTypes = projudiTypes
		if d.Certificate, err = m.certificate(); err != nil {
			return d, err
		}
	}
	m.fill(c, m.newView(), history)
	d.Analysis = object{}
	for k, v := range c.result {
		if k != "_sessao" && k != "_contexto_sessao" {
			d.Analysis[k] = v
		}
	}
	if err := m.db.Select(&d.Filings, query, id); err != nil {
		return d, m.dbError("fetching viajud filings", err)
	}
	if err := m.db.Select(&d.Versions, `
		SELECT v.versao, v.adendo, v.criado_em, v.arquivos, u.nome AS usuario, v.resultado->>'nome_arquivo' AS nome,
			LEFT(COALESCE(v.resultado->>'providencia', ''), 400) AS providencia, v.resultado->>'modelo_utilizado' AS modelo,
			COALESCE(v.resultado->>'gerar_peca', '') = 'false' AS sem_peca
		FROM viajud.versoes v LEFT JOIN viajud.usuarios u ON u.id = v.usuario_id
		WHERE v.processo_id = $1 ORDER BY v.versao DESC`, id); err != nil {
		return d, m.dbError("fetching viajud versions", err)
	}
	for i := range d.Versions {
		v := &d.Versions[i]
		v.Files = parseFiles(v.FilesJSON)
		for _, f := range d.Filings {
			if f.State == "cumprido" && !f.Waiver && f.Version == v.Version {
				v.Filing = &VersionFiling{Receipt: f.Receipt, At: f.UpdatedAt, System: court}
				break
			}
		}
	}
	d.Collection = m.collection(c.Folder)
	return d, nil
}

func (m *Manager) certificate() (*Certificate, error) {
	var cert Certificate
	if err := m.db.Get(&cert, `SELECT titular, validade, digital FROM viajud.certificado_projudi WHERE id = 1`); err != nil {
		if noRows(err) {
			return nil, nil
		}
		return nil, m.dbError("fetching viajud certificate", err)
	}
	return &cert, nil
}

func (m *Manager) readPackage(folder *string) object {
	dir := m.workFolder(folder)
	if dir == "" {
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(dir, packageJSON))
	if err != nil {
		return nil
	}
	return parseObject(raw)
}

func (m *Manager) collection(folder *string) *Collection {
	p := m.readPackage(folder)
	if p == nil {
		return nil
	}
	c := &Collection{CollectedAt: p["coletado_em"], Events: len(p.list("eventos")), Origin: firstOf(p.str("origem"), "documentos"),
		Pages: p.obj("exportacao")["paginas"], Documents: []object{}, Warnings: p.list("avisos")}
	for _, d := range p.objects("documentos") {
		full, ok := d["integra"]
		if !ok {
			full = true
		}
		c.Documents = append(c.Documents, object{"ref": d["ref"], "rotulo": d["rotulo"], "data": d["data"], "motivo": d["motivo"],
			"sem_texto": d["sem_texto"], "ocr": d["ocr"], "integra": full, "arquivo": firstOf(d.str("arquivo"), d.str("txt"))})
	}
	if c.Warnings == nil {
		c.Warnings = []any{}
	}
	return c
}

// ListState is the state of a court list.
type ListState struct {
	Reading   bool            `json:"atualizando"`
	UpdatedAt *time.Time      `json:"atualizado_em"` // last complete reading
	TriedAt   *time.Time      `json:"tentativa_em"`
	Message   *string         `json:"mensagem"`
	Warnings  types.JSONText  `json:"avisos"`
	Total     int             `json:"total"`
	Queue     int             `json:"fila"`
	Browser   json.RawMessage `json:"navegador"`
	Auto      AutoReading     `json:"auto"`
}

type listRow struct {
	System    string         `db:"sistema"`
	UpdatedAt *time.Time     `db:"atualizado_em"`
	Message   *string        `db:"mensagem"`
	Warnings  types.JSONText `db:"avisos"`
	TriedAt   *time.Time     `db:"tentativa_em"`
	Failures  int            `db:"falhas"`
	Total     int            `db:"total"`
}

func (m *Manager) listRows() (map[string]listRow, error) {
	var rows []listRow
	if err := m.db.Select(&rows, `
		SELECT COALESCE(l.sistema, p.sistema) AS sistema, l.atualizado_em, l.mensagem, l.avisos, l.tentativa_em, COALESCE(l.falhas, 0) AS falhas, COALESCE(p.total, 0) AS total
		FROM viajud.listas l
		FULL JOIN (SELECT sistema, COUNT(*) AS total FROM viajud.processos WHERE presente = 1 GROUP BY sistema) p ON p.sistema = l.sistema`); err != nil {
		return nil, err
	}
	out := make(map[string]listRow, len(rows))
	for _, r := range rows {
		out[r.System] = r
	}
	return out, nil
}

func (m *Manager) listStates(systems []System) (map[string]ListState, error) {
	rows, err := m.listRows()
	if err != nil {
		return nil, err
	}
	plan := m.readingPlan()
	out := make(map[string]ListState, len(systems))
	for _, s := range systems {
		r := rows[s.ID]
		if len(r.Warnings) == 0 || r.Warnings.String() == "{}" {
			r.Warnings = types.JSONText("[]")
		}
		out[s.ID] = ListState{Reading: s.Reading, UpdatedAt: r.UpdatedAt, TriedAt: r.TriedAt, Message: r.Message, Warnings: r.Warnings, Total: r.Total,
			Queue: m.queues.waiting(s.ID), Browser: s.Browser, Auto: m.autoReading(plan, s, r)}
	}
	return out, nil
}

// lockCase reads the fields that decide who may act on a case, for a change in the same transaction.
func lockCase(tx *sqlx.Tx, id int64) (status string, owner *int, err error) {
	var row struct {
		Status string `db:"status"`
		Owner  *int   `db:"bloqueado_por"`
	}
	err = tx.Get(&row, `SELECT status, bloqueado_por FROM viajud.processos WHERE id = $1 FOR UPDATE`, id)
	if noRows(err) {
		err = notFoundError("Processo não encontrado.")
	}
	return row.Status, row.Owner, err
}
