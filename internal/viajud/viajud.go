// Package viajud manages court deadlines: the lists read from Projudi and eproc, the case files, the
// AI analyses that draft petitions, the debt calculations and the filings. The court browser lives
// in a separate process, the robot (robo/), which shares the database and the data directory.
// See docs/viajud.md.
package viajud

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	"github.com/abhinavxd/libredesk/internal/envelope"
	nmodels "github.com/abhinavxd/libredesk/internal/notification/models"
	"github.com/abhinavxd/libredesk/internal/viajud/calculo"
	wmodels "github.com/abhinavxd/libredesk/internal/ws/models"
	"github.com/jmoiron/sqlx"
	"github.com/zerodha/logf"
)

// Case processing status. "protocolando" belongs to the robot: only it sets and clears that one.
const (
	statusNova         = "nova"
	statusNaFila       = "na_fila"
	statusColetando    = "coletando"
	statusAnalisando   = "analisando"
	statusCalculando   = "calculando"
	statusCorrigindo   = "corrigindo"
	statusGerando      = "gerando"
	statusProtocolando = "protocolando"
	statusConcluido    = "concluido"
	statusSemPeca      = "sem_peca"
	statusColetado     = "coletado"
	statusErro         = "erro"
	statusCancelado    = "cancelado"
)

// advisoryLock serializes every read-check-write on case status and filings with the robot, which
// takes the same lock.
const advisoryLock = 7605176

// officeZone is the office calendar. The courts' dates are Brasília's, whatever the server's zone.
var officeZone = time.FixedZone("UTC-03:00", -3*60*60)

type aiManager interface {
	RunDocument(ctx context.Context, in ai.DocumentRun) (ai.DocumentResult, error)
	ProviderError(err error) error
	UsesClaude() bool
	CompletionReady() bool
	VisionEnabled() bool
	FetchPage(ctx context.Context, pageURL string) (string, error)
}

type notifier interface {
	Send(n nmodels.Notification) ([]nmodels.DeliveryResult, error)
}

// template puts a text inside the layout of the app's e-mails.
type template interface {
	RenderNotificationEmail(content string, data any) (string, error)
}

type hub interface {
	BroadcastMessage(msg wmodels.BroadcastMessage)
}

// Manager is the Viajud manager.
type Manager struct {
	db       *sqlx.DB
	lo       *logf.Logger
	ai       aiManager
	notifier notifier
	template template
	hub      hub
	robot    *robot
	indices  *calculo.Indices
	motor    *calculo.Motor
	dsn      string
	dataDir  string

	queues  *queues
	reading readingState
	search  searchState

	systemsMu sync.Mutex
	systems   []System
}

// Opts holds the dependencies of the Manager.
type Opts struct {
	DB       *sqlx.DB
	Lo       *logf.Logger
	AI       aiManager
	Notifier notifier
	// Template writes the e-mails of the alerts. Without it they go out by the other channels only.
	Template template
	Hub      hub
	// DSN opens the connection that listens for changes made by the robot.
	DSN        string
	DataDir    string
	RobotURL   string
	RobotToken string
}

// New returns a Manager. Run starts its background work.
func New(opts Opts) (*Manager, error) {
	dir, err := filepath.Abs(opts.DataDir)
	if err != nil {
		return nil, err
	}
	for _, sub := range []string{dirWork, dirOutput} {
		if err := mkdirShared(filepath.Join(dir, sub)); err != nil {
			return nil, err
		}
	}
	idx := calculo.NovoIndices(opts.DB, opts.Lo, &http.Client{Timeout: time.Minute})
	return &Manager{
		db:       opts.DB,
		lo:       opts.Lo,
		ai:       opts.AI,
		notifier: opts.Notifier,
		template: opts.Template,
		hub:      opts.Hub,
		robot:    newRobot(opts.RobotURL, opts.RobotToken),
		indices:  idx,
		motor:    calculo.NovoMotor(idx),
		dsn:      opts.DSN,
		dataDir:  dir,
		queues:   newQueues(),
		reading:  readingState{wake: make(chan struct{}, 1), requested: map[string]bool{}, since: time.Now()},
	}, nil
}

