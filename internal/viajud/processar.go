package viajud

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"
)

// What a person can ask for a case.
const (
	modeDraft   = "gerar"
	modeCollect = "coletar"
	modeAnalyze = "analisar"
	modeAdjust  = "ajustar"
)

const maxGuidance = 4000

// errStopped means the job was cancelled or replaced by a newer request for the same case.
var errStopped = errors.New("viajud job stopped")

// userFacing is an error whose text was written for the person who asked.
type userFacing struct{ msg string }

func (e userFacing) Error() string { return e.msg }

type job struct {
	id         int64
	caseID     int64
	system     string
	mode       string
	userID     int
	adjustment string
	saveRule   bool
	ctx        context.Context
	cancel     context.CancelFunc
}

// queues holds the pending work: one line per court, whose browser does one thing at a time, and one for the analyses.
// It lives in memory: what was pending when the app stops is marked as interrupted at the next start.
type queues struct {
	mu       sync.Mutex
	next     int64
	jobs     map[int64]*job // the valid job of each case
	collect  map[string][]*job
	analyze  []*job
	running  map[string]bool
	held     []string // courts whose list is read before the next collection
	analyses int
	wake     chan struct{}
}

func newQueues() *queues {
	return &queues{jobs: map[int64]*job{}, collect: map[string][]*job{}, running: map[string]bool{}, wake: make(chan struct{}, 1)}
}

func (q *queues) signal() {
	select {
	case q.wake <- struct{}{}:
	default:
	}
}

func (q *queues) add(j *job) {
	q.mu.Lock()
	q.next++
	j.id = q.next
	j.ctx, j.cancel = context.WithCancel(context.Background())
	if old := q.jobs[j.caseID]; old != nil {
		old.cancel()
	}
	q.jobs[j.caseID] = j
	if j.mode == modeAnalyze || j.mode == modeAdjust {
		q.analyze = append(q.analyze, j)
	} else {
		q.collect[j.system] = append(q.collect[j.system], j)
	}
	q.mu.Unlock()
	q.signal()
}

// toAnalysis moves a collected case to the analysis line.
func (q *queues) toAnalysis(j *job) {
	q.mu.Lock()
	q.analyze = append(q.analyze, j)
	q.mu.Unlock()
	q.signal()
}

func (q *queues) current(caseID int64) *job {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.jobs[caseID]
}

// done forgets the job, unless a newer one took its place.
func (q *queues) done(j *job) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.jobs[j.caseID] == j {
		delete(q.jobs, j.caseID)
	}
	j.cancel()
}

func (q *queues) waiting(system string) int {
	q.mu.Lock()
	defer q.mu.Unlock()
	return len(q.collect[system])
}

// collecting reports whether the case files of a court are being read now.
func (q *queues) collecting(system string) bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.running[system]
}

// hold replaces the courts whose next collection waits for their list to be read.
func (q *queues) hold(systems []string) {
	q.mu.Lock()
	changed := !slices.Equal(q.held, systems)
	q.held = slices.Clone(systems)
	q.mu.Unlock()
	if changed {
		q.signal()
	}
}

// take returns the jobs that may start now: one per idle court and analyses up to the limit.
func (q *queues) take(maxAnalyses int) (collect, analyze []*job) {
	q.mu.Lock()
	defer q.mu.Unlock()
	for system, line := range q.collect {
		if len(line) > 0 && !q.running[system] && !slices.Contains(q.held, system) {
			q.running[system] = true
			q.collect[system] = line[1:]
			collect = append(collect, line[0])
		}
	}
	for len(q.analyze) > 0 && q.analyses < maxAnalyses {
		q.analyses++
		analyze = append(analyze, q.analyze[0])
		q.analyze = q.analyze[1:]
	}
	return collect, analyze
}

func (q *queues) release(system string) {
	q.mu.Lock()
	if system == "" {
		q.analyses--
	} else {
		q.running[system] = false
	}
	q.mu.Unlock()
	q.signal()
}

