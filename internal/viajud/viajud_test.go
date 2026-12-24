package viajud

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	wmodels "github.com/abhinavxd/libredesk/internal/ws/models"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/zerodha/logf"
)

const testToken = "segredo"

type fakeAI struct {
	mu      sync.Mutex
	answers []any
	runs    []ai.DocumentRun
	block   chan struct{}
}

func (f *fakeAI) RunDocument(ctx context.Context, in ai.DocumentRun) (ai.DocumentResult, error) {
	f.mu.Lock()
	f.runs = append(f.runs, in)
	var answer any
	if len(f.answers) > 0 {
		answer, f.answers = f.answers[0], f.answers[1:]
	}
	block := f.block
	f.mu.Unlock()
	if block != nil {
		select {
		case <-block:
		case <-ctx.Done():
			return ai.DocumentResult{}, ctx.Err()
		}
	}
	if err, ok := answer.(error); ok {
		return ai.DocumentResult{Model: in.Model}, err
	}
	b, _ := json.Marshal(answer)
	return ai.DocumentResult{Output: b, Model: in.Model}, nil
}

func (f *fakeAI) ProviderError(err error) error { return err }
func (f *fakeAI) UsesClaude() bool              { return true }
func (f *fakeAI) CompletionReady() bool         { return true }
func (f *fakeAI) VisionEnabled() bool           { return false }
func (f *fakeAI) FetchPage(context.Context, string) (string, error) {
	return "", errors.New("sem rede")
}

func (f *fakeAI) calls() []ai.DocumentRun {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]ai.DocumentRun(nil), f.runs...)
}

type fakeNotifier struct {
	mu   sync.Mutex
	sent []nmodels.Notification
}

func (f *fakeNotifier) Send(n nmodels.Notification) ([]nmodels.DeliveryResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, n)
	return nil, nil
}

func (f *fakeNotifier) all() []nmodels.Notification {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]nmodels.Notification(nil), f.sent...)
}

type fakeHub struct {
	mu   sync.Mutex
	sent []wmodels.BroadcastMessage
}

func (f *fakeHub) BroadcastMessage(m wmodels.BroadcastMessage) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, m)
}

// testDSN is the address of the database testutil created, for the listener's own connection.
func testDSN(t *testing.T, db *sqlx.DB) string {
	t.Helper()
	raw := cmp.Or(os.Getenv("LIBREDESK_TEST_DB_DSN"), "postgres://libredesk:libredesk@127.0.0.1:5433/libredesk?sslmode=disable")
	u, err := url.Parse(raw)
	require.NoError(t, err)
	var name string
	require.NoError(t, db.Get(&name, `SELECT current_database()`))
	u.Path = "/" + name
	return u.String()
}

type env struct {
	*Manager
	ai       *fakeAI
	notifier *fakeNotifier
	hub      *fakeHub
	robot    *http.ServeMux
	user     int
	other    int
}

