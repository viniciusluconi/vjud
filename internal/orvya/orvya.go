// Package orvya reads the law firm's records (people, lawsuits, parties and settlement
// agreements) from the Orvya database, read-only, for the WhatsApp assistant.
//
// The connection goes through an SSH tunnel to a dedicated Postgres role that sees only the
// libredesk_agent schema: four views already filtered to the Frutuoso e Luconi office, with no
// privilege on any Orvya table and read-only transactions. The one write is AddAgreementNote, which
// calls a function owned by Orvya that only appends an observation line to an agreement activity.
package orvya

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// queryTimeout bounds one lookup; the role also has an 8s statement_timeout.
const queryTimeout = 10 * time.Second

// ErrUnavailable means Orvya could not be reached (tunnel down, database error, timeout).
var ErrUnavailable = errors.New("orvya indisponível")

// Client is a read-only Orvya reader.
type Client struct {
	db *sqlx.DB
}

// NewFromEnv connects using ORVYA_DB_HOST, ORVYA_DB_PORT, ORVYA_DB_USER, ORVYA_DB_NAME and
// ORVYA_DB_PASSWORD. It returns nil, nil when ORVYA_DB_HOST is not set (integration off).
func NewFromEnv() (*Client, error) {
	host := strings.TrimSpace(os.Getenv("ORVYA_DB_HOST"))
	if host == "" {
		return nil, nil
	}
	port := envOr("ORVYA_DB_PORT", "55432")
	user := envOr("ORVYA_DB_USER", "libredesk_agent")
	name := envOr("ORVYA_DB_NAME", "orvya")
	pass := os.Getenv("ORVYA_DB_PASSWORD")
	// The traffic is already inside the SSH tunnel.
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable&connect_timeout=5&application_name=libredesk-agent",
		url.QueryEscape(user), url.QueryEscape(pass), host, port, url.PathEscape(name))
	db, err := sqlx.Open("postgres", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxIdleTime(2 * time.Minute)
	db.SetConnMaxLifetime(15 * time.Minute)
	return &Client{db: db}, nil
}

