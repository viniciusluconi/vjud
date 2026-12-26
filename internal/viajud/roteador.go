package viajud

import (
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
)

// Automatic choice of the Claude model by task. The router looks at the request and at the size of the
// case before calling the AI, and a failed answer goes up one level. It only applies when the workspace's
// provider is Claude; other providers use the model set in Admin › AI.

const (
	levelFast     = "rapido"
	levelStandard = "padrao"
	levelAdvanced = "avancado"
	levelMax      = "maximo"
	levelFixed    = "fixo"

	taskDraft    = "peca"
	taskRule     = "regra"
	taskClassify = "classificacao"

	bigPackage   = 400_000
	smallPackage = 60_000
)

var levels = []string{levelFast, levelStandard, levelAdvanced, levelMax}

type modelTier struct {
	model string
	// US$ per million tokens, to estimate the cost.
	in, out float64
}

var tiers = map[string]modelTier{
	levelFast:     {"claude-haiku-5-5", 0.10, 0.50},
	levelStandard: {"claude-sonnet-5-5", 2, 10},
	levelAdvanced: {"claude-opus-5-5", 4, 20},
	levelMax:      {"claude-fable-5-2", 8, 40},
}

var efforts = map[string]map[string]string{
	taskDraft:    {levelStandard: "medium", levelAdvanced: "high", levelMax: "high"},
	taskRule:     {levelStandard: "low", levelAdvanced: "medium", levelMax: "high"},
	taskClassify: {levelFast: "low", levelStandard: "low", levelAdvanced: "medium", levelMax: "high"},
}

// The patterns run on text without accents (plain).
var (
	legalAnalysisRe = regexp.MustCompile(`\b(analis\w*|estrateg\w*|riscos?|teses?|fundament\w*|jurisprud\w*|precedentes?|sumulas?|compar\w*|` +
		`contradic\w*|contradit\w*|chances?|probabilidad\w*|viabilidad\w*|vale a pena|o que (voce )?(acha|recomenda|sugere)|` +
		`como (devo|posso|podemos) (argumentar|rebater|responder|defender)|contra.?argument\w*|refut\w*|rebat\w*|` +
		`pareceres?|pontos? (fracos?|fortes?)|melhor (caminho|estrategia|alternativa)|alternativas|devo recorrer|` +
		`cabe recurso|vale recorrer|nulidade\w*|prescric\w*|decadencia|inconstitucional\w*|aprofund\w*|detalhad\w*|` +
		`minucios\w*|exaustiv\w*|profund\w*|avali\w*|examin\w*|pondere|parecer)\b`)
	complexDraftRe = regexp.MustCompile(`\b(contestac\w*|contestar|replica|impugnac\w* a contestacao|apelac\w*|apelar|recurso\w*|recorrer|agravo\w*|` +
		`embargos|contrarraz\w*|recurso especial|extraordinario|memoriais|alegacoes finais|impugnac\w* ao cumprimento|` +
		`excecao de pre.?executividade|mandado de seguranca|rescisori\w*|sentenca|acordao|reconvenc\w*|` +
		`tutela de urgencia|liminar|laudo pericial|pericia)\b`)
	simpleDraftRe = regexp.MustCompile(`\b(ciencia|juntad\w*|juntar|custas|preparo|guia|comprova\w*|endereco|audiencia|dar andamento|` +
		`requerer o que (entender|de direito)|arquivamento|desarquivamento|manifestar interesse|indicar bens|` +
		`especificar provas|procurac\w*|substabelec\w*|habilitac\w*|levantamento|alvara)\b`)
)

// choice is the model picked for a task, and why.
type choice struct {
	task, level, model, effort, reason string
}

func (m *Manager) routed() bool { return m.configOn("ia_roteamento") && m.ai.UsesClaude() }

func pick(task, level, reason, effort string) choice {
	// A petition or a rule that guides them all is never written by the fast model.
	if level == levelFast && (task == taskDraft || task == taskRule) {
		level = levelStandard
	}
	if effort == "" {
		effort = efforts[task][level]
	}
	return choice{task: task, level: level, model: tiers[level].model, effort: effort, reason: reason}
}

func fixedChoice(task string) choice {
	return choice{task: task, level: levelFixed, reason: "modelo de Administração › IA"}
}

// stronger returns the next level up, or false at the top or with a fixed model.
func stronger(c choice, reason string) (choice, bool) {
	i := slices.Index(levels, c.level)
	if i < 0 || i == len(levels)-1 {
		return c, false
	}
	return pick(c.task, levels[i+1], reason, ""), true
}

// currentAct is the part of the package that tells what must be answered now: the notices and the most
// recent document. The index of movements is left out, since it repeats the whole history of the case.
func currentAct(pkg string) string {
	notices, _, _ := strings.Cut(pkg, "## Capa e dados do processo")
	if len(notices) > 8000 {
		notices = notices[len(notices)-8000:]
	}
	_, docs, _ := strings.Cut(pkg, "## Documentos coletados (íntegra)")
	if len(docs) > 4000 {
		docs = docs[:4000]
	}
	return notices + "\n" + docs
}