func newEnv(t *testing.T, name string) *env {
	t.Helper()
	db := testutil.NewDB(t, "viajud_"+name)
	e := &env{ai: &fakeAI{}, notifier: &fakeNotifier{}, hub: &fakeHub{}, robot: http.NewServeMux()}
	e.robot.HandleFunc("GET /api/robo/estado", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"sistemas": {
			"projudi": {"nome": "Projudi (TJPR)", "tribunal": "TJPR", "software": "projudi", "configurado": true, "suspenso": null},
			"eproc": {"nome": "eproc (TJPR)", "tribunal": "TJPR", "software": "eproc", "configurado": true, "suspenso": null},
			"eproc_tjsc": {"nome": "eproc (TJSC)", "tribunal": "TJSC", "software": "eproc", "configurado": false, "suspenso": null}}}`))
	})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, testToken, r.Header.Get("X-Robo-Token"))
		e.robot.ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)
	dsn := testDSN(t, db)
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: db, Lo: &lo, AI: e.ai, Notifier: e.notifier, Hub: e.hub, DSN: dsn, DataDir: t.TempDir(), RobotURL: srv.URL, RobotToken: testToken})
	require.NoError(t, err)
	e.Manager = m
	add := func(name, role string) int {
		var id int
		require.NoError(t, db.Get(&id, `INSERT INTO users (email, first_name, last_name, type, enabled) VALUES ($1, $2, 'Teste', 'agent', TRUE) RETURNING id`, name+"@example.com", name))
		db.MustExec(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, id, role)
		return id
	}
	e.user, e.other = add("Ana", "Admin"), add("Bruno", "Agent")
	return e
}

const testNumber = "0001234-56.2024.8.16.0021"

func (e *env) addCase(t *testing.T, system, number string) int64 {
	t.Helper()
	data := `{"url": "", "intimacoes": [{"evento": "Despacho (15 dias úteis)", "data_envio": "01/12/2026", "parte_juizo": "Fulano", "situacao": "cumprimento", "final_prazo": "20/12/2099", "linhas": ["Fulano", "1ª Vara Cível"]}]}`
	var id int64
	require.NoError(t, e.db.Get(&id, `INSERT INTO viajud.processos (sistema, numero, dados, assinatura, visto_em, atualizado_em) VALUES ($1, $2, $3, 'aaaa', now(), now()) RETURNING id`, system, number, data))
	return id
}

func (e *env) addPackage(t *testing.T, id int64) {
	t.Helper()
	dir := filepath.Join(e.dataDir, dirWork, "caso")
	require.NoError(t, os.MkdirAll(filepath.Join(dir, packageDocs), 0o755))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageText), []byte("# Pacote do processo\n\n## Capa e dados do processo\nx\n\n## Documentos coletados (íntegra)\nDespacho: junte-se procuração."), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageJSON), []byte(`{"origem": "exportacao", "cabecalho": "Exequente:\nCondomínio Azul\nExecutado:\nFulano de Tal", "eventos": [{"seq": 2, "descricao": "Despacho", "data": "01/12/2026"}],
		"documentos": [{"ref": "mov. 2.1", "rotulo": "Despacho", "arquivo": "01 despacho.pdf", "txt": "01 despacho.txt", "integra": true}]}`), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageDocs, "01 despacho.txt"), []byte("Intime-se o exequente para juntar a procuração específica."), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageDocs, "01 despacho.pdf"), []byte("%PDF-1.4"), 0o644))
	// The robot may see the data directory under another path.
	e.db.MustExec(`UPDATE viajud.processos SET pasta = '/var/lib/robo/trabalho/caso' WHERE id = $1`, id)
}

func (e *env) serveAnalysis(t *testing.T, generate func(object) generated) {
	t.Helper()
	e.robot.HandleFunc("GET /api/robo/processos/{id}/assinatura", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"assinatura": "aaaa"}`)) })
	e.robot.HandleFunc("POST /api/robo/gerar", func(w http.ResponseWriter, r *http.Request) {
		var in object
		assert.NoError(t, json.NewDecoder(r.Body).Decode(&in))
		_ = json.NewEncoder(w).Encode(generate(in))
	})
}

func okGenerator(in object) generated {
	kind := in.str("tipo")
	return generated{Files: []File{{Type: kind + "_pdf", Label: "PDF", Name: in.str("nome") + ".pdf", Path: "2026-12-22/" + in.str("nome") + ".pdf"},
		{Type: kind + "_docx", Label: "DOCX", Name: in.str("nome") + ".docx", Path: "2026-12-22/" + in.str("nome") + ".docx"}}}
}

func (e *env) start(t *testing.T) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); e.runQueues(ctx) }()
	t.Cleanup(func() { cancel(); <-done })
}

func (e *env) waitStatus(t *testing.T, id int64, status string) *Case {
	t.Helper()
	var c *Case
	require.Eventually(t, func() bool {
		var err error
		c, err = e.loadCase(id)
		return err == nil && c.Status == status
	}, 10*time.Second, 20*time.Millisecond, "waiting for status %s", status)
	return c
}

func goodAnswer() object {
	return object{"numero": testNumber, "ato_pendente": "mov. 2", "providencia": "Juntada de procuração", "justificativa": "x", "gerar_peca": true, "prazo": object{},
		"nome_arquivo": "Petição " + testNumber + " Fulano", "observacoes": "texto solto", "cliente": "Condomínio Azul",
		"peca": "@ENDERECAMENTO: Ao Juízo\n@AUTOS: " + testNumber + "\nRequer a juntada da procuração.\n\nTermos em que, pede deferimento."}
}