func envOr(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

// Ping checks the tunnel and the role.
func (c *Client) Ping(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	if err := c.db.PingContext(ctx); err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	return nil
}

// Person is one record of the office's people.
type Person struct {
	ID        string   `db:"id"`
	Name      string   `db:"nome"`
	Kind      string   `db:"tipo"`
	Gender    *string  `db:"genero"`
	BirthDate *string  `db:"data_nascimento"`
	CPF       string   `db:"cpf"`
	CNPJ      string   `db:"cnpj"`
	Phones    []string `db:"-"`
}

type personRow struct {
	Person
	PhonesRaw string `db:"telefones"`
}

const personCols = `id, nome, tipo, genero, to_char(data_nascimento, 'DD/MM/YYYY') AS data_nascimento, cpf, cnpj, array_to_string(telefones, ',') AS telefones`

func (c *Client) selectPeople(ctx context.Context, where string, args ...any) ([]Person, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	var rows []personRow
	if err := c.db.SelectContext(ctx, &rows, `SELECT `+personCols+` FROM libredesk_agent.pessoas WHERE `+where, args...); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	out := make([]Person, 0, len(rows))
	for _, r := range rows {
		p := r.Person
		if r.PhonesRaw != "" {
			p.Phones = strings.Split(r.PhonesRaw, ",")
		}
		out = append(out, p)
	}
	return out, nil
}

// PhoneKey reduces a Brazilian phone number to DDD + the last 8 digits, so the same line matches
// with or without +55 and with or without the ninth digit. Numbers without a DDD return "".
func PhoneKey(raw string) string {
	d := onlyDigits(raw)
	if len(d) >= 12 && strings.HasPrefix(d, "55") {
		d = d[2:]
	}
	d = strings.TrimLeft(d, "0")
	switch len(d) {
	case 11:
		return d[:2] + d[3:]
	case 10:
		return d
	}
	return ""
}

func onlyDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// FindByPhone returns the people whose registered phone is this number, plus the debtors
// (passive party) of agreements whose "Tel. Devedor" is this number.
func (c *Client) FindByPhone(ctx context.Context, phone string) ([]Person, error) {
	key := PhoneKey(phone)
	if key == "" {
		return nil, nil
	}
	last8 := key[len(key)-8:]
	direct, err := c.selectPeople(ctx, `EXISTS (SELECT 1 FROM unnest(telefones) t WHERE t LIKE '%' || $1)`, last8)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var out []Person
	for _, p := range direct {
		for _, ph := range p.Phones {
			if PhoneKey(ph) == key && !seen[p.ID] {
				seen[p.ID] = true
				out = append(out, p)
			}
		}
	}

	qctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	var hits []struct {
		Tel      string `db:"tel_devedor"`
		PersonID string `db:"pessoa_id"`
	}
	if err := c.db.SelectContext(qctx, &hits, `
		SELECT DISTINCT a.tel_devedor, pa.pessoa_id
		FROM libredesk_agent.acordos a
		JOIN libredesk_agent.partes pa ON pa.processo_id = a.processo_id AND pa.polo = 'PASSIVE'
		WHERE a.tel_devedor LIKE '%' || $1`, last8); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	var ids []string
	for _, h := range hits {
		if PhoneKey(h.Tel) == key && !seen[h.PersonID] {
			seen[h.PersonID] = true
			ids = append(ids, h.PersonID)
		}
	}
	if len(ids) > 0 {
		more, err := c.peopleByIDs(ctx, ids)
		if err != nil {
			return nil, err
		}
		out = append(out, more...)
	}
	return out, nil
}

func (c *Client) peopleByIDs(ctx context.Context, ids []string) ([]Person, error) {
	q, args, err := sqlx.In(`id IN (?)`, ids)
	if err != nil {
		return nil, err
	}
	return c.selectPeople(ctx, c.db.Rebind(q), args...)
}

// PersonByID returns one person of the office.
func (c *Client) PersonByID(ctx context.Context, id string) (Person, bool, error) {
	ps, err := c.selectPeople(ctx, `id = $1`, id)
	if err != nil || len(ps) == 0 {
		return Person{}, false, err
	}
	return ps[0], true, nil
}

// FindByCPF returns the people registered with this CPF (11 digits).
func (c *Client) FindByCPF(ctx context.Context, cpf string) ([]Person, error) {
	d := onlyDigits(cpf)
	if len(d) != 11 {
		return nil, nil
	}
	return c.selectPeople(ctx, `cpf = $1`, d)
}

// FindByFullName returns the people whose name equals the given one, ignoring case, accents and
// extra spaces. Only names with at least two words are searched.
func (c *Client) FindByFullName(ctx context.Context, name string) ([]Person, error) {
	want := NormalizeName(name)
	words := strings.Fields(want)
	if len(words) < 2 {
		return nil, nil
	}
	// Narrow by the longest word in SQL, then compare the normalized full name here.
	longest := words[0]
	for _, w := range words {
		if len(w) > len(longest) {
			longest = w
		}
	}
	cands, err := c.selectPeople(ctx, `translate(lower(nome), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') LIKE '%' || $1 || '%'`, longest)
	if err != nil {
		return nil, err
	}
	var out []Person
	for _, p := range cands {
		if NormalizeName(p.Name) == want {
			out = append(out, p)
		}
	}
	return out, nil
}

// stripAccents builds the transformer for each call: one cannot serve two conversations at once.
func stripAccents(s string) string {
	out, _, _ := transform.String(transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC), s)
	return out
}

