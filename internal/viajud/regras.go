package viajud

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

const (
	maxRuleText  = 2000
	maxRuleScope = 60
	maxNewRules  = 5
	ruleTimeout  = 10 * time.Minute
)

var baseScopes = []string{"Geral", "Projudi", "eproc", "Cumprimento de sentença e execução", "Juizado Especial", "Recursos", "Cálculos", "Mensagens e relatórios"}

// Rule is something the office taught, followed by every later petition in its scope.
type Rule struct {
	ID        int64      `db:"id" json:"id"`
	Text      string     `db:"texto" json:"texto"`
	Scope     string     `db:"escopo" json:"escopo"`
	Active    bool       `db:"ativo" json:"ativo"`
	UserID    *int       `db:"usuario_id" json:"usuario_id"`
	Author    *string    `db:"autor" json:"autor"`
	Origin    *string    `db:"origem" json:"origem"`
	CreatedAt *time.Time `db:"criado_em" json:"criado_em"`
}

// Rules are the rules and the scopes in use.
type Rules struct {
	Rules  []Rule   `json:"regras"`
	Scopes []string `json:"escopos"`
}

func (m *Manager) rules(onlyActive bool) ([]Rule, error) {
	out := []Rule{}
	err := m.db.Select(&out, `
		SELECT r.id, r.texto, COALESCE(NULLIF(r.escopo, ''), 'Geral') AS escopo, r.ativo = 1 AS ativo, r.usuario_id, u.nome AS autor, r.origem, r.criado_em
		FROM viajud.regras r LEFT JOIN viajud.usuarios u ON u.id = r.usuario_id WHERE r.ativo = 1 OR NOT $1 ORDER BY r.id`, onlyActive)
	return out, err
}

func scopesOf(rules []Rule) []string {
	out := slices.Clone(baseScopes)
	for _, r := range rules {
		if !slices.Contains(out, r.Scope) {
			out = append(out, r.Scope)
		}
	}
	return out
}

// GetRules returns every rule, active or not.
func (m *Manager) GetRules() (Rules, error) {
	rules, err := m.rules(false)
	if err != nil {
		return Rules{}, m.dbError("fetching viajud rules", err)
	}
	return Rules{Rules: rules, Scopes: scopesOf(rules)}, nil
}

// activeRules is the text of the rules in force, for the AI. It is empty when there are none.
func (m *Manager) activeRules() (string, error) {
	rules, err := m.rules(true)
	if err != nil || len(rules) == 0 {
		return "", err
	}
	lines := []string{"# REGRAS APRENDIDAS COM O ESCRITÓRIO", "",
		"Têm a mesma força do 07 e prevalecem sobre os demais arquivos e os modelos. Em conflito entre regras, vale a mais recente. Aplique cada regra só no escopo indicado.", ""}
	for _, r := range rules {
		date := ""
		if r.CreatedAt != nil {
			date = " (" + r.CreatedAt.In(officeZone).Format("02/01/2006") + ")"
		}
		lines = append(lines, fmt.Sprintf("%d. [%s] %s%s", r.ID, r.Scope, r.Text, date))
	}
	return strings.Join(lines, "\n") + "\n", nil
}

