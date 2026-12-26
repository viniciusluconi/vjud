package aiagent

// Orvya lookups for the WhatsApp (paced) assistant. The assistant finds the person by the
// conversation's phone, confirms the identity (CPF, or full name plus another registered fact)
// before any lawsuit or agreement detail is released, then reads the lawsuits where the person is
// the debtor and their agreements. The only write is registrar_no_acordo: one observation line
// appended to the agreement activity with what the debtor informed (a payment date, a payment
// made). The assistant never creates or changes an agreement, its installments or their status.
// Any failure or incomplete record sends the case to the team.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	"github.com/abhinavxd/libredesk/internal/orvya"
	"github.com/jmoiron/sqlx/types"
)

const (
	orvyaStateTTL = 30 * 24 * time.Hour
	// orvyaMaxConfirmTries bounds identity attempts per conversation per day, so the tool cannot be
	// used to guess CPFs or names.
	orvyaMaxConfirmTries = 5

	orvyaUnavailableMsg = "FALHA_CONSULTA: o cadastro do escritório não respondeu agora. Não informe nenhum dado de processo, valor ou acordo e não invente nada. Se o que o devedor pediu não depende desses dados (dúvida de como funciona, pagar o boleto depois do vencimento, pedido para mudar o acordo), responda normalmente pelo manual e pare aí, sem dizer que vai conferir nada. Só se a resposta depender dos dados dele, diga numa frase curta que vai confirmar e te retorna por aqui até o próximo dia útil, e use acionar_equipe (execucao) informando que a consulta ao cadastro falhou."
	// orvyaMaxNotesPerDay bounds the observations one conversation writes to Orvya per day.
	orvyaMaxNotesPerDay = 3

	orvyaNeedIdentity = "IDENTIDADE_NAO_CONFIRMADA: confirme a identidade com confirmar_identidade antes de consultar processos ou acordos. Peça o CPF; se ele não souber ou o CPF não constar, peça o nome completo e o nome de quem está cobrando (o credor) ou o número do processo."
)

// SetWhatsAppTyping sets the hook that shows "typing..." on WhatsApp.
func (m *Manager) SetWhatsAppTyping(fn func(inboxID int, sourceID string)) { m.whatsAppTyping = fn }

// SetOrvya enables the Orvya lookups (and the agreement observation) for paced assistants.
func (m *Manager) SetOrvya(c *orvya.Client) { m.orvya = c }

// orvyaState is what the assistant learned about the person in one conversation.
type orvyaState struct {
	PhoneCandidates []string  `json:"phone_candidates,omitempty"`
	ConfirmedID     string    `json:"confirmed_id,omitempty"`
	ConfirmedName   string    `json:"confirmed_name,omitempty"`
	ConfirmedBy     string    `json:"confirmed_by,omitempty"`
	ConfirmedAt     time.Time `json:"confirmed_at,omitempty"`
	Tries           int       `json:"tries,omitempty"`
	TriesDay        string    `json:"tries_day,omitempty"`
	// Notes counts the observations written to Orvya on NotesDay; NoteTexts avoids writing the
	// same one twice.
	Notes     int      `json:"notes,omitempty"`
	NotesDay  string   `json:"notes_day,omitempty"`
	NoteTexts []string `json:"note_texts,omitempty"`
	// ContactNamed is the Orvya name the contact was given, so it is renamed once.
	ContactNamed string `json:"contact_named,omitempty"`
}

// orvyaStore keeps orvyaState per conversation: Redis for real conversations, memory for previews.
type orvyaStore struct {
	m      *Manager
	convID int
	mu     sync.Mutex
	mem    *orvyaState
}

func orvyaStateKey(convID int) string { return "libredesk:ai:orvya:state:" + strconv.Itoa(convID) }

func (s *orvyaStore) load() orvyaState {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.mem != nil {
		return *s.mem
	}
	var st orvyaState
	if s.convID == 0 || s.m.redis == nil {
		s.mem = &st
		return st
	}
	c, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if raw, err := s.m.redis.Get(c, orvyaStateKey(s.convID)).Bytes(); err == nil {
		_ = json.Unmarshal(raw, &st)
	}
	return st
}

func (s *orvyaStore) save(st orvyaState) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.convID == 0 || s.m.redis == nil {
		s.mem = &st
		return
	}
	raw, _ := json.Marshal(st)
	c, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := s.m.redis.Set(c, orvyaStateKey(s.convID), raw, orvyaStateTTL).Err(); err != nil {
		s.m.lo.Error("error saving orvya state", "conversation_id", s.convID, "error", err)
	}
}