// NormalizeName lowercases, removes accents and punctuation and collapses spaces. A trailing
// " - Devedor" style suffix is dropped.
func NormalizeName(s string) string {
	if i := strings.Index(s, " - "); i > 0 {
		s = s[:i]
	}
	s = stripAccents(strings.ToLower(s))
	var b strings.Builder
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		} else {
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// ContactName is the person's name as registered, without a trailing " - Devedora" style suffix
// and with single spaces.
func ContactName(name string) string {
	if i := strings.Index(name, " - "); i > 0 {
		name = name[:i]
	}
	return strings.Join(strings.Fields(name), " ")
}

// FormatCNJ writes a 20-digit lawsuit number as NNNNNNN-DD.AAAA.J.TR.OOOO; anything else is
// returned as is.
func FormatCNJ(number string) string {
	d := onlyDigits(number)
	if len(d) != 20 || len(d) != len(strings.TrimSpace(number)) {
		return number
	}
	return d[:7] + "-" + d[7:9] + "." + d[9:13] + "." + d[13:14] + "." + d[14:16] + "." + d[16:]
}

// FirstName returns the first word of a name, capitalized.
func FirstName(name string) string {
	f := strings.Fields(strings.TrimSpace(strings.SplitN(name, " - ", 2)[0]))
	if len(f) == 0 {
		return ""
	}
	w := []rune(strings.ToLower(f[0]))
	w[0] = unicode.ToUpper(w[0])
	return string(w)
}

// Party is one party of a lawsuit.
type Party struct {
	PersonID string  `db:"pessoa_id"`
	Name     string  `db:"nome"`
	Pole     string  `db:"polo"`
	Role     *string `db:"papel"`
}

// Lawsuit is one of the office's lawsuits with its parties.
type Lawsuit struct {
	ID          string   `db:"id"`
	Number      *string  `db:"numero"`
	Title       *string  `db:"titulo"`
	Status      string   `db:"situacao"`
	ClaimValue  *float64 `db:"valor_causa"`
	Distributed *string  `db:"data_distribuicao"`
	Division    *string  `db:"vara"`
	Forum       *string  `db:"foro"`
	Secrecy     bool     `db:"segredo_justica"`
	Parties     []Party  `db:"-"`
}

// LawsuitsAsDebtor returns the lawsuits where the person is in the passive pole.
func (c *Client) LawsuitsAsDebtor(ctx context.Context, personID string) ([]Lawsuit, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	var ls []Lawsuit
	if err := c.db.SelectContext(ctx, &ls, `
		SELECT p.id, p.numero, p.titulo, p.situacao, p.valor_causa::float8 AS valor_causa,
		       to_char(p.data_distribuicao, 'DD/MM/YYYY') AS data_distribuicao, p.vara, p.foro, p.segredo_justica
		FROM libredesk_agent.processos p
		WHERE EXISTS (SELECT 1 FROM libredesk_agent.partes pa WHERE pa.processo_id = p.id AND pa.pessoa_id = $1 AND pa.polo = 'PASSIVE')
		ORDER BY p.data_distribuicao DESC NULLS LAST`, personID); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if len(ls) == 0 {
		return ls, nil
	}
	ids := make([]string, len(ls))
	for i, l := range ls {
		ids[i] = l.ID
	}
	q, args, err := sqlx.In(`SELECT processo_id, pessoa_id, nome, polo, papel FROM libredesk_agent.partes WHERE processo_id IN (?) ORDER BY polo, nome`, ids)
	if err != nil {
		return nil, err
	}
	var parts []struct {
		LawsuitID string `db:"processo_id"`
		Party
	}
	if err := c.db.SelectContext(ctx, &parts, c.db.Rebind(q), args...); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	byID := map[string]int{}
	for i, l := range ls {
		byID[l.ID] = i
	}
	for _, p := range parts {
		if i, ok := byID[p.LawsuitID]; ok {
			ls[i].Parties = append(ls[i].Parties, p.Party)
		}
	}
	return ls, nil
}

// ErrNoteRejected means Orvya refused the observation (agreement not found, text too short or
// too long, daily limit reached). The message says why.
var ErrNoteRejected = errors.New("observação recusada pelo Orvya")

// AddAgreementNote appends one observation line to the description of an agreement activity and
// returns the line as written (with Orvya's "[IA WhatsApp dd/mm/aaaa hh:mm]" prefix). The role's
// transactions are read-only by default; only this one is opened as read-write, and the role can
// do nothing in it but call libredesk_agent.registrar_observacao_acordo.
func (c *Client) AddAgreementNote(ctx context.Context, agreementID, text string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	tx, err := c.db.BeginTxx(ctx, &sql.TxOptions{})
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `SET TRANSACTION READ WRITE`); err != nil {
		return "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	var line string
	if err := tx.GetContext(ctx, &line, `SELECT libredesk_agent.registrar_observacao_acordo($1, $2)`, agreementID, text); err != nil {
		// RAISE EXCEPTION in the function comes back as P0001 (raise_exception).
		var pe *pq.Error
		if errors.As(err, &pe) && pe.Code == "P0001" {
			return "", fmt.Errorf("%w: %s", ErrNoteRejected, pe.Message)
		}
		return "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	if err := tx.Commit(); err != nil {
		return "", fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	return line, nil
}

// Installment is one parsed line of an agreement.
type Installment struct {
	Number   int       `json:"numero,omitempty"`
	Due      string    `json:"vencimento"`
	DueDate  time.Time `json:"-"`
	Cents    int64     `json:"-"`
	Value    string    `json:"valor"`
	Status   string    `json:"status"` // "paga", "em aberto" or "não informado"
	RawState string    `json:"-"`
}

// Agreement is an agreement activity of a lawsuit with its parsed installments.
type Agreement struct {
	ID           string        `db:"id"`
	LawsuitID    string        `db:"processo_id"`
	Title        string        `db:"titulo"`
	Status       string        `db:"situacao"`
	CreatedAt    string        `db:"criado_em"`
	UpdatedAt    string        `db:"atualizado_em"`
	DebtorPhone  string        `db:"tel_devedor"`
	Lines        string        `db:"parcelas_texto"`
	Installments []Installment `db:"-"`
	// Problems lists why the installments cannot be trusted; empty when they parsed cleanly.
	Problems []string `db:"-"`
}

// AgreementsOf returns the agreement activities of the given lawsuits.
func (c *Client) AgreementsOf(ctx context.Context, lawsuitIDs []string) ([]Agreement, error) {
	if len(lawsuitIDs) == 0 {
		return nil, nil
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	q, args, err := sqlx.In(`
		SELECT id, processo_id, titulo, situacao, to_char(criado_em, 'DD/MM/YYYY') AS criado_em,
		       to_char(atualizado_em, 'DD/MM/YYYY') AS atualizado_em, tel_devedor, parcelas_texto
		FROM libredesk_agent.acordos WHERE processo_id IN (?) ORDER BY criado_em DESC`, lawsuitIDs)
	if err != nil {
		return nil, err
	}
	var out []Agreement
	if err := c.db.SelectContext(ctx, &out, c.db.Rebind(q), args...); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	for i := range out {
		out[i].Installments, out[i].Problems = ParseInstallments(out[i].Lines)
	}
	return out, nil
}

var (
	// The office writes the due date as "VENCIMENTO:" or "Venc.:".
	lineRe  = regexp.MustCompile(`(?i)^\s*(?:PARCELA\s*(\d+))?.*?VENC(?:IMENTO|\.)?\s*:\s*(.*?)\s*-\s*VALOR\s*:\s*(.*?)\s*(?:-\s*STATUS\s*:\s*(.*))?$`)
	dateRe  = regexp.MustCompile(`^(\d{1,2})/(\d{1,2})/(\d{2,4})$`)
	moneyRe = regexp.MustCompile(`R?\$?\s*([0-9][0-9.]*,[0-9]{2}|[0-9]+)`)
)

// ParseInstallments reads the "PARCELA NN - VENCIMENTO: dd/mm/aaaa - VALOR: R$ x - STATUS: ..."
// lines (also "Parcela NN - Venc.: ..."). Anything it cannot read with certainty is reported in
// problems, naming the installment, so the assistant passes the case to the team instead of guessing.
func ParseInstallments(text string) ([]Installment, []string) {
	var out []Installment
	var problems []string
	for _, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		m := lineRe.FindStringSubmatch(line)
		if m == nil {
			problems = append(problems, "uma linha de parcela fora do padrão")
			continue
		}
		var in Installment
		if m[1] != "" {
			in.Number, _ = strconv.Atoi(m[1])
		}
		name := "parcela sem número"
		if in.Number > 0 {
			name = fmt.Sprintf("parcela %02d", in.Number)
		}
		due := strings.TrimSpace(m[2])
		switch {
		case strings.EqualFold(due, "IMEDIATO"):
			in.Due = "imediato"
		case dateRe.MatchString(due):
			t, ok := parseBRDate(due)
			if !ok {
				problems = append(problems, name+" com vencimento inválido ("+due+")")
			}
			in.DueDate = t
			in.Due = t.Format("02/01/2006")
		default:
			problems = append(problems, name+" sem vencimento")
			in.Due = "não informado"
		}
		mm := moneyRe.FindStringSubmatch(m[3])
		cents, ok := int64(0), false
		if mm != nil {
			cents, ok = parseBRL(mm[1])
		}
		if !ok || cents <= 0 {
			problems = append(problems, name+" sem valor legível")
		}
		in.Cents = cents
		in.Value = FormatBRL(cents)
		in.RawState = strings.TrimSpace(m[4])
		in.Status = classifyStatus(in.RawState)
		if in.Status == "não informado" {
			if in.RawState == "" {
				problems = append(problems, name+" sem status")
			} else {
				problems = append(problems, name+" com status que não diz se foi paga ("+in.RawState+")")
			}
		}
		out = append(out, in)
	}
	if len(out) == 0 {
		problems = append(problems, "nenhuma linha de parcela legível na descrição do acordo")
	}
	problems = append(problems, renumberRepeated(out)...)
	return out, dedupe(problems)
}

// renumberRepeated handles installment numbers typed more than once. The office often copies the
// first line and keeps "PARCELA 01" on every row: when the repeated rows have different due dates
// the numbering is only a typo, so the numbers are dropped and the rows are told apart by due date.
// The same number with the same due date is a duplicated row and is reported.
func renumberRepeated(in []Installment) []string {
	byNumber := map[int][]Installment{}
	for _, it := range in {
		if it.Number > 0 {
			byNumber[it.Number] = append(byNumber[it.Number], it)
		}
	}
	repeated := false
	var problems []string
	for n, rows := range byNumber {
		if len(rows) < 2 {
			continue
		}
		repeated = true
		dues := map[string]bool{}
		for _, r := range rows {
			if dues[r.Due] {
				problems = append(problems, fmt.Sprintf("parcela %02d repetida com o mesmo vencimento (%s)", n, r.Due))
				break
			}
			dues[r.Due] = true
		}
	}
	if repeated && len(problems) == 0 {
		for i := range in {
			in[i].Number = 0
		}
	}
	return problems
}

func dedupe(s []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, v := range s {
		if !seen[v] {
			seen[v] = true
			out = append(out, v)
		}
	}
	return out
}

var (
	parenRe = regexp.MustCompile(`\([^)]*\)`)
	// "INTEIRA ESCRITÓRIO" only says the whole installment goes to the office (fees); written alone
	// it marks an installment not received yet ("Recebido em ..." is how payment is written).
	officeShareRe = regexp.MustCompile(`^(?:parcela\s+)?inteira\s+(?:(?:p/|para)\s*(?:o\s+)?)?escritorio\W*$`)
)

func classifyStatus(s string) string {
	l := stripAccents(strings.ToLower(strings.TrimSpace(s)))
	l = strings.TrimSpace(parenRe.ReplaceAllString(l, " "))
	switch {
	case l == "":
		return "não informado"
	case strings.Contains(l, "alvara pendente"), strings.Contains(l, "deposito judicial"):
		return "não informado"
	case strings.HasPrefix(l, "receb"), strings.HasPrefix(l, "pago"), strings.HasPrefix(l, "paga "), strings.HasPrefix(l, "quitad"):
		return "paga"
	case strings.HasPrefix(l, "pendente"):
		return "em aberto"
	case officeShareRe.MatchString(l):
		return "em aberto"
	}
	return "não informado"
}

func parseBRDate(s string) (time.Time, bool) {
	m := dateRe.FindStringSubmatch(s)
	if m == nil {
		return time.Time{}, false
	}
	d, _ := strconv.Atoi(m[1])
	mo, _ := strconv.Atoi(m[2])
	y, _ := strconv.Atoi(m[3])
	if y < 100 {
		y += 2000
	}
	if mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100 {
		return time.Time{}, false
	}
	t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
	if t.Day() != d {
		return time.Time{}, false
	}
	return t, true
}

// parseBRL reads "1.234,56" or "300" into cents.
func parseBRL(s string) (int64, bool) {
	s = strings.ReplaceAll(strings.TrimSpace(s), ".", "")
	whole, frac, hasFrac := strings.Cut(s, ",")
	w, err := strconv.ParseInt(whole, 10, 64)
	if err != nil {
		return 0, false
	}
	f := int64(0)
	if hasFrac {
		if len(frac) != 2 {
			return 0, false
		}
		f, err = strconv.ParseInt(frac, 10, 64)
		if err != nil {
			return 0, false
		}
	}
	return w*100 + f, true
}

// FormatBRL renders cents as "R$ 1.234,56".
func FormatBRL(cents int64) string {
	neg := cents < 0
	if neg {
		cents = -cents
	}
	whole := strconv.FormatInt(cents/100, 10)
	var b strings.Builder
	for i, r := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteRune('.')
		}
		b.WriteRune(r)
	}
	s := fmt.Sprintf("R$ %s,%02d", b.String(), cents%100)
	if neg {
		s = "-" + s
	}
	return s
}

// SortInstallments orders by number, then by due date.
func SortInstallments(in []Installment) {
	sort.SliceStable(in, func(i, j int) bool {
		if in[i].Number != in[j].Number && in[i].Number > 0 && in[j].Number > 0 {
			return in[i].Number < in[j].Number
		}
		return in[i].DueDate.Before(in[j].DueDate)
	})
}