func (m *Manager) chooseForDraft(pkg, guidance, adjustment, template string, correction bool) choice {
	if !m.routed() {
		return fixedChoice(taskDraft)
	}
	return routeDraft(pkg, guidance, adjustment, template, correction)
}

func routeDraft(pkg, guidance, adjustment, template string, correction bool) choice {
	adjustment = plain(adjustment)
	request := strings.TrimSpace(plain(guidance) + " " + plain(strings.TrimSuffix(template, ".md")))
	act := plain(currentAct(pkg)) + " " + request
	var c choice
	switch {
	case adjustment != "" && (legalAnalysisRe.MatchString(adjustment) || complexDraftRe.MatchString(adjustment)):
		c = pick(taskDraft, levelAdvanced, "ajuste com nova tese ou recurso", "")
	case adjustment != "":
		c = pick(taskDraft, levelStandard, "ajuste de uma nova versão", "")
	case request != "" && (legalAnalysisRe.MatchString(request) || complexDraftRe.MatchString(request)):
		c = pick(taskDraft, levelAdvanced, "orientação com peça complexa ou tese", "")
	case request != "" && simpleDraftRe.MatchString(request):
		c = pick(taskDraft, levelStandard, "orientação de peça simples", "low")
	case complexDraftRe.MatchString(act):
		c = pick(taskDraft, levelAdvanced, "providência complexa (defesa, recurso, decisão de mérito)", "")
	case simpleDraftRe.MatchString(act) && len(pkg) < smallPackage:
		c = pick(taskDraft, levelStandard, "providência simples em autos pequenos", "low")
	default:
		c = pick(taskDraft, levelStandard, "providência comum", "")
	}
	if len(pkg) > bigPackage && c.level == levelStandard {
		c = pick(taskDraft, levelAdvanced, c.reason+"; autos grandes", "")
	}
	if correction {
		if up, ok := stronger(c, "correção de uma resposta que falhou na conferência"); ok {
			c = up
		}
	}
	return c
}

func (m *Manager) chooseForTask(task string) choice {
	if !m.routed() {
		return fixedChoice(task)
	}
	if task == taskRule {
		return pick(taskRule, levelStandard, "redação de regra do Aprendizado", "")
	}
	return pick(taskClassify, levelFast, "classificação curta", "")
}

// recordUse keeps the model, tokens and estimated cost of each call. A failure to record never stops the work.
func (m *Manager) recordUse(c choice, res ai.DocumentResult, took time.Duration, ok bool, ref string) {
	var cost *float64
	for _, t := range tiers {
		if t.model == res.Model {
			v := (float64(res.Usage.PromptTokens)*t.in + float64(res.Usage.CompletionTokens)*t.out) / 1e6
			cost = &v
		}
	}
	flag := 0
	if ok {
		flag = 1
	}
	if _, err := m.db.Exec(`INSERT INTO viajud.uso_ia (tarefa, nivel, modelo, esforco, motivo, tokens_entrada, tokens_saida, custo_usd, duracao_s, ok, ref)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`, c.task, c.level, res.Model, c.effort, c.reason, res.Usage.PromptTokens, res.Usage.CompletionTokens,
		cost, took.Seconds(), flag, ref); err != nil {
		m.lo.Error("error recording viajud AI use", "error", err)
	}
}

// UseLine is the AI use of a task and level.
type UseLine struct {
	Task      string   `db:"tarefa" json:"tarefa"`
	Level     string   `db:"nivel" json:"nivel"`
	Model     string   `db:"modelo" json:"modelo"`
	Calls     int      `db:"chamadas" json:"chamadas"`
	TokensIn  int64    `db:"tokens_entrada" json:"tokens_entrada"`
	TokensOut int64    `db:"tokens_saida" json:"tokens_saida"`
	Cost      *float64 `db:"custo_usd" json:"custo_usd"`
	Failures  int      `db:"falhas" json:"falhas"`
}

// Use is the AI use of the last days.
type Use struct {
	Days  int       `json:"dias"`
	Lines []UseLine `json:"linhas"`
	Cost  float64   `json:"custo_usd"`
	Calls int       `json:"chamadas"`
}

// GetUse sums the AI calls of the last days by task, level and model.
func (m *Manager) GetUse(days int) (Use, error) {
	u := Use{Days: max(1, min(days, 365)), Lines: []UseLine{}}
	if err := m.db.Select(&u.Lines, `
		SELECT tarefa, COALESCE(nivel, '') AS nivel, COALESCE(modelo, '') AS modelo, COUNT(*) AS chamadas, SUM(tokens_entrada) AS tokens_entrada,
			SUM(tokens_saida) AS tokens_saida, ROUND(SUM(custo_usd)::NUMERIC, 4)::FLOAT8 AS custo_usd, COUNT(*) FILTER (WHERE ok = 0) AS falhas
		FROM viajud.uso_ia WHERE criado_em >= now() - make_interval(days => $1) GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, u.Days); err != nil {
		return u, m.dbError("fetching viajud AI use", err)
	}
	for _, l := range u.Lines {
		u.Calls += l.Calls
		if l.Cost != nil {
			u.Cost += *l.Cost
		}
	}
	return u, nil
}