// orvyaHooks are the side effects of the Orvya tools in a real conversation; previews leave them nil.
type orvyaHooks struct {
	// teamNote leaves a "registro" note in the conversation for each observation written to Orvya.
	teamNote func(n teamNoteContent)
	// nameContact gives the conversation's contact the name registered in Orvya once the identity
	// is confirmed, so both systems show the same person.
	nameContact func(orvyaName string) error
}

// orvyaTools returns the Orvya tools, or nil when the integration is off or the assistant is not
// in quick-reply mode (the new WhatsApp mode, whose instructions know these tools). convID 0 keeps
// the state in memory and writes nothing to Orvya (previews); contactPhone is the conversation's
// WhatsApp number.
func (m *Manager) orvyaTools(a models.Assistant, convID int, contactPhone string, outcome *runOutcome, hooks orvyaHooks) []ai.Tool {
	if m.orvya == nil || !a.Pacing.QuickReplies() {
		return nil
	}
	env := &orvyaEnv{m: m, store: &orvyaStore{m: m, convID: convID}, phone: contactPhone, outcome: outcome, convID: convID, hooks: hooks}
	return []ai.Tool{
		&orvyaPhoneTool{env},
		&orvyaConfirmTool{env},
		&orvyaLawsuitsTool{env},
		&orvyaAgreementTool{env},
		&orvyaNoteTool{env},
	}
}

type orvyaEnv struct {
	m       *Manager
	store   *orvyaStore
	phone   string
	outcome *runOutcome
	convID  int
	hooks   orvyaHooks
}

// now is the moment in the office's time zone: in the evening it is already tomorrow in UTC, and an
// installment due today would look overdue.
func (e *orvyaEnv) now(ctx context.Context) time.Time {
	return ai.NowFrom(ctx, time.Now()).In(e.m.ai.WorkspaceLocation())
}

func (e *orvyaEnv) trace(s string) {
	if e.outcome != nil {
		e.outcome.trace = append(e.outcome.trace, s)
	}
}

func (e *orvyaEnv) unavailable(tool string, err error) (string, error) {
	e.m.lo.Error("orvya lookup failed", "tool", tool, "conversation_id", e.convID, "error", err)
	e.trace(tool + ": falha na consulta ao Orvya")
	return orvyaUnavailableMsg, nil
}

func (e *orvyaEnv) confirmed(ctx context.Context) (orvya.Person, bool, error) {
	st := e.store.load()
	if st.ConfirmedID == "" {
		return orvya.Person{}, false, nil
	}
	p, ok, err := e.m.orvya.PersonByID(ctx, st.ConfirmedID)
	if err == nil && ok {
		e.nameContact(p.Name)
	}
	return p, ok, err
}

// nameContact renames the contact after the person confirmed in Orvya, once per conversation.
// Conversations confirmed before this existed get the name on their next lookup.
func (e *orvyaEnv) nameContact(name string) {
	if e.hooks.nameContact == nil || strings.TrimSpace(name) == "" {
		return
	}
	st := e.store.load()
	if st.ContactNamed == name {
		return
	}
	if err := e.hooks.nameContact(name); err != nil {
		e.m.lo.Error("error naming contact after orvya", "conversation_id", e.convID, "error", err)
		return
	}
	st.ContactNamed = name
	e.store.save(st)
	e.trace("contato renomeado com o nome do cadastro")
}

// ---------------------------------------------------------------------------------------------

type orvyaPhoneTool struct{ *orvyaEnv }

func (t *orvyaPhoneTool) Name() string { return "buscar_pessoa_por_telefone" }

func (t *orvyaPhoneTool) Description() string {
	return "Procura no cadastro do escritório a pessoa ligada a um telefone (sem o campo, usa o número desta conversa). Devolve só quantos cadastros existem e o primeiro nome: não confirma identidade. Use no início do atendimento."
}

func (t *orvyaPhoneTool) Parameters() types.JSONText {
	return types.JSONText(`{"type":"object","properties":{"telefone":{"type":"string","description":"Outro número informado pelo devedor, com DDD. Deixe vazio para usar o número desta conversa."}}}`)
}