// runQueues starts jobs as their turn comes and waits for them to stop when ctx is done.
func (m *Manager) runQueues(ctx context.Context) {
	var wg sync.WaitGroup
	defer wg.Wait()
	start := func(j *job, line string, f func(context.Context, *job) error) {
		wg.Go(func() {
			defer m.reading.poke() // the court's list may be waiting for this
			defer m.queues.release(line)
			jctx, cancel := context.WithCancel(ctx)
			defer cancel()
			defer context.AfterFunc(j.ctx, cancel)()
			m.finish(j, f(jctx, j))
		})
	}
	for {
		collect, analyze := m.queues.take(m.configInt("analises_simultaneas"))
		for _, j := range collect {
			start(j, j.system, m.collect)
		}
		for _, j := range analyze {
			start(j, "", m.analyze)
		}
		select {
		case <-ctx.Done():
			return
		case <-m.queues.wake:
		}
	}
}

// finish records how a job ended. A replaced job says nothing: the new one answers for the case.
func (m *Manager) finish(j *job, err error) {
	if err == nil {
		return
	}
	if m.queues.current(j.caseID) != j {
		return
	}
	defer m.queues.done(j)
	if j.ctx.Err() != nil || errors.Is(err, errStopped) {
		m.setStatus(j.caseID, statusCancelado, "Cancelado.")
		return
	}
	m.lo.Error("viajud job failed", "case_id", j.caseID, "mode", j.mode, "error", err)
	m.setStatus(j.caseID, statusErro, m.friendly(err))
}

// friendly is the error as the person who asked should read it.
func (m *Manager) friendly(err error) string {
	if e, ok := errors.AsType[userFacing](err); ok {
		return e.msg
	}
	if e, ok := errors.AsType[*RobotError](err); ok {
		return e.Detail
	}
	if errors.Is(err, errRobotDown) {
		return robotUnavailable
	}
	return "Falha inesperada no servidor. Tente de novo; se repetir, avise o administrador."
}

func (m *Manager) setStatus(caseID int64, status, message string) {
	if _, err := m.db.Exec(`UPDATE viajud.processos SET status = $2, mensagem = $3, atualizado_em = now() WHERE id = $1`, caseID, status, clip(message, 600)); err != nil {
		m.lo.Error("error updating viajud case status", "case_id", caseID, "status", status, "error", err)
	}
}

// stage moves a running analysis on. It never touches a case that was cancelled and asked for again meanwhile.
func (m *Manager) stage(caseID int64, status, message string) {
	if _, err := m.db.Exec(`UPDATE viajud.processos SET status = $2, mensagem = $3, atualizado_em = now()
		WHERE id = $1 AND status IN ('analisando', 'calculando', 'corrigindo', 'gerando')`, caseID, status, message); err != nil {
		m.lo.Error("error updating viajud case stage", "case_id", caseID, "status", status, "error", err)
	}
}

// begin takes the case from the line to a stage. It does not start a job that was cancelled meanwhile.
func (m *Manager) begin(ctx context.Context, j *job, status, message string) error {
	if ctx.Err() != nil {
		return errStopped
	}
	res, err := m.db.Exec(`UPDATE viajud.processos SET status = $2, mensagem = $3, atualizado_em = now() WHERE id = $1 AND status = 'na_fila'`, j.caseID, status, message)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errStopped
	}
	return nil
}

// Refused is a case that could not enter the line, and why.
type Refused struct {
	Number string `json:"numero"`
	Reason string `json:"motivo,omitempty"`
	By     string `json:"por,omitempty"`
}

// Queued reports what happened to each case of a request.
type Queued struct {
	Queued  []string  `json:"enfileirados"`
	Locked  []Refused `json:"bloqueados"`
	Ignored []Refused `json:"ignorados"`
}

// ProcessRequest asks for work on one or more cases.
type ProcessRequest struct {
	IDs        []int64
	Mode       string
	Guidance   *string
	Adjustment string
	SaveRule   bool
}

func inProgress(status string) bool {
	switch status {
	case statusNaFila, statusColetando, statusAnalisando, statusCalculando, statusCorrigindo, statusGerando, statusProtocolando:
		return true
	}
	return false
}