// UpdateRule changes the text of a rule or turns it on or off. The scope is chosen by the AI.
func (m *Manager) UpdateRule(id int64, text *string, active *bool) error {
	if text != nil {
		t := clip(squeeze(*text), maxRuleText)
		if len([]rune(t)) < 5 {
			return inputError("Escreva a regra com pelo menos algumas palavras.")
		}
		text = &t
	}
	res, err := m.db.Exec(`UPDATE viajud.regras SET texto = COALESCE($2, texto), ativo = COALESCE($3::BOOLEAN::INT, ativo) WHERE id = $1`, id, text, active)
	if err != nil {
		return m.dbError("updating viajud rule", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return notFoundError("Regra não encontrada.")
	}
	return nil
}

// DeleteRule removes a rule.
func (m *Manager) DeleteRule(id int64) error {
	if _, err := m.db.Exec(`DELETE FROM viajud.regras WHERE id = $1`, id); err != nil {
		return m.dbError("deleting viajud rule", err)
	}
	return nil
}

// ExportRules returns the active rules as Markdown.
func (m *Manager) ExportRules() (string, error) {
	rules, err := m.rules(true)
	if err != nil {
		return "", m.dbError("fetching viajud rules", err)
	}
	lines := []string{"## REGRAS REGISTRADAS NO VIAJUD (" + officeNow().Format("02/01/2006") + ")", ""}
	for i, r := range rules {
		lines = append(lines, fmt.Sprintf("%d. [%s] %s", i+1, r.Scope, r.Text))
	}
	return strings.Join(lines, "\n") + "\n", nil
}

// NewRule is a rule written by the AI.
type NewRule struct {
	ID    int64  `json:"id"`
	Text  string `json:"texto"`
	Scope string `json:"escopo"`
}

// CreatedRules is what came out of a request in the person's own words.
type CreatedRules struct {
	Rules    []NewRule `json:"regras"`
	Replaced []int64   `json:"substituidas"`
	Summary  string    `json:"resumo"`
}

// CreateRules has the AI write the rules someone described, in line with the instructions and the rules
// in force. A rule they supersede is turned off, not deleted.
func (m *Manager) CreateRules(ctx context.Context, request string, userID int, origin, about string) (CreatedRules, error) {
	var out CreatedRules
	request = clip(strings.TrimSpace(request), maxGuidance)
	if len([]rune(squeeze(request))) < 5 {
		return out, inputError("Descreva a regra com pelo menos algumas palavras.")
	}
	all, err := m.rules(false)
	if err != nil {
		return out, m.dbError("fetching viajud rules", err)
	}
	active := map[int64]bool{}
	list := ""
	for _, r := range all {
		if r.Active {
			active[r.ID] = true
			list += fmt.Sprintf("- id %d · [%s] %s\n", r.ID, r.Scope, r.Text)
		}
	}
	// One pass, so text typed by people is never read as a placeholder.
	prompt := strings.NewReplacer("{{pedido}}", request, "{{contexto}}", firstOf(clip(strings.TrimSpace(about), maxGuidance), "Cadastro direto na tela Aprendizado."),
		"{{regras}}", firstOf(strings.TrimSpace(list), "- (nenhuma)"), "{{escopos}}", "- "+strings.Join(scopesOf(all), "\n- ")).Replace(rulePrompt)
	system, err := m.instructions()
	if err != nil {
		return out, m.dbError("fetching viajud rules", err)
	}
	ctx, cancel := context.WithTimeout(ctx, ruleTimeout)
	defer cancel()
	raw, err := m.askAI(ctx, m.chooseForTask(taskRule), ai.DocumentRun{System: system, Prompt: prompt, Schema: ruleSchema}, "regra")
	if err != nil {
		return out, m.ai.ProviderError(err)
	}
	var res struct {
		Rules    []NewRule         `json:"regras"`
		Replaced []json.RawMessage `json:"substituidas"`
		Summary  string            `json:"resumo"`
	}
	if err := json.Unmarshal(raw, &res); err != nil {
		m.lo.Error("error reading rules from AI", "error", err)
		return out, inputError("A IA não devolveu o texto da regra. Tente novamente ou detalhe o pedido.")
	}
	for _, r := range res.Rules {
		r.Text, r.Scope = clip(squeeze(r.Text), maxRuleText), firstOf(clip(squeeze(r.Scope), maxRuleScope), "Geral")
		if len([]rune(r.Text)) >= 5 && len(out.Rules) < maxNewRules {
			out.Rules = append(out.Rules, r)
		}
	}
	if len(out.Rules) == 0 {
		return out, inputError("A IA não devolveu o texto da regra. Tente novamente ou detalhe o pedido.")
	}
	out.Replaced = []int64{}
	for _, r := range res.Replaced {
		if id, err := strconv.ParseInt(string(r), 10, 64); err == nil && active[id] && !slices.Contains(out.Replaced, id) {
			out.Replaced = append(out.Replaced, id)
		}
	}
	out.Summary = clip(squeeze(res.Summary), 600)
	if err := m.saveRules(&out, userID, clip(origin, 200)); err != nil {
		return out, m.dbError("saving viajud rules", err)
	}
	return out, nil
}

func (m *Manager) saveRules(out *CreatedRules, userID int, origin string) error {
	tx, err := m.db.Beginx()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for i := range out.Rules {
		r := &out.Rules[i]
		if err := tx.Get(&r.ID, `INSERT INTO viajud.regras (texto, escopo, usuario_id, origem, criado_em) VALUES ($1, $2, $3, $4, now()) RETURNING id`, r.Text, r.Scope, userID, origin); err != nil {
			return err
		}
	}
	if err := disableRules(tx, out.Replaced); err != nil {
		return err
	}
	return tx.Commit()
}

func disableRules(tx *sqlx.Tx, ids []int64) error {
	_, err := tx.Exec(`UPDATE viajud.regras SET ativo = 0 WHERE id = ANY($1)`, pq.Array(ids))
	return err
}

// CreateRuleFromCase turns the rule suggested by an analysis into a general one.
func (m *Manager) CreateRuleFromCase(ctx context.Context, id int64, text string, userID int) (CreatedRules, error) {
	c, err := m.loadCase(id)
	if err != nil {
		return CreatedRules{}, err
	}
	return m.CreateRules(ctx, text, userID, "Gerada pela IA no processo "+c.Number, "Regra sugerida na análise de uma intimação, revisada pelo usuário. Torne-a geral, para as próximas peças.")
}