func (t *orvyaPhoneTool) Execute(ctx context.Context, args string) (string, error) {
	var in struct {
		Telefone string `json:"telefone"`
	}
	_ = json.Unmarshal([]byte(args), &in)
	phone := strings.TrimSpace(in.Telefone)
	if phone == "" {
		phone = t.phone
	}
	st := t.store.load()
	if st.ConfirmedID != "" {
		t.trace("buscar_pessoa_por_telefone: identidade já confirmada")
		return "Identidade já confirmada nesta conversa: " + st.ConfirmedName + ". Use buscar_processos_da_pessoa.", nil
	}
	people, err := t.m.orvya.FindByPhone(ctx, phone)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	st.PhoneCandidates = nil
	names := make([]string, 0, len(people))
	for _, p := range people {
		st.PhoneCandidates = append(st.PhoneCandidates, p.ID)
		names = append(names, orvya.FirstName(p.Name))
	}
	t.store.save(st)
	t.m.lo.Info("orvya phone lookup", "conversation_id", t.convID, "matches", len(people))
	t.trace(fmt.Sprintf("buscar_pessoa_por_telefone: %d cadastro(s)", len(people)))
	switch len(people) {
	case 0:
		return "Nenhum cadastro com este telefone. Para localizar, peça o nome completo e o CPF e use confirmar_identidade.", nil
	case 1:
		return "1 cadastro com este telefone (primeiro nome: " + names[0] + "). O telefone pode ser de parente ou de outra pessoa: antes de falar de processo, valores ou acordo, peça o CPF e use confirmar_identidade.", nil
	default:
		return fmt.Sprintf("%d cadastros ligados a este telefone (primeiros nomes: %s). Peça o nome completo e o CPF e use confirmar_identidade.", len(people), strings.Join(names, ", ")), nil
	}
}

// ---------------------------------------------------------------------------------------------

type orvyaConfirmTool struct{ *orvyaEnv }

func (t *orvyaConfirmTool) Name() string { return "confirmar_identidade" }

func (t *orvyaConfirmTool) Description() string {
	return "Confirma quem está falando, comparando com o cadastro do escritório. Use o CPF que o devedor informou. Se ele não tiver o CPF à mão ou o CPF não constar no cadastro, use o nome completo dele junto com outro dado: o nome de quem está cobrando (credor), o número do processo ou a data de nascimento. Nunca diga ao devedor quais dados constam no cadastro."
}

func (t *orvyaConfirmTool) Parameters() types.JSONText {
	return types.JSONText(`{"type":"object","properties":{
		"cpf":{"type":"string","description":"CPF informado pelo devedor nesta conversa (só se ele informou)."},
		"nome_completo":{"type":"string","description":"Nome completo informado pelo devedor nesta conversa."},
		"dado_adicional":{"type":"string","description":"Outro dado informado pelo devedor: nome de quem está cobrando, número do processo ou data de nascimento (dd/mm/aaaa)."}
	}}`)
}

func (t *orvyaConfirmTool) Execute(ctx context.Context, args string) (string, error) {
	var in struct {
		CPF   string `json:"cpf"`
		Nome  string `json:"nome_completo"`
		Extra string `json:"dado_adicional"`
	}
	_ = json.Unmarshal([]byte(args), &in)
	st := t.store.load()
	if st.ConfirmedID != "" {
		return "Identidade já confirmada nesta conversa: " + st.ConfirmedName + ".", nil
	}
	today := t.now(ctx).Format("2006-01-02")
	if st.TriesDay != today {
		st.Tries, st.TriesDay = 0, today
	}
	if st.Tries >= orvyaMaxConfirmTries {
		t.trace("confirmar_identidade: limite de tentativas")
		return "LIMITE_DE_TENTATIVAS: não tente de novo hoje. Diga ao devedor que a equipe vai conferir o cadastro e retorna por aqui, e use acionar_equipe (decisao) com o motivo 'identidade não confirmada'.", nil
	}

	person, method, err := t.match(ctx, in.CPF, in.Nome, in.Extra, st.PhoneCandidates)
	if err != nil {
		if errors.Is(err, orvya.ErrUnavailable) {
			return t.unavailable(t.Name(), err)
		}
		return "", err
	}
	if person == nil {
		st.Tries++
		t.store.save(st)
		t.m.lo.Info("orvya identity not confirmed", "conversation_id", t.convID, "try", st.Tries, "reason", method)
		t.trace("confirmar_identidade: não confirmada (" + method + ")")
		left := orvyaMaxConfirmTries - st.Tries
		msg := "NAO_CONFIRMADA: os dados não conferem com o cadastro (" + method + "). Não fale de processo, valores ou acordo. "
		if left <= 2 {
			msg += "Se não confirmar na próxima tentativa, diga que a equipe vai conferir o cadastro e use acionar_equipe (decisao) com o motivo 'identidade não confirmada'."
		} else {
			msg += "Peça para conferir o dado com gentileza, sem dizer qual dado diverge."
		}
		return msg, nil
	}
	st.ConfirmedID, st.ConfirmedName, st.ConfirmedBy, st.ConfirmedAt = person.ID, person.Name, method, time.Now()
	t.store.save(st)
	t.m.lo.Info("orvya identity confirmed", "conversation_id", t.convID, "method", method)
	t.trace("confirmar_identidade: confirmada por " + method)
	t.nameContact(person.Name)
	return "CONFIRMADA (" + method + "): " + person.Name + ". Agora use buscar_processos_da_pessoa.", nil
}

