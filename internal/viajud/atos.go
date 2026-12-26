package viajud

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

// These rules identify a court notice across readings. The robot has the same ones (robo/app/renuncia.py,
// projudi_protocolo.py) and both store the key, so a change here must be made there too.
var (
	deskDeadlineRe = regexp.MustCompile(`(?i)\s*\((?:\d+\s+dias?\b[^)]*|\d{1,2}\s+de\s+[\pL]+\s+de\s+\d{4}|\d{1,2}/\d{1,2}/\d{4})\)\s*$`)
	djenRe         = regexp.MustCompile(`(?i)[\s.]*\bVeiculado no DJEN em \d{1,2}/\d{1,2}/\d{4}[\s.]*$`)
	canceledRe     = regexp.MustCompile(`(?i)\b(cancelada)\s+cancelada\b`)
	courtCodeRe    = regexp.MustCompile(`(?i)\s*Cadastrar(?:\s*Lembrete)?\s*$`)
	appealQueryRe  = regexp.MustCompile(`^_tj=[a-fA-F0-9]+$`)
	dateRe         = regexp.MustCompile(`(\d{2})/(\d{2})/(\d{4})`)

	foldCase = cases.Fold()
)

const waiverUncertain = "A renúncia pode ter sido registrada. Confira o movimento no Projudi antes de tentar novamente."

func eventTitle(event string) string {
	t := djenRe.ReplaceAllString(deskDeadlineRe.ReplaceAllString(event, ""), "")
	return squeeze(foldCase.String(norm.NFKC.String(canceledRe.ReplaceAllString(t, "$1"))))
}

// plain folds case, drops accents and collapses spaces.
func plain(s string) string {
	var b strings.Builder
	for _, r := range norm.NFKD.String(s) {
		if r > 0 && r < 0x80 {
			b.WriteRune(r)
		}
	}
	return squeeze(strings.ToLower(b.String()))
}

// noticeKey identifies a notice by its event, posting date and addressee.
func noticeKey(a object) string {
	fields := []string{plain(eventTitle(a.str("evento"))), plain(a.str("data_envio")), plain(a.str("parte_juizo"))}
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	parts := make([]string, len(fields))
	for i, f := range fields {
		b.Reset()
		_ = enc.Encode(f)
		parts[i] = strings.TrimSuffix(b.String(), "\n")
	}
	sum := sha256.Sum256([]byte("[" + strings.Join(parts, ", ") + "]"))
	return hex.EncodeToString(sum[:])
}

// parseDate reads the first dd/mm/yyyy of s in the office calendar.
func parseDate(s string) (time.Time, bool) {
	f := dateRe.FindString(s)
	if f == "" {
		return time.Time{}, false
	}
	t, err := time.ParseInLocation("02/01/2006", f, officeZone)
	return t, err == nil
}

func hasAppeal(notices []object) bool {
	return slices.ContainsFunc(notices, func(a object) bool { return a.str("origem_ato") == "recurso" })
}

// collectableAppeal reports whether a Projudi appeal has a link its files can be read from.
func collectableAppeal(system string, data object) bool {
	if system != "projudi" || !hasAppeal(data.objects("intimacoes")) {
		return false
	}
	u, err := url.Parse(data.str("url"))
	return err == nil && u.Scheme == "https" && u.Host == "projudi.tjpr.jus.br" && u.Path == "/projudi/processo/recursal/recurso.do" &&
		u.Fragment == "" && appealQueryRe.MatchString(u.RawQuery)
}

// listOnly reports whether the case can only be listed, not collected or acted on.
func listOnly(system string, data object, secondLevel bool) bool {
	return secondLevel || (system == "projudi" && hasAppeal(data.objects("intimacoes")) && !collectableAppeal(system, data))
}

// Cover is what the lists show about the case besides its notices.
type Cover struct {
	Class string `json:"classe"`
	Court string `json:"juizo"`
	Party string `json:"parte"`
}

func coverOf(system string, data object, courts map[string]string) Cover {
	var first object
	if n := data.objects("intimacoes"); len(n) > 0 {
		first = n[0]
	}
	c := data.obj("capa")
	if isEproc(system) {
		code := strings.TrimSpace(courtCodeRe.ReplaceAllString(first.str("juizo"), ""))
		return Cover{Class: firstOf(c.str("classe"), first.str("classe")), Court: firstOf(c.str("juizo"), courts[system+"|"+code], code)}
	}
	lines := first.strings("linhas")
	var party, court string
	if len(lines) > 0 {
		party = lines[0]
	}
	if len(lines) > 1 {
		court = lines[1]
	}
	return Cover{Class: c.str("classe"), Court: firstOf(c.str("juizo"), court), Party: firstOf(party, first.str("parte_juizo"))}
}