// Process locks each case to the user and puts it in line.
func (m *Manager) Process(req ProcessRequest, user User) (Queued, error) {
	out := Queued{Queued: []string{}, Locked: []Refused{}, Ignored: []Refused{}}
	switch req.Mode {
	case modeDraft, modeCollect, modeAnalyze, modeAdjust:
	default:
		return out, inputError("Modo inválido.")
	}
	if len(req.IDs) == 0 {
		return out, inputError("Selecione ao menos um processo.")
	}
	v := m.newView()
	for _, id := range req.IDs {
		c, err := m.loadCase(id)
		if err != nil {
			continue
		}
		c.data = parseObject(c.Data)
		if listOnly(c.System, c.data, v.systems[c.System].SecondLevel) {
			out.Ignored = append(out.Ignored, Refused{Number: c.Number, Reason: "fonte de 2º grau somente para listagem"})
			continue
		}
		mode := req.Mode
		if (mode == modeAnalyze || mode == modeAdjust) && !m.hasPackage(c.Folder) {
			mode = modeDraft
		}
		var busy, locked bool
		if err := m.locked(func(tx *sqlx.Tx) error {
			status, owner, err := lockCase(tx, id)
			if err != nil {
				return err
			}
			if busy = inProgress(status); busy {
				return nil
			}
			if locked = owner != nil && *owner != user.ID; locked {
				return nil
			}
			if _, err := tx.Exec(`UPDATE viajud.processos SET bloqueado_por = $2, bloqueado_em = CASE WHEN bloqueado_por = $2 THEN COALESCE(bloqueado_em, now()) ELSE now() END,
				status = 'na_fila', mensagem = 'Na fila', atualizado_em = now() WHERE id = $1`, id, user.ID); err != nil {
				return err
			}
			if req.Guidance != nil {
				_, err = tx.Exec(`UPDATE viajud.processos SET orientacao = $2 WHERE id = $1`, id, clip(strings.TrimSpace(*req.Guidance), maxGuidance))
			}
			return err
		}); err != nil {
			return out, m.dbError("queueing viajud case", err)
		}
		switch {
		case busy:
			out.Ignored = append(out.Ignored, Refused{Number: c.Number, Reason: "já está em andamento"})
			continue
		case locked:
			by := "outro usuário"
			if c.OwnerName != nil {
				by = *c.OwnerName
			}
			out.Locked = append(out.Locked, Refused{Number: c.Number, By: by})
			continue
		}
		m.queues.add(&job{caseID: id, system: c.System, mode: mode, userID: user.ID, adjustment: clip(strings.TrimSpace(req.Adjustment), maxGuidance), saveRule: req.SaveRule})
		out.Queued = append(out.Queued, c.Number)
	}
	return out, nil
}

// assign gives the case to someone, or to nobody. expected, when given, is who the screen showed as the owner.
func (m *Manager) assign(id int64, user User, to *int, expected **int) error {
	err := m.locked(func(tx *sqlx.Tx) error {
		status, owner, err := lockCase(tx, id)
		if err != nil {
			return err
		}
		if inProgress(status) {
			return conflictError("Aguarde o fim do processamento para alterar o responsável.")
		}
		if sameUser(owner, to) {
			return nil
		}
		if expected != nil && !sameUser(*expected, owner) {
			return conflictError("O responsável mudou. Confira o cadeado atualizado.")
		}
		if owner != nil && *owner != user.ID && !user.Manager {
			return conflictError("Outro usuário está trabalhando neste processo.")
		}
		_, err = tx.Exec(`UPDATE viajud.processos SET bloqueado_por = $2::BIGINT, bloqueado_em = CASE WHEN $2::BIGINT IS NULL THEN NULL ELSE now() END, atualizado_em = now() WHERE id = $1`, id, to)
		return err
	})
	return m.actionError("assigning viajud case", err)
}