// The robot and the app store the same key for a notice; a difference would hide or repeat a waiver.
func TestNoticeKeyMatchesRobot(t *testing.T) {
	raw, err := os.ReadFile("testdata/chaves.json")
	require.NoError(t, err)
	var cases []struct {
		Notice object `json:"ato"`
		Title  string `json:"rubrica"`
		Key    string `json:"chave"`
	}
	require.NoError(t, json.Unmarshal(raw, &cases))
	require.NotEmpty(t, cases)
	for _, c := range cases {
		assert.Equal(t, c.Title, eventTitle(c.Notice.str("evento")), "%q", c.Notice.str("evento"))
		assert.Equal(t, c.Key, noticeKey(c.Notice), "%v", c.Notice)
	}
}

func TestDraftFromCollectedCase(t *testing.T) {
	e := newEnv(t, "draft")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	refused := false
	var texts []string
	e.serveAnalysis(t, func(in object) generated {
		texts = append(texts, in.str("texto"))
		if !refused {
			refused = true
			return generated{Code: generatorRefused, Error: "falta o @TITULO"}
		}
		return okGenerator(in)
	})
	e.ai.answers = []any{goodAnswer(), goodAnswer()}
	e.start(t)

	guidance := "juntar procuração"
	out, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeAnalyze, Guidance: &guidance}, User{ID: e.user})
	require.NoError(t, err)
	assert.Equal(t, []string{testNumber}, out.Queued)
	e.waitStatus(t, id, statusConcluido)

	runs := e.ai.calls()
	require.Len(t, runs, 2, "the generator's refusal goes back to the AI once")
	assert.Contains(t, runs[0].Prompt, "## ORIENTAÇÃO DO USUÁRIO (prevalece)\n\njuntar procuração")
	assert.Contains(t, runs[0].System, "FRUTUOSO & LUCONI")
	assert.Equal(t, "claude-sonnet-5-5", runs[0].Model)
	assert.Contains(t, runs[1].Prompt, "falta o @TITULO")
	assert.Equal(t, "claude-opus-5-5", runs[1].Model, "a correction goes up one level")
	assert.NotContains(t, texts[1], "Termos em que", "the generator writes the closing")
	assert.Contains(t, texts[1], "@DATA: ")

	d, err := e.GetCase(id)
	require.NoError(t, err)
	assert.Equal(t, 1, d.Version)
	assert.True(t, d.AnalysisIsLast)
	require.Len(t, d.Versions, 1)
	assert.Equal(t, "Ana Teste", *d.Versions[0].User)
	assert.Equal(t, []any{"texto solto"}, d.Analysis["observacoes"])
	require.Len(t, d.Files, 3)
	rep, err := e.GetFile(d.Files[2].Path)
	require.NoError(t, err)
	body, err := os.ReadFile(rep.Path)
	require.NoError(t, err)
	assert.Contains(t, string(body), "**Juntada de procuração**")
	assert.Equal(t, 1, d.Collection.Events)
	assert.True(t, d.CanWaive)
	assert.Equal(t, "Fulano", d.Cover.Party)

	use, err := e.GetUse(30)
	require.NoError(t, err)
	assert.Equal(t, 2, use.Calls)
}

func TestCalculationGoesIntoThePetition(t *testing.T) {
	e := newEnv(t, "calc")
	for _, s := range []string{"ipca15", "selic", "taxa_legal"} {
		for y := 2024; y <= 2026; y++ {
			for mo := 1; mo <= 12; mo++ {
				e.db.MustExec(`INSERT INTO viajud.indices (serie, competencia, valor, fonte) VALUES ($1, $2, '0.5', 'teste')`, s, time.Date(y, time.Month(mo), 1, 0, 0, 0, 0, time.UTC).Format("2006-01"))
			}
		}
	}
	id := e.addCase(t, "eproc", testNumber)
	e.addPackage(t, id)
	texts := map[string]string{}
	e.serveAnalysis(t, func(in object) generated { texts[in.str("tipo")] = in.str("texto"); return okGenerator(in) })
	a := goodAnswer()
	a["peca"] = a.str("peca") + "\nValor: {{TOTAL_CALCULO}}."
	a["calculo"] = object{"necessario": true, "criterio": "correcao", "data_calculo": "01/11/2026", "parcelas": []any{object{"descricao": "Cota", "valor": 100, "data": "01/10/2026"}}}
	bad := goodAnswer()
	bad["peca"] = a["peca"]
	e.ai.answers = []any{bad, a}
	e.start(t)
	_, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeAnalyze}, User{ID: e.user})
	require.NoError(t, err)
	c := e.waitStatus(t, id, statusConcluido)
	assert.Contains(t, e.ai.calls()[1].Prompt, "marcadores sem valor: {{TOTAL_CALCULO}}")
	assert.Contains(t, texts["peca"], "Valor: R$ 100,")
	assert.Contains(t, texts["calculo"], "@DATA: ")
	assert.True(t, parseObject(c.Result).boolean("_demonstrativo_separado"))
}