func firstOf(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

// NoticeWaiver is the waiver state of one notice, in the order of the case's notices.
type NoticeWaiver struct {
	Key     string  `json:"chave"`
	State   *string `json:"estado"`
	Receipt *string `json:"recibo"`
	Message string  `json:"mensagem"`
	Can     bool    `json:"pode"`
	Reason  string  `json:"motivo"`
}

// waiverBlock returns why no deadline of a Projudi case can be waived now, or "".
func waiverBlock(c *Case, notices []object, history []Waiver) string {
	if hasAppeal(notices) && (!collectableAppeal(c.System, c.data) || slices.ContainsFunc(notices, func(a object) bool { return a.str("situacao") != "cumprimento" })) {
		return "A renúncia de recurso exige ciência registrada no Projudi. Atualize a lista depois."
	}
	inState := func(states ...string) bool {
		return slices.ContainsFunc(history, func(w Waiver) bool { return slices.Contains(states, w.State) })
	}
	switch {
	case inState("incerto"):
		return waiverUncertain
	case inState("preparando", "enviando"):
		return "Já há uma renúncia em andamento neste processo. Aguarde o término para renunciar o próximo prazo."
	case c.Status != statusConcluido && c.Status != statusSemPeca:
		return "A renúncia exige uma análise concluída."
	case !c.analysisCurrent():
		return "A intimação mudou desde a análise. Colete e analise novamente."
	case len(notices) == 0 || slices.ContainsFunc(notices, func(a object) bool {
		return eventTitle(a.str("evento")) == "" || a.str("data_envio") == "" || a.str("parte_juizo") == ""
	}):
		return "A coleta não identificou o ato, a postagem e o destinatário de cada intimação."
	case c.FilingState != nil && *c.FilingState != "falhou":
		return "Já existe um protocolo de peça para esta intimação. Confira o histórico."
	}
	return ""
}

func noticeWaivers(c *Case, notices []object, history []Waiver) []NoticeWaiver {
	block := waiverBlock(c, notices, history)
	keys := make([]string, len(notices))
	count := map[string]int{}
	for i, a := range notices {
		keys[i] = noticeKey(a)
		count[keys[i]]++
	}
	// History comes newest first; the oldest record of a key wins, as in the robot.
	byKey := map[string]Waiver{}
	for _, w := range history {
		byKey[w.Key] = w
	}
	out := make([]NoticeWaiver, len(notices))
	for i, k := range keys {
		w, found := byKey[k]
		n := NoticeWaiver{Key: k}
		if found {
			n.State, n.Receipt, n.Message = &w.State, w.Receipt, w.Message
		}
		switch {
		case w.State == "cumprido":
			n.Reason = "O prazo já foi renunciado."
		case w.State == "incerto":
			n.Reason = waiverUncertain
		case w.State == "preparando" || w.State == "enviando":
			n.Reason = "Renúncia em andamento."
		case count[k] > 1:
			n.Reason = "A Mesa não permite distinguir esta intimação de outra igual no mesmo processo."
		case !c.Present && !w.Seen:
			n.Reason = "O processo saiu da lista. Atualize as intimações."
		default:
			n.Reason = block
		}
		n.Can = n.Reason == ""
		out[i] = n
	}
	return out
}

// waiverSummary fills the case with the state of its Projudi waivers.
func (c *Case) waiverSummary(notices []object, history []Waiver) {
	keys := map[string]bool{}
	for _, a := range notices {
		keys[noticeKey(a)] = true
	}
	var current []Waiver
	receipts := []string{}
	states := map[string]bool{}
	for _, w := range history {
		if w.State == "cumprido" && w.Version == c.Version {
			c.WaivedInVersion = true
		}
		if w.State == "incerto" {
			c.WaiverUncertain = true
		}
		if !keys[w.Key] {
			continue
		}
		// The app opened the notice and the waiver did not finish: the deadline is running.
		if c.Present && w.Seen && w.Receipt == nil && (w.State == "falhou" || w.State == "incerto") {
			c.DeadlineRunning = true
		}
		current = append(current, w)
		states[w.State] = true
		if w.Receipt != nil {
			receipts = append(receipts, *w.Receipt)
		}
	}
	state := ""
	for _, s := range []string{"enviando", "preparando", "incerto", "falhou"} {
		if states[s] {
			state = s
			break
		}
	}
	if state == "" && len(receipts) > 0 {
		state = "parcial"
		if len(receipts) == len(keys) {
			state = "cumprido"
		}
	}
	if state != "" {
		c.WaiverState = &state
	}
	for _, w := range current {
		if w.State == state {
			c.WaiverMessage = w.Message
			break
		}
	}
	c.WaiverReceipts = receipts
	c.NoticeWaivers = noticeWaivers(c, notices, history)
	c.CanWaive = slices.ContainsFunc(c.NoticeWaivers, func(n NoticeWaiver) bool { return n.Can })
}

// EprocWaiver is whether all deadlines of an eproc case can be waived.
type EprocWaiver struct {
	Can     bool   `json:"pode"`
	Reason  string `json:"motivo"`
	Current bool   `json:"atual"`
}

func eprocWaiver(c *Case, secondLevel bool) EprocWaiver {
	reason := ""
	switch {
	case secondLevel:
		reason = "A renúncia está disponível para intimações do eproc de primeiro grau."
	case c.FilingUncertain:
		reason = "O eproc pode ter recebido a petição. Confira o evento nos autos antes de autorizar outro envio."
	case c.Status != statusConcluido && c.Status != statusSemPeca:
		reason = "A renúncia exige uma análise concluída."
	case !c.Present:
		reason = "O processo saiu da lista do eproc. Atualize as intimações."
	case !c.analysisCurrent():
		reason = "A intimação mudou desde a análise. Colete e analise novamente."
	case c.FilingState != nil && *c.FilingState != "falhou":
		reason = "Já existe protocolo ou renúncia registrado ou em andamento para esta intimação."
	case len(c.data.objects("intimacoes")) == 0:
		reason = "A coleta não identificou as intimações do processo."
	}
	return EprocWaiver{Can: reason == "", Reason: reason, Current: c.EprocWaived}
}