// Run starts the workers and blocks until ctx is done.
func (m *Manager) Run(ctx context.Context) {
	m.recoverInterrupted()
	var wg sync.WaitGroup
	for _, f := range []func(context.Context){m.listen, m.runReadings, m.indices.Run, m.runQueues, m.runSearchIndexer} {
		wg.Go(func() { f(ctx) })
	}
	wg.Wait()
}

// appWorking is a case the app is working on. Filings are the robot's.
const appWorking = `status IN ('na_fila', 'coletando', 'analisando', 'calculando', 'corrigindo', 'gerando')`

// recoverInterrupted ends the work that was running when the app stopped.
func (m *Manager) recoverInterrupted() {
	if _, err := m.db.Exec(`UPDATE viajud.processos SET status = 'erro', atualizado_em = now(),
		mensagem = 'Interrompido: o servidor foi reiniciado. Tente de novo.' WHERE ` + appWorking); err != nil {
		m.lo.Error("error recovering interrupted viajud work", "error", err)
	}
}

// User is who asks for something.
type User struct {
	ID int
	// Manager may act on a case held by someone else.
	Manager bool
}

func inputError(msg string) error {
	return envelope.NewError(envelope.InputError, msg, nil)
}

func conflictError(msg string) error {
	return envelope.NewError(envelope.ConflictError, msg, nil)
}

func notFoundError(msg string) error {
	return envelope.NewError(envelope.NotFoundError, msg, nil)
}

// dbError logs err and returns the message people see.
func (m *Manager) dbError(what string, err error) error {
	m.lo.Error("error "+what, "error", err)
	return envelope.NewError(envelope.GeneralError, "Não foi possível acessar os dados do Viajud. Tente de novo.", nil)
}

// locked runs f in a transaction that holds the lock shared with the robot.
func (m *Manager) locked(f func(tx *sqlx.Tx) error) error {
	tx, err := m.db.Beginx()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`SELECT pg_advisory_xact_lock($1)`, advisoryLock); err != nil {
		return err
	}
	if err := f(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func officeNow() time.Time { return time.Now().In(officeZone) }

func officeToday() time.Time {
	y, mo, d := officeNow().Date()
	return time.Date(y, mo, d, 0, 0, 0, 0, officeZone)
}

var (
	months   = []string{"janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"}
	weekdays = []string{"domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"}
)

func longDate(t time.Time) string {
	return strconv.Itoa(t.Day()) + " de " + months[t.Month()-1] + " de " + strconv.Itoa(t.Year())
}

// object is a JSON object whose shape depends on the court or on the AI.
type object map[string]any

func parseObject(raw []byte) object {
	var o object
	if len(raw) == 0 || json.Unmarshal(raw, &o) != nil {
		return nil
	}
	return o
}

func (o object) str(k string) string {
	s, _ := o[k].(string)
	return s
}

func (o object) boolean(k string) bool {
	b, _ := o[k].(bool)
	return b
}

func (o object) obj(k string) object {
	v, _ := o[k].(map[string]any)
	return v
}

func (o object) num(k string) int {
	f, _ := o[k].(float64)
	return int(f)
}

func (o object) list(k string) []any {
	v, _ := o[k].([]any)
	return v
}

func (o object) objects(k string) []object {
	var out []object
	for _, v := range o.list(k) {
		if e, ok := v.(map[string]any); ok {
			out = append(out, e)
		}
	}
	return out
}

func (o object) strings(k string) []string {
	var out []string
	for _, v := range o.list(k) {
		if s, ok := v.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

func squeeze(s string) string { return strings.Join(strings.Fields(s), " ") }

func noRows(err error) bool { return errors.Is(err, sql.ErrNoRows) }