func sameUser(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// actionError passes on the refusals meant for people and hides database errors.
func (m *Manager) actionError(what string, err error) error {
	if err == nil || isEnvelope(err) {
		return err
	}
	return m.dbError(what, err)
}

// Release frees the case for the team.
func (m *Manager) Release(id int64, user User, expected **int) error {
	return m.assign(id, user, nil, expected)
}

// Take makes the user responsible for the case.
func (m *Manager) Take(id int64, user User, expected **int) error {
	return m.assign(id, user, &user.ID, expected)
}

// SetGuidance saves the instructions the next analysis must follow.
func (m *Manager) SetGuidance(id int64, user User, text string) error {
	err := m.locked(func(tx *sqlx.Tx) error {
		_, owner, err := lockCase(tx, id)
		if err != nil {
			return err
		}
		if owner != nil && *owner != user.ID {
			return conflictError("Outro usuário está trabalhando neste processo.")
		}
		_, err = tx.Exec(`UPDATE viajud.processos SET orientacao = $2 WHERE id = $1`, id, clip(strings.TrimSpace(text), maxGuidance))
		return err
	})
	return m.actionError("saving viajud guidance", err)
}

// Cancel stops the work on a case. A filing cannot be cancelled: it may already be in court.
func (m *Manager) Cancel(id int64, user User) error {
	c, err := m.loadCase(id)
	if err != nil {
		return err
	}
	if c.Status == statusProtocolando {
		return conflictError("Aguarde o resultado do protocolo no tribunal.")
	}
	if c.OwnerID != nil && *c.OwnerID != user.ID && !user.Manager {
		return conflictError("Outro usuário está trabalhando neste processo.")
	}
	j := m.queues.current(id)
	stopped := `status = 'na_fila'`
	if j != nil {
		j.cancel()
	} else {
		// Nobody is working on the case: the database refused to record how the work ended.
		stopped = appWorking
	}
	res, err := m.db.Exec(`UPDATE viajud.processos SET status = 'cancelado', mensagem = 'Cancelado.', atualizado_em = now() WHERE id = $1 AND `+stopped, id)
	if err != nil {
		return m.dbError("cancelling viajud case", err)
	}
	if n, _ := res.RowsAffected(); n == 0 && j != nil && inProgress(c.Status) {
		_, err = m.db.Exec(`UPDATE viajud.processos SET mensagem = 'Cancelamento pedido. O processamento para ao fim da etapa atual.' WHERE id = $1`, id)
	}
	if err != nil {
		return m.dbError("cancelling viajud case", err)
	}
	return nil
}

// collect has the robot download the case files and passes the case on to the analysis.
func (m *Manager) collect(ctx context.Context, j *job) error {
	if err := m.begin(ctx, j, statusColetando, m.systemName(j.system)+": abrindo o processo pelo número…"); err != nil {
		return err
	}
	// The robot stops between stages, so a cancelled download still leaves a consistent folder.
	stop := context.AfterFunc(ctx, func() {
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := m.robot.call(sctx, http.MethodPost, fmt.Sprintf("/api/robo/processos/%d/cancelar", j.caseID), object{"pedido": j.id}, nil, User{ID: j.userID}); err != nil {
			m.lo.Warn("error cancelling viajud collection", "case_id", j.caseID, "error", err)
		}
	})
	defer stop()
	var out struct {
		OK        bool   `json:"ok"`
		Cancelled bool   `json:"cancelado"`
		Documents int    `json:"documentos"`
		Files     []File `json:"arquivos"`
	}
	mode := modeDraft
	if j.mode == modeCollect {
		mode = modeCollect
	}
	if err := m.robot.call(context.WithoutCancel(ctx), http.MethodPost, fmt.Sprintf("/api/robo/processos/%d/coletar", j.caseID), object{"modo": mode, "pedido": j.id}, &out, User{ID: j.userID}); err != nil {
		return err
	}
	if out.Cancelled || ctx.Err() != nil {
		return errStopped
	}
	if j.mode == modeCollect {
		files, err := marshalText(out.Files)
		if err != nil {
			return err
		}
		if _, err := m.db.Exec(`UPDATE viajud.processos SET arquivos = $2, status = 'coletado', mensagem = $3, atualizado_em = now() WHERE id = $1`,
			j.caseID, files, fmt.Sprintf("%d documento(s) coletado(s); sem análise.", out.Documents)); err != nil {
			return err
		}
		m.queues.done(j)
		return nil
	}
	m.setStatus(j.caseID, statusNaFila, fmt.Sprintf("%d documento(s) coletado(s); aguardando a análise…", out.Documents))
	m.queues.toAnalysis(j)
	return nil
}
