package viajud

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/abhinavxd/libredesk/internal/ai"
	"github.com/jmoiron/sqlx/types"
)

// documentPage is how much of a document each call returns, below the AI package's own cap.
const documentPage = 50_000

// officialSites are the only ones the AI may read when research is allowed.
var officialSites = []string{"tjpr.jus.br", "tjsc.jus.br", "tjrs.jus.br", "trf4.jus.br", "jfpr.jus.br", "jfsc.jus.br", "jfrs.jus.br",
	"stj.jus.br", "stf.jus.br", "cnj.jus.br", "cjf.jus.br", "planalto.gov.br", "bcb.gov.br", "ibge.gov.br", "senado.leg.br", "camara.leg.br"}

// tool is a read-only tool of a drafting task.
type tool struct {
	name, description, params string
	run                       func(ctx context.Context, args object) (string, error)
}

func (t tool) Name() string               { return t.name }
func (t tool) Description() string        { return t.description }
func (t tool) Parameters() types.JSONText { return types.JSONText(t.params) }
func (t tool) Execute(ctx context.Context, args string) (string, error) {
	var in object
	if err := json.Unmarshal([]byte(args), &in); err != nil {
		return "", errors.New("argumentos inválidos")
	}
	return t.run(ctx, in)
}

func (m *Manager) draftTools(folder string) []ai.Tool {
	tools := []ai.Tool{
		tool{"ler_documento", "Lê o texto de um documento dos autos indicado no pacote (documentos/<arquivo>.txt).",
			`{"type":"object","properties":{"arquivo":{"type":"string","description":"nome do arquivo .txt, como aparece no pacote"},"inicio":{"type":"integer","description":"caractere inicial, para continuar um documento longo"}},"required":["arquivo"]}`,
			func(_ context.Context, in object) (string, error) {
				return readDocument(folder, in.str("arquivo"), in.num("inicio"))
			}},
		tool{"ler_modelo", "Lê um modelo de peça do escritório, da lista de modelos disponíveis.",
			`{"type":"object","properties":{"nome":{"type":"string"}},"required":["nome"]}`,
			func(_ context.Context, in object) (string, error) {
				name := path.Base(in.str("nome"))
				if !slices.Contains(listMotor("modelos"), name) {
					return "", errors.New("esse modelo não existe; use um nome da lista")
				}
				return readMotor("modelos/" + name), nil
			}},
	}
	if m.configOn("pesquisa_web") {
		tools = append(tools, tool{"consultar_fonte_oficial", "Lê uma página de um site oficial (tribunais, CNJ, Planalto, BCB, IBGE, Congresso).",
			`{"type":"object","properties":{"url":{"type":"string"}},"required":["url"]}`,
			func(ctx context.Context, in object) (string, error) {
				if !isOfficial(in.str("url")) {
					return "", errors.New("só são permitidos sites oficiais: " + strings.Join(officialSites, ", "))
				}
				text, err := m.ai.FetchPage(ctx, in.str("url"))
				if err != nil {
					m.lo.Warn("error reading official page", "error", err)
					return "", errors.New("a página não pôde ser lida")
				}
				return text, nil
			}})
	}
	return tools
}

func isOfficial(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return slices.ContainsFunc(officialSites, func(s string) bool { return host == s || strings.HasSuffix(host, "."+s) })
}

func readDocument(folder, name string, start int) (string, error) {
	name = path.Base(strings.ReplaceAll(name, `\`, "/"))
	if path.Ext(name) != ".txt" {
		return "", errors.New("informe o arquivo .txt do documento")
	}
	content, err := readDocumentText(filepath.Join(folder, packageDocs, name))
	if errors.Is(err, errNotText) {
		return "", errors.New("esse documento é um vídeo, uma imagem ou outro arquivo sem texto; não há o que ler")
	}
	if err != nil {
		return "", errors.New("documento não encontrado; confira o nome no pacote")
	}
	text := []rune(content)
	if start < 0 || start >= len(text) {
		start = 0
	}
	end := min(start+documentPage, len(text))
	out := string(text[start:end])
	if end < len(text) {
		more, _ := json.Marshal(end)
		out += "\n\n[continua: chame de novo com inicio = " + string(more) + "]"
	}
	return out, nil
}