// match returns the confirmed person, or nil with the reason.
func (t *orvyaConfirmTool) match(ctx context.Context, cpf, name, extra string, phoneCands []string) (*orvya.Person, string, error) {
	cpfDigits := onlyDigitsStr(cpf)
	if len(cpfDigits) == 11 {
		byCPF, err := t.m.orvya.FindByCPF(ctx, cpfDigits)
		if err != nil {
			return nil, "", err
		}
		switch {
		case len(byCPF) == 1:
			return &byCPF[0], "CPF", nil
		case len(byCPF) > 1:
			want := orvya.NormalizeName(name)
			for i := range byCPF {
				if want != "" && orvya.NormalizeName(byCPF[i].Name) == want {
					return &byCPF[i], "CPF e nome", nil
				}
			}
			return nil, "CPF com mais de um cadastro; peça também o nome completo", nil
		}
	} else if strings.TrimSpace(cpf) != "" {
		return nil, "CPF incompleto", nil
	}

	if orvya.NormalizeName(name) == "" || len(strings.Fields(orvya.NormalizeName(name))) < 2 {
		if len(cpfDigits) == 11 {
			return nil, "CPF não localizado; peça o nome completo e o nome de quem está cobrando", nil
		}
		return nil, "falta o nome completo", nil
	}
	byName, err := t.m.orvya.FindByFullName(ctx, name)
	if err != nil {
		return nil, "", err
	}
	if len(byName) == 0 {
		return nil, "nome não localizado", nil
	}
	// A CPF given by the debtor that differs from a registered one is a mismatch, never a pass.
	if len(cpfDigits) == 11 {
		kept := byName[:0]
		for _, p := range byName {
			if p.CPF == "" {
				kept = append(kept, p)
			}
		}
		byName = kept
		if len(byName) == 0 {
			return nil, "CPF não confere", nil
		}
	}
	if strings.TrimSpace(extra) == "" {
		return nil, "falta outro dado: nome de quem está cobrando, número do processo ou data de nascimento", nil
	}
	var passed []orvya.Person
	for _, p := range byName {
		ok, err := t.extraMatches(ctx, p, extra)
		if err != nil {
			return nil, "", err
		}
		if ok {
			passed = append(passed, p)
		}
	}
	if len(passed) == 1 {
		return &passed[0], "nome completo e dado do processo", nil
	}
	if len(passed) > 1 {
		return nil, "mais de um cadastro com estes dados; peça o CPF", nil
	}
	return nil, "dado adicional não confere", nil
}

var orvyaWeakWords = map[string]bool{
	"ltda": true, "eireli": true, "epp": true, "me": true, "sa": true, "s": true, "a": true, "de": true, "da": true,
	"do": true, "dos": true, "das": true, "e": true, "comercio": true, "servicos": true, "banco": true,
	"credito": true, "financeira": true, "loja": true, "lojas": true, "empresa": true, "industria": true,
	"cia": true, "companhia": true, "grupo": true, "brasil": true, "transportes": true, "distribuidora": true,
}

// extraMatches checks the extra fact against the person's record and debtor lawsuits.
func (t *orvyaConfirmTool) extraMatches(ctx context.Context, p orvya.Person, extra string) (bool, error) {
	digits := onlyDigitsStr(extra)
	if p.BirthDate != nil && len(digits) == 8 && onlyDigitsStr(*p.BirthDate) == digits {
		return true, nil
	}
	ls, err := t.m.orvya.LawsuitsAsDebtor(ctx, p.ID)
	if err != nil {
		return false, err
	}
	norm := orvya.NormalizeName(extra)
	for _, l := range ls {
		if len(digits) >= 7 && l.Number != nil && strings.Contains(onlyDigitsStr(*l.Number), digits) {
			return true, nil
		}
		for _, party := range l.Parties {
			if party.Pole != "ACTIVE" {
				continue
			}
			pn := orvya.NormalizeName(party.Name)
			if norm != "" && len(norm) >= 4 && (strings.Contains(pn, norm) || strings.Contains(norm, pn)) {
				return true, nil
			}
			for _, w := range strings.Fields(norm) {
				if len(w) >= 4 && !orvyaWeakWords[w] && containsWord(pn, w) {
					return true, nil
				}
			}
		}
	}
	return false, nil
}

func containsWord(s, w string) bool {
	for _, f := range strings.Fields(s) {
		if f == w {
			return true
		}
	}
	return false
}