func TestTriageWithoutPetition(t *testing.T) {
	e := newEnv(t, "triage")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	e.serveAnalysis(t, okGenerator)
	e.ai.answers = []any{object{"gerar_peca": false, "peca": "", "situacao_sem_peca": "mera_ciencia", "motivo_sem_peca": "Ciência da redesignação da audiência.", "providencia": "Nenhuma petição"}}
	e.start(t)
	_, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeAnalyze}, User{ID: e.user})
	require.NoError(t, err)
	c := e.waitStatus(t, id, statusSemPeca)
	assert.Equal(t, "Ciência da redesignação da audiência.", c.Message)
}

func TestCollectionThenAnalysis(t *testing.T) {
	e := newEnv(t, "collect")
	id := e.addCase(t, "projudi", testNumber)
	e.serveAnalysis(t, okGenerator)
	var modes []string
	e.robot.HandleFunc("POST /api/robo/processos/{id}/coletar", func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, strconv.Itoa(e.user), r.Header.Get("X-Usuario-Id"))
		var in object
		assert.NoError(t, json.NewDecoder(r.Body).Decode(&in))
		modes = append(modes, in.str("modo"))
		e.addPackage(t, id)
		_, _ = w.Write([]byte(`{"ok": true, "documentos": 3, "arquivos": [{"tipo": "pacote", "nome": "p.md", "caminho": "x/p.md"}], "assinatura": "aaaa"}`))
	})
	e.ai.answers = []any{goodAnswer()}
	e.start(t)
	_, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeCollect}, User{ID: e.user})
	require.NoError(t, err)
	c := e.waitStatus(t, id, statusColetado)
	assert.Equal(t, "3 documento(s) coletado(s); sem análise.", c.Message)
	assert.Len(t, parseFiles(c.FilesJSON), 1)
	assert.Empty(t, e.ai.calls())

	_, err = e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeDraft}, User{ID: e.user})
	require.NoError(t, err)
	e.waitStatus(t, id, statusConcluido)
	assert.Equal(t, []string{modeCollect, modeDraft}, modes)
}

// A line break in a description would let it write generator commands in the statement.
func TestCalculationTextsStayOnOneLine(t *testing.T) {
	spec := oneLine(map[string]any{"credor": "Azul\n@TITULO: X", "parcelas": []any{map[string]any{"descricao": "a\r\nb", "valor": 1}}}).(map[string]any)
	assert.Equal(t, "Azul @TITULO: X", spec["credor"])
	assert.Equal(t, "a b", spec["parcelas"].([]any)[0].(map[string]any)["descricao"])
}

