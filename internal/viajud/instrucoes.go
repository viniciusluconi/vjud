package viajud

import (
	"embed"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"

	"github.com/jmoiron/sqlx/types"
)

// motorFS holds the office's instructions, petition models and style references.
//
//go:embed motor
var motorFS embed.FS

//go:embed motor/analise.schema.json
var analysisSchema types.JSONText

//go:embed motor/regra.schema.json
var ruleSchema types.JSONText

//go:embed motor/gerar_regra.md
var rulePrompt string

// instructionOrder puts the office's preferences first, since they prevail over the other files.
var instructionOrder = []string{"07_PREFERENCIAS_E_CORRECOES.md", "00_LEIA-ME.md", "01_PROTOCOLO_PROCESSO_COMPLETO.md",
	"02_MATRIZ_DE_DECISAO_E_MODELOS.md", "03_GUIA_DE_ESTILO.md", "04_PADRAO_VISUAL_E_GERACAO_DO_PDF.md",
	"05_PRAZOS_E_CHECKLISTS.md", "06_DADOS_DO_ESCRITORIO.md"}

func readMotor(name string) string {
	b, err := motorFS.ReadFile(path.Join("motor", name))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func listMotor(dir string) []string {
	entries, err := fs.ReadDir(motorFS, path.Join("motor", dir))
	if err != nil {
		return nil
	}
	var out []string
	for _, e := range entries {
		if ext := path.Ext(e.Name()); (ext == ".md" || ext == ".txt") && e.Name() != "LEIA-ME.txt" {
			out = append(out, e.Name())
		}
	}
	return out
}

// instructions is the system prompt of every drafting task: the office's rules and guides.
func (m *Manager) instructions() (string, error) {
	rules, err := m.activeRules()
	if err != nil {
		return "", err
	}
	parts := []string{readMotor("cabecalho.md"), "---", ""}
	if rules != "" {
		parts = append(parts, rules, "---", "")
	}
	parts = append(parts, "# INSTRUÇÕES DO PROJETO", "",
		"Ordem de prevalência: orientação do usuário na tarefa > 07 e regras aprendidas > demais arquivos (00 a 06) > modelos. O cabeçalho define a entrega da peça e o uso destes guias no servidor.", "")
	for _, name := range instructionOrder {
		if text := readMotor("instrucoes/" + name); text != "" {
			parts = append(parts, "<!-- arquivo: instrucoes/"+name+" -->", "", text, "")
		}
	}
	parts = append(parts, "# MODELOS DISPONÍVEIS (use ler_modelo)", "")
	for _, name := range listMotor("modelos") {
		parts = append(parts, "- "+name)
	}
	for i, name := range listMotor("referencias") {
		if i == 0 {
			parts = append(parts, "", "# PEÇAS DE REFERÊNCIA DO ESCRITÓRIO", "")
		}
		parts = append(parts, "## "+name, "", readMotor("referencias/"+name), "")
	}
	return strings.Join(parts, "\n") + "\n", nil
}

var templateStopWords = map[string]bool{"a": true, "o": true, "de": true, "da": true, "do": true, "das": true, "dos": true, "para": true,
	"uma": true, "um": true, "gerar": true, "gere": true, "redigir": true, "redija": true, "elaborar": true, "elabore": true, "faca": true,
	"pedir": true, "requerer": true, "modelo": true, "peticao": true, "md": true}

func templateTerms(text string) []string {
	var out []string
	for _, w := range strings.FieldsFunc(plain(text), func(r rune) bool { return r < 'a' || r > 'z' }) {
		if !templateStopWords[w] {
			out = append(out, strings.TrimSuffix(w, "s"))
		}
	}
	return out
}

// routineTemplate returns the one model whose name is what the person asked for, or "". The decision
// matrix in the instructions settles the other cases.
func routineTemplate(request string) string {
	if strings.TrimSpace(request) == "" {
		return ""
	}
	var candidates []string
	for _, name := range listMotor("modelos") {
		if strings.Contains(name, "peticao-") {
			candidates = append(candidates, name)
		}
	}
	asked := strings.ToLower(strings.TrimSpace(request))
	terms := templateTerms(request)
	var same []string
	for _, name := range candidates {
		stem := strings.TrimSuffix(name, ".md")
		if asked == name || asked == stem {
			return name
		}
		if slices.Equal(templateTerms(stem), terms) {
			same = append(same, name)
		}
	}
	if len(same) == 1 {
		return same[0]
	}
	return ""
}

// taskText tells the AI what to do with the case. It ends with the rules in force, which prevail over
// anything in the previous version.
func (m *Manager) taskText(c *Case, guidance, adjustment string, previous object) (string, error) {
	now := officeNow()
	research := "NÃO liberada"
	if m.configOn("pesquisa_web") {
		research = "liberada (somente fontes oficiais, com consultar_fonte_oficial)"
	}
	parts := []string{fmt.Sprintf(`# Tarefa: análise automática de intimação

- Processo: %s
- Sistema: %s
- Data de hoje: %s (%s)
- Pesquisa na web: %s

## O que fazer
1. Leia as instruções do escritório e o pacote do processo. Use a íntegra já fornecida. Quando a tarefa ou o pacote indicar um arquivo adicional, consulte-o com ler_documento se precisar do conteúdo para decidir ou fundamentar o pedido.
2. Identifique o cliente (OAB/PR 76.850 e 94.049), a fase, o ato e o prazo. Selecione pela matriz 02 o texto-base que corresponde à orientação e aos autos.
3. Para peça ou ajuste solicitado, entregue o texto integral mesmo se faltar documento ou confirmação do cliente. Registre no relatório apenas a conferência específica. Com dados de cálculo suficientes, preencha `+"`calculo`"+` e use os marcadores próprios.
4. Devolva apenas o objeto JSON do motor. Na triagem sem providência, classifique a situação como `+"`mera_ciencia`, `ato_atendido` ou `sem_medida_cabivel`. Use `dispensa_expressa`"+` somente com a transcrição da instrução explícita do usuário em `+"`motivo_sem_peca`"+`.
`, c.Number, m.systemName(c.System), longDate(now), weekdays[now.Weekday()], research)}
	if guidance != "" {
		parts = append(parts, "## ORIENTAÇÃO DO USUÁRIO (prevalece)\n\n"+guidance+"\n")
	}
	parts = append(parts, "Preencha depende_do_cliente. Quando gerar_peca e depende_do_cliente forem false, o aplicativo oferece ao usuário a renúncia ao prazo das intimações atuais. "+
		"Confira os comandos do ato, eventual recurso, valores e outras providências pendentes: se alguma depender de decisão do cliente, ou diante de dúvida, use depende_do_cliente true. "+
		"A decisão de efetivar a renúncia cabe ao usuário.")
	if c.System == "projudi" {
		parts = append(parts, "Preencha tipo_peticao_projudi pelos pedidos efetivamente formulados na peça final. Use alvara quando pedir alvará de levantamento de valores, inclusive se houver outros pedidos. "+
			"Em seguida, use cancelamento_audiencia quando pedir cancelamento de audiência. Nos demais casos use manifestacao. Desconsidere referências históricas a esses atos.")
	}
	if adjustment != "" {
		parts = append(parts, "## AJUSTE PEDIDO PELO USUÁRIO NESTA VERSÃO (prevalece)\n\n"+adjustment+"\n")
	}
	parts = append(parts, "## Releitura obrigatória antes de redigir\n\nReleia no contexto a orientação vigente, o 07, as regras aprendidas aplicáveis e a redação do modelo escolhido. "+
		"Confira o polo, o ato e cada pedido com os dados destes autos. Em peça simples, passe diretamente à redação. Em peça elaborada, confira também se cada fundamento controvertido recebeu resposta com suporte específico.")
	rules, err := m.activeRules()
	if err != nil {
		return "", err
	}
	parts = append(parts, "Use a lista vigente de regras aprendidas para esta versão.\n\n"+firstOf(rules, "Nenhuma regra aprendida ativa."))
	if adjustment != "" && len(previous) > 0 {
		text, err := marshalText(previous.public())
		if err != nil {
			return "", err
		}
		parts = append(parts, "## VERSÃO ANTERIOR (histórico para aplicar o ajuste)\n\n```json\n"+text+"\n```\n")
	}
	return strings.Join(parts, "\n\n"), nil
}

// public is the object without the app's own fields, which start with an underscore.
func (o object) public() object {
	out := object{}
	for k, v := range o {
		if !strings.HasPrefix(k, "_") {
			out[k] = v
		}
	}
	return out
}