func onlyDigitsStr(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ---------------------------------------------------------------------------------------------

type orvyaLawsuitsTool struct{ *orvyaEnv }

func (t *orvyaLawsuitsTool) Name() string { return "buscar_processos_da_pessoa" }

func (t *orvyaLawsuitsTool) Description() string {
	return "Lista os processos em que a pessoa confirmada é a parte cobrada: número, quem cobra, valor da causa, data de distribuição, vara e se há acordo registrado. Só funciona depois de confirmar_identidade."
}

func (t *orvyaLawsuitsTool) Parameters() types.JSONText {
	return types.JSONText(`{"type":"object","properties":{}}`)
}

func (t *orvyaLawsuitsTool) Execute(ctx context.Context, _ string) (string, error) {
	p, ok, err := t.confirmed(ctx)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	if !ok {
		return orvyaNeedIdentity, nil
	}
	ls, err := t.m.orvya.LawsuitsAsDebtor(ctx, p.ID)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	t.trace(fmt.Sprintf("buscar_processos_da_pessoa: %d processo(s)", len(ls)))
	t.m.lo.Info("orvya lawsuits lookup", "conversation_id", t.convID, "lawsuits", len(ls))
	if len(ls) == 0 {
		return "Nenhum processo em que " + p.Name + " seja a parte cobrada. Não informe nada sobre processos. Se ele perguntou sobre o processo, o acordo ou quanto deve, diga numa frase que vai conferir e te retorna por aqui até o próximo dia útil, e use acionar_equipe (execucao) dizendo que o cadastro não mostra processo dele como parte cobrada.", nil
	}
	ids := make([]string, len(ls))
	for i, l := range ls {
		ids[i] = l.ID
	}
	ags, err := t.m.orvya.AgreementsOf(ctx, ids)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	agCount := map[string][]string{}
	for _, a := range ags {
		agCount[a.LawsuitID] = append(agCount[a.LawsuitID], agreementStatusPT(a.Status))
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Processos de %s (parte cobrada):\n", p.Name)
	for i, l := range ls {
		var creditors []string
		for _, party := range l.Parties {
			if party.Pole == "ACTIVE" {
				creditors = append(creditors, party.Name)
			}
		}
		fmt.Fprintf(&b, "%d) processo %s · quem cobra: %s · valor da causa: %s · distribuído em %s · %s · situação: %s",
			i+1, lawsuitNumber(l.Number), orDashList(creditors), moneyOr(l.ClaimValue), strOr(l.Distributed, "data não informada"),
			strings.TrimSpace(strOr(l.Division, "")+" "+strOr(l.Forum, "")), lawsuitStatusPT(l.Status))
		if st := agCount[l.ID]; len(st) > 0 {
			fmt.Fprintf(&b, " · acordo registrado (%s): use buscar_acordo", strings.Join(st, ", "))
		} else {
			b.WriteString(" · sem acordo registrado")
		}
		b.WriteString("\n")
	}
	b.WriteString("O valor da causa é o valor pedido no início do processo, não um valor atualizado. Só o use numa proposta se as instruções do escritório autorizarem você a negociar, dentro dos limites delas; sem essa autorização, não o apresente como proposta. Nunca calcule valor atualizado.")
	return b.String(), nil
}

// ---------------------------------------------------------------------------------------------

type orvyaAgreementTool struct{ *orvyaEnv }

func (t *orvyaAgreementTool) Name() string { return "buscar_acordo" }

func (t *orvyaAgreementTool) Description() string {
	return "Mostra o acordo registrado de um processo da pessoa confirmada: parcelas, vencimentos, valores e quais estão pagas ou em aberto. Só leitura: não cria nem altera acordo. Só funciona depois de confirmar_identidade."
}

func (t *orvyaAgreementTool) Parameters() types.JSONText {
	return types.JSONText(`{"type":"object","properties":{"numero_processo":{"type":"string","description":"Número do processo, como veio de buscar_processos_da_pessoa. Vazio para todos os processos da pessoa."}}}`)
}

func (t *orvyaAgreementTool) Execute(ctx context.Context, args string) (string, error) {
	var in struct {
		Numero string `json:"numero_processo"`
	}
	_ = json.Unmarshal([]byte(args), &in)
	p, ok, err := t.confirmed(ctx)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	if !ok {
		return orvyaNeedIdentity, nil
	}
	ls, err := t.m.orvya.LawsuitsAsDebtor(ctx, p.ID)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	want := onlyDigitsStr(in.Numero)
	numberOf := map[string]string{}
	var ids []string
	for _, l := range ls {
		n := lawsuitNumber(l.Number)
		if want != "" && (l.Number == nil || !strings.Contains(onlyDigitsStr(*l.Number), want)) {
			continue
		}
		numberOf[l.ID] = n
		ids = append(ids, l.ID)
	}
	if len(ids) == 0 {
		t.trace("buscar_acordo: processo não é desta pessoa")
		return "Nenhum processo da pessoa confirmada com esse número. Não fale de processo de outra pessoa.", nil
	}
	ags, err := t.m.orvya.AgreementsOf(ctx, ids)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	t.m.lo.Info("orvya agreement lookup", "conversation_id", t.convID, "agreements", len(ags))
	if len(ags) == 0 {
		t.trace("buscar_acordo: sem acordo registrado")
		return "Sem acordo registrado para este processo. Se ele quiser fazer acordo e as instruções do escritório autorizarem você a negociar, negocie dentro dos limites delas; sem essa autorização, diga que vai pedir para a equipe enviar a proposta e use acionar_equipe (execucao).", nil
	}
	return describeAgreements(ags, numberOf, t.now(ctx), t.trace), nil
}

func describeAgreements(ags []orvya.Agreement, numberOf map[string]string, now time.Time, trace func(string)) string {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	openByLawsuit := map[string]int{}
	for _, a := range ags {
		if a.Status == "OPEN" {
			openByLawsuit[a.LawsuitID]++
		}
	}
	var b strings.Builder
	incomplete := false
	for _, a := range ags {
		orvya.SortInstallments(a.Installments)
		// A closed or canceled agreement next to the one agreement in progress on the same lawsuit is an
		// older copy the office replaced: its installments are stale, so only the current one is described.
		if a.Status != "OPEN" && openByLawsuit[a.LawsuitID] == 1 {
			fmt.Fprintf(&b, "Acordo anterior do processo %s · %s · registrado em %s: substituído pelo acordo em andamento deste processo. Não use nem cite parcelas ou valores dele; vale só o acordo em andamento.\n", numberOf[a.LawsuitID], agreementStatusPT(a.Status), a.CreatedAt)
			continue
		}
		problems := a.Problems
		if openByLawsuit[a.LawsuitID] > 1 && a.Status == "OPEN" {
			problems = append(problems, "mais de um acordo em andamento no mesmo processo")
		}
		fmt.Fprintf(&b, "Acordo do processo %s · %s · registrado em %s\n", numberOf[a.LawsuitID], agreementStatusPT(a.Status), a.CreatedAt)
		if len(problems) > 0 {
			incomplete = true
			fmt.Fprintf(&b, "DADOS_INCOMPLETOS: a leitura automática não conseguiu ler com segurança as parcelas deste acordo no cadastro: %s. Não informe parcelas, valores nem situação deste acordo. "+
				"Se o devedor perguntou algo que depende desses dados (qual parcela está em aberto, quanto falta, valor ou vencimento de uma parcela), diga numa frase que vai confirmar e te retorna por aqui até o próximo dia útil, e use acionar_equipe (execucao) com exatamente este motivo, sem dizer que o acordo está errado ou incompleto. "+
				"Se o que ele pediu não depende disso (pagar o boleto depois do vencimento, pedido para mudar o acordo, dúvida de como funciona), responda normalmente pelo manual e pare aí: não diga que vai conferir nada e não acione a equipe por causa disto.\n", strings.Join(problems, "; "))
			continue
		}
		var total, paid, open, overdue int64
		var nPaid, nOpen, nOverdue int
		var next *orvya.Installment
		for i := range a.Installments {
			in := &a.Installments[i]
			total += in.Cents
			label := in.Due
			if in.Number > 0 {
				label = fmt.Sprintf("parcela %02d, vencimento %s", in.Number, in.Due)
			}
			fmt.Fprintf(&b, "- %s, %s, %s\n", label, in.Value, in.Status)
			switch in.Status {
			case "paga":
				paid += in.Cents
				nPaid++
			case "em aberto":
				open += in.Cents
				nOpen++
				if !in.DueDate.IsZero() && in.DueDate.Before(today) {
					overdue += in.Cents
					nOverdue++
				} else if next == nil {
					next = in
				}
			}
		}
		fmt.Fprintf(&b, "Total do acordo: %s em %d parcela(s). Pagas: %d (%s). Em aberto: %d (%s)", orvya.FormatBRL(total), len(a.Installments), nPaid, orvya.FormatBRL(paid), nOpen, orvya.FormatBRL(open))
		if nOverdue > 0 {
			fmt.Fprintf(&b, ", das quais %d vencida(s) (%s)", nOverdue, orvya.FormatBRL(overdue))
		}
		b.WriteString(".")
		if next != nil {
			fmt.Fprintf(&b, " Próxima a vencer: %s, %s.", next.Due, next.Value)
		}
		b.WriteString("\n")
	}
	b.WriteString("Use estes dados só para informar. Parcela 'paga' é a registrada pela equipe; comprovante novo ainda não aparece aqui. Se o devedor só informar algo sobre o acordo (data em que vai pagar, mesmo depois do vencimento, ou pagamento que fez), use registrar_no_acordo. Pedido que precisa de resposta do escritório (desconto, novo parcelamento, mudar valor, 'pode ser?'): o acordo já registrado você não negocia; diga que vai passar para a equipe e use acionar_equipe (decisao).")
	if trace != nil {
		if incomplete {
			trace("buscar_acordo: dados incompletos")
		} else {
			trace(fmt.Sprintf("buscar_acordo: %d acordo(s)", len(ags)))
		}
	}
	return b.String()
}

// ---------------------------------------------------------------------------------------------

type orvyaNoteTool struct{ *orvyaEnv }

func (t *orvyaNoteTool) Name() string { return "registrar_no_acordo" }

func (t *orvyaNoteTool) Description() string {
	return "Registra nas observações do acordo, no cadastro do escritório, uma informação que o devedor deu sobre o acordo: data em que vai pagar uma parcela (inclusive depois do vencimento), pagamento que diz ter feito ou comprovante enviado, ou outro aviso direto sobre o acordo. Só acrescenta uma observação: não muda parcela, data, valor nem situação, e não vale como aceite do escritório. Só funciona depois de confirmar_identidade e com acordo registrado."
}

func (t *orvyaNoteTool) Parameters() types.JSONText {
	return types.JSONText(`{"type":"object","properties":{
		"numero_processo":{"type":"string","description":"Número do processo do acordo, como veio de buscar_processos_da_pessoa. Pode ficar vazio se a pessoa tem um só acordo."},
		"observacao":{"type":"string","description":"O que o devedor informou, numa ou duas frases objetivas em terceira pessoa, com parcela, datas e valores como ele disse e o motivo, se deu. Ex.: 'Devedora informou que vai pagar a parcela 02 (venc. 22/11/2026, R$ 240,00) em 09/01/2027, quando receber dinheiro do pai.' ou 'Devedor informou que pagou a parcela 03 (R$ 185,00) em 10/12/2026 e enviou o comprovante pelo WhatsApp.'"}
	},"required":["observacao"]}`)
}

// orvyaNoteFallback is what the assistant does when the observation could not be written.
const orvyaNoteFallback = " Não diga que registrou no sistema. Use acionar_equipe (registro) com a informação do devedor e o motivo da falha, e responda ao devedor só que recebeu a informação (ex.: \"Anotado, obrigado por avisar.\"), sem prometer retorno."

func (t *orvyaNoteTool) Execute(ctx context.Context, args string) (string, error) {
	var in struct {
		Numero     string `json:"numero_processo"`
		Observacao string `json:"observacao"`
	}
	_ = json.Unmarshal([]byte(args), &in)
	text := strings.Join(strings.Fields(in.Observacao), " ")
	if len([]rune(text)) < 15 {
		return "OBSERVACAO_VAZIA: escreva em observacao o que o devedor informou (parcela, data, valor, motivo) e chame de novo.", nil
	}
	if r := []rune(text); len(r) > 500 {
		text = string(r[:500])
	}
	p, ok, err := t.confirmed(ctx)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	if !ok {
		return orvyaNeedIdentity, nil
	}

	st := t.store.load()
	today := t.now(ctx).Format("2006-01-02")
	if st.NotesDay != today {
		st.Notes, st.NotesDay, st.NoteTexts = 0, today, nil
	}
	for _, prev := range st.NoteTexts {
		if strings.EqualFold(prev, text) {
			t.trace("registrar_no_acordo: já registrado")
			return "JA_REGISTRADO: esta informação já foi registrada no acordo nesta conversa. Não registre de novo; se precisar, diga ao devedor que já está registrado.", nil
		}
	}
	if st.Notes >= orvyaMaxNotesPerDay {
		t.trace("registrar_no_acordo: limite do dia")
		return "LIMITE_DE_REGISTROS: o limite de registros desta conversa hoje foi atingido." + orvyaNoteFallback, nil
	}

	ls, err := t.m.orvya.LawsuitsAsDebtor(ctx, p.ID)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	want := onlyDigitsStr(in.Numero)
	numberOf := map[string]string{}
	var ids []string
	for _, l := range ls {
		if want != "" && (l.Number == nil || !strings.Contains(onlyDigitsStr(*l.Number), want)) {
			continue
		}
		numberOf[l.ID] = lawsuitNumber(l.Number)
		ids = append(ids, l.ID)
	}
	if len(ids) == 0 {
		t.trace("registrar_no_acordo: processo não é desta pessoa")
		return "PROCESSO_NAO_ENCONTRADO: nenhum processo da pessoa confirmada com esse número. Não fale de processo de outra pessoa." + orvyaNoteFallback, nil
	}
	ags, err := t.m.orvya.AgreementsOf(ctx, ids)
	if err != nil {
		return t.unavailable(t.Name(), err)
	}
	target, choices := pickAgreementForNote(ags)
	switch {
	case target == nil && len(choices) > 1:
		nums := make([]string, 0, len(choices))
		for _, a := range choices {
			nums = append(nums, numberOf[a.LawsuitID])
		}
		t.trace("registrar_no_acordo: mais de um acordo")
		return "MAIS_DE_UM_ACORDO: a pessoa tem acordo em mais de um processo (" + strings.Join(nums, "; ") + "). Se não estiver claro de qual ele fala, pergunte citando quem cobra; depois chame de novo com numero_processo.", nil
	case target == nil:
		t.trace("registrar_no_acordo: sem acordo registrado")
		return "SEM_ACORDO: não há acordo registrado para registrar a informação." + orvyaNoteFallback, nil
	}
	number := numberOf[target.LawsuitID]

	if t.convID == 0 {
		// Previews and simulations never write to Orvya.
		st.Notes++
		st.NoteTexts = append(st.NoteTexts, text)
		t.store.save(st)
		t.trace("registrar_no_acordo: simulação, processo " + number)
		if t.outcome != nil {
			t.outcome.previewNotes = append(t.outcome.previewNotes, "ORVYA (SIMULAÇÃO, NADA GRAVADO)\nObservação no acordo do processo "+number+": "+text)
		}
		return orvyaNoteDone(number), nil
	}

	line, err := t.m.orvya.AddAgreementNote(ctx, target.ID, text)
	if err != nil {
		t.m.lo.Error("orvya agreement note failed", "conversation_id", t.convID, "agreement_id", target.ID, "error", err)
		if errors.Is(err, orvya.ErrNoteRejected) {
			t.trace("registrar_no_acordo: recusado pelo Orvya")
			return "REGISTRO_RECUSADO (" + strings.TrimPrefix(err.Error(), orvya.ErrNoteRejected.Error()+": ") + ")." + orvyaNoteFallback, nil
		}
		t.trace("registrar_no_acordo: falha ao gravar no Orvya")
		return "FALHA_REGISTRO: não foi possível gravar no cadastro agora." + orvyaNoteFallback, nil
	}
	st.Notes++
	st.NoteTexts = append(st.NoteTexts, text)
	t.store.save(st)
	t.m.lo.Info("orvya agreement note written", "conversation_id", t.convID, "agreement_id", target.ID)
	t.trace("registrar_no_acordo: registrado no acordo do processo " + number)
	if t.hooks.teamNote != nil {
		t.hooks.teamNote(teamNoteContent{
			Kind:  noteUrgencyRegister,
			Lines: []noteLine{{Label: "Registrado no Orvya", Text: "observações do acordo do processo " + number}},
			Quote: line,
		})
	}
	return orvyaNoteDone(number), nil
}

func orvyaNoteDone(number string) string {
	return "REGISTRADO nas observações do acordo do processo " + number + ". Diga ao devedor, numa frase curta, que deixou isso registrado no sistema (ex.: \"Deixei registrado aqui no sistema.\"). Não prometa retorno nem prazo, não diga que a equipe vai analisar e não use acionar_equipe por causa desta informação. Registrar não é aceitar: nunca diga que a nova data ou o pagamento está aceito, confirmado ou baixado."
}

// pickAgreementForNote returns the agreement to annotate: the only one in progress, or the only
// one at all. With several candidates it returns them so the assistant asks which lawsuit.
func pickAgreementForNote(ags []orvya.Agreement) (*orvya.Agreement, []orvya.Agreement) {
	var open []orvya.Agreement
	for _, a := range ags {
		if a.Status == "OPEN" {
			open = append(open, a)
		}
	}
	switch {
	case len(open) == 1:
		return &open[0], nil
	case len(open) > 1:
		return nil, open
	case len(ags) == 1:
		return &ags[0], nil
	}
	return nil, ags
}

func agreementStatusPT(s string) string {
	switch s {
	case "OPEN":
		return "em andamento"
	case "DONE":
		return "encerrado"
	case "CANCELED":
		return "cancelado"
	}
	return "situação não informada"
}

func lawsuitStatusPT(s string) string {
	switch s {
	case "ACTIVE":
		return "em andamento"
	case "CLOSED":
		return "encerrado"
	}
	return "não informada"
}

// lawsuitNumber is the lawsuit number with the CNJ mask, as the team reads it.
func lawsuitNumber(p *string) string {
	return orvya.FormatCNJ(strOr(p, "sem número"))
}

func strOr(p *string, def string) string {
	if p == nil || strings.TrimSpace(*p) == "" {
		return def
	}
	return strings.TrimSpace(*p)
}

func moneyOr(v *float64) string {
	if v == nil || *v <= 0 {
		return "não informado"
	}
	return orvya.FormatBRL(int64(*v*100 + 0.5))
}

func orDashList(s []string) string {
	if len(s) == 0 {
		return "não informado"
	}
	return strings.Join(s, ", ")
}