func TestRobotFailureReachesThePerson(t *testing.T) {
	e := newEnv(t, "robotfail")
	id := e.addCase(t, "projudi", testNumber)
	e.robot.HandleFunc("POST /api/robo/processos/{id}/coletar", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"detail": "O login foi recusado pelo Projudi."}`))
	})
	e.start(t)
	_, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeDraft}, User{ID: e.user})
	require.NoError(t, err)
	assert.Equal(t, "O login foi recusado pelo Projudi.", e.waitStatus(t, id, statusErro).Message)
}

func TestCancelDuringAnalysis(t *testing.T) {
	e := newEnv(t, "cancel")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	e.serveAnalysis(t, okGenerator)
	e.ai.block = make(chan struct{})
	e.start(t)
	_, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeAnalyze}, User{ID: e.user})
	require.NoError(t, err)
	require.Eventually(t, func() bool { return len(e.ai.calls()) == 1 }, 5*time.Second, 10*time.Millisecond)
	require.NoError(t, e.Cancel(id, User{ID: e.user}))
	c := e.waitStatus(t, id, statusCancelado)
	assert.Zero(t, c.Version)
	require.Eventually(t, func() bool { return e.queues.current(id) == nil }, 5*time.Second, 10*time.Millisecond)
}

func TestCaseLock(t *testing.T) {
	e := newEnv(t, "lock")
	id := e.addCase(t, "projudi", testNumber)
	ana, bruno, boss := User{ID: e.user}, User{ID: e.other}, User{ID: e.other, Manager: true}
	require.NoError(t, e.Take(id, ana, nil))
	require.Error(t, e.Take(id, bruno, nil))
	require.Error(t, e.SetGuidance(id, bruno, "x"))
	out, err := e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeDraft}, bruno)
	require.NoError(t, err)
	require.Len(t, out.Locked, 1)
	assert.Equal(t, "Ana Teste", out.Locked[0].By)
	var nobody *int
	require.Error(t, e.Release(id, boss, &nobody), "the screen was showing another owner")
	require.NoError(t, e.Release(id, boss, nil))
	require.NoError(t, e.Take(id, bruno, nil))

	e.db.MustExec(`UPDATE viajud.processos SET status = 'protocolando' WHERE id = $1`, id)
	require.Error(t, e.Cancel(id, bruno), "a filing may already be in court")
	require.Error(t, e.Release(id, boss, nil))
	out, err = e.Process(ProcessRequest{IDs: []int64{id}, Mode: modeDraft}, bruno)
	require.NoError(t, err)
	assert.Len(t, out.Ignored, 1)
	e.recoverInterrupted()
	c, err := e.loadCase(id)
	require.NoError(t, err)
	assert.Equal(t, statusProtocolando, c.Status, "only the robot ends a filing")
}

func TestQueueHidesWhatWasFiled(t *testing.T) {
	e := newEnv(t, "queue")
	filed, waived, open := e.addCase(t, "projudi", "1"), e.addCase(t, "projudi", "2"), e.addCase(t, "projudi", "3")
	e.db.MustExec(`UPDATE viajud.processos SET status = 'concluido', versao = 1, assinatura_gerada = 'aaaa'`)
	e.db.MustExec(`INSERT INTO viajud.protocolos_projudi (processo_id, assinatura, versao, usuario_id, titular, digital, tipo, estado, recibo, mensagem, atualizado_em)
		VALUES ($1, 'aaaa', 1, $2, 't', 'd', 'manifestacao', 'cumprido', '123', 'ok', now())`, filed, e.user)
	c, err := e.loadCase(waived)
	require.NoError(t, err)
	key := noticeKey(parseObject(c.Data).objects("intimacoes")[0])
	e.db.MustExec(`INSERT INTO viajud.renuncias_projudi (processo_id, chave, assinatura, versao, ato, usuario_id, estado, recibo, mensagem, atualizado_em)
		VALUES ($1, $2, 'aaaa', 1, '{}', $3, 'cumprido', '456', 'ok', now())`, waived, key, e.user)
	q, err := e.GetQueue(t.Context(), "projudi")
	require.NoError(t, err)
	require.Len(t, q.Items, 1)
	assert.Equal(t, open, q.Items[0].ID)
	assert.True(t, q.Items[0].CanWaive)
	assert.Equal(t, 3, q.Lists["projudi"].Total)
	assert.Equal(t, "sem_cadastro", q.Lists["eproc_tjsc"].Auto.Reason)
	_, err = e.GetQueue(t.Context(), "outro")
	require.Error(t, err)

	h, err := e.GetHome(t.Context(), User{ID: e.user, Manager: true})
	require.NoError(t, err)
	assert.Equal(t, 2, h.Completed.Today)
	assert.Equal(t, 1, h.Completed.Series[seriesDays-1].Petitions)
	assert.Equal(t, 1, h.Completed.Series[seriesDays-1].Waivers)
	assert.Equal(t, 2, h.Completed.Mine.Month)
	assert.Equal(t, 1, h.Pending["prontas"].Total)
	assert.Equal(t, map[string]int{"projudi": 1}, h.Pending["todas"].BySystem)
	require.Len(t, h.Completed.Team, 1, "only who can use Viajud")
	raw, err := json.Marshal(h.Pending["erro"])
	require.NoError(t, err)
	assert.JSONEq(t, `{"total": 0, "por_sistema": {}}`, string(raw))
}

func TestNewNoticesNotifyOnce(t *testing.T) {
	e := newEnv(t, "notify")
	id := e.addCase(t, "projudi", testNumber)
	_, up := e.Systems(t.Context())
	require.True(t, up)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go e.listen(ctx)
	time.Sleep(300 * time.Millisecond)
	e.db.MustExec(`INSERT INTO viajud.intimacoes_recebidas (processo_id, sistema, chave, inicial, prazo, recebida_em) VALUES
		($1, 'projudi', 'a', 1, '', now()), ($1, 'projudi', 'b', 0, '20/12/2099', now()), ($1, 'projudi', 'c', 0, '10/12/2099', now())`, id)
	e.db.MustExec(`INSERT INTO viajud.listas (sistema, atualizado_em) VALUES ('projudi', now())`)
	require.Eventually(t, func() bool { return len(e.notifier.all()) == 1 }, 5*time.Second, 20*time.Millisecond)
	n := e.notifier.all()[0]
	assert.Equal(t, "2 novas intimações", n.Title)
	assert.Equal(t, "Projudi (TJPR) · prazo mais próximo em 10/12/2099", n.Body.String)
	assert.NotContains(t, n.Title+n.Body.String, testNumber)
	require.Len(t, n.Recipients, 1, "only agents who can read Viajud")
	assert.Equal(t, e.user, n.Recipients[0].UserID)
	e.db.MustExec(`UPDATE viajud.listas SET atualizado_em = now()`)
	time.Sleep(time.Second)
	assert.Len(t, e.notifier.all(), 1)
}

func TestSearchCases(t *testing.T) {
	e := newEnv(t, "search")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	e.addCase(t, "eproc", "5009999-11.2025.8.16.0001")
	for query, want := range map[string]int{"": 2, "0001234-56": 1, "00012345620248160021": 1, "procuracao especif": 1, "condominio AZUL": 1, "inexistente": 0, "'; drop": 0} {
		p, err := e.ListCases(query, "todos", 1)
		require.NoError(t, err, query)
		assert.Equal(t, want, p.Total, "query %q", query)
		assert.Len(t, p.Cases, want, "query %q", query)
	}
	p, err := e.ListCases("azul", "na_lista", 9)
	require.NoError(t, err)
	require.Len(t, p.Cases, 1)
	assert.Equal(t, "Condomínio Azul", p.Cases[0].Plaintiff)
	assert.Equal(t, "Fulano de Tal", p.Cases[0].Defendant)
	assert.Equal(t, "Despacho", p.Cases[0].LastEvent)
	assert.Equal(t, 1, p.Page)
}

// The robot used to keep videos filed in a case as if they were text, and Postgres refuses their NUL bytes.
func TestSearchCasesWithVideo(t *testing.T) {
	e := newEnv(t, "search_video")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	dir := filepath.Join(e.dataDir, dirWork, "caso")
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageJSON), []byte(`{"cabecalho": "Exequente:\nCondomínio Azul", "documentos": [
		{"ref": "mov. 1.4", "rotulo": "Filmagem", "txt": "02 video.txt"}, {"ref": "mov. 2.1", "rotulo": "Despacho", "txt": "01 despacho.txt"}, {"ref": "mov. 3.1", "rotulo": "Certidão", "txt": "03 certidao.txt"}]}`), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageDocs, "02 video.txt"), []byte("\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41 palavraperdida"), 0o644))
	require.NoError(t, os.WriteFile(filepath.Join(dir, packageDocs, "03 certidao.txt"), []byte("Certifico o decurso\x00 do prazo."), 0o644))
	for query, want := range map[string]int{"azul": 1, "filmagem": 1, "procuracao": 1, "decurso": 1, "palavraperdida": 0} {
		p, err := e.ListCases(query, "todos", 1)
		require.NoError(t, err, query)
		assert.Equal(t, want, p.Total, "query %q", query)
	}

	_, err := readDocument(dir, "02 video.txt", 0)
	require.ErrorContains(t, err, "sem texto")
	text, err := readDocument(dir, "03 certidao.txt", 0)
	require.NoError(t, err)
	assert.Equal(t, "Certifico o decurso do prazo.", text)
}

func TestFilesStayInsideTheDataDirectory(t *testing.T) {
	e := newEnv(t, "files")
	id := e.addCase(t, "projudi", testNumber)
	e.addPackage(t, id)
	secret := filepath.Join(e.dataDir, "segredo.txt")
	require.NoError(t, os.WriteFile(secret, []byte("x"), 0o600))
	require.NoError(t, os.Symlink(secret, filepath.Join(e.dataDir, dirOutput, "atalho.txt")))
	for _, p := range []string{"", "../segredo.txt", secret, "atalho.txt", "a/../../segredo.txt", "."} {
		_, err := e.GetFile(p)
		assert.Error(t, err, p)
	}
	f, err := e.GetDocument(id, "01 despacho.pdf")
	require.NoError(t, err)
	assert.Equal(t, "application/pdf", f.ContentType)
	for _, n := range []string{"", "../pacote.json", "01 despacho.txt", "outro.pdf"} {
		_, err := e.GetDocument(id, n)
		assert.Error(t, err, n)
	}
	text, err := readDocument(e.workFolder(new("x/caso")), "documentos/01 despacho.txt", 0)
	require.NoError(t, err)
	assert.Contains(t, text, "procuração")
	_, err = readDocument(e.workFolder(new("x/caso")), "../../../segredo.txt", 0)
	require.Error(t, err)

	_, err = e.writeOutput("", "Peça: teste", ".md", "1")
	require.NoError(t, err)
	second, err := e.writeOutput("", "Peça: teste", ".md", "2")
	require.NoError(t, err)
	assert.Equal(t, "Peça teste (2).md", second.Name)
	files, _ := json.Marshal([]File{second, {Name: "fora.pdf", Path: "../segredo.txt"}})
	e.db.MustExec(`UPDATE viajud.processos SET arquivos = $2 WHERE id = $1`, id, string(files))
	path, name, err := e.Zip([]int64{id}, false)
	require.NoError(t, err)
	defer os.Remove(path)
	assert.True(t, strings.HasSuffix(name, ".zip"))
	_, _, err = e.Zip([]int64{id}, true)
	require.Error(t, err)
}

func TestCreateRules(t *testing.T) {
	e := newEnv(t, "rules")
	e.db.MustExec(`INSERT INTO viajud.regras (texto, escopo, criado_em) VALUES ('Regra antiga.', 'Geral', now())`)
	e.ai.answers = []any{object{"regras": []any{object{"texto": "  Pedir  sempre o alvará. ", "escopo": "Recursos"}, object{"texto": "x"}}, "substituidas": []any{1, 99, "a"}, "resumo": "Feito."}}
	out, err := e.CreateRules(t.Context(), "peça alvará {{regras}}", e.user, "origem", "")
	require.NoError(t, err)
	require.Len(t, out.Rules, 1)
	assert.Equal(t, "Pedir sempre o alvará.", out.Rules[0].Text)
	assert.Equal(t, []int64{1}, out.Replaced)
	assert.Contains(t, e.ai.calls()[0].Prompt, "peça alvará {{regras}}", "text typed by people is not a template")
	text, err := e.activeRules()
	require.NoError(t, err)
	assert.NotContains(t, text, "Regra antiga")
	off := false
	require.NoError(t, e.UpdateRule(out.Rules[0].ID, nil, &off))
	text, err = e.activeRules()
	require.NoError(t, err)
	assert.Empty(t, text)
	require.Error(t, e.UpdateRule(999, nil, &off))
}

func TestOptions(t *testing.T) {
	e := newEnv(t, "options")
	require.NoError(t, e.UpdateOptions(map[string]any{"lista_auto_min": 45.0, "ocr_ativo": "0", "desconhecida": "x"}))
	assert.Equal(t, 45, e.configInt("lista_auto_min"))
	assert.Equal(t, "0", e.Options()["ocr_ativo"])
	assert.NotContains(t, e.Options(), "desconhecida")
	for k, v := range map[string]string{"lista_auto_min": "5", "lista_auto_inicio": "25:00", "coleta_modo": "x", "max_docs": "4"} {
		require.Error(t, e.UpdateOptions(map[string]any{k: v}), k)
	}
}
