package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/viajud"
	"github.com/abhinavxd/libredesk/internal/viajud/calculo"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// The court's pages can take minutes to answer.
const (
	viajudRelayTimeout  = 10 * time.Minute
	viajudScreenTimeout = 2 * time.Minute
)

// initViajudHandlers registers the Viajud API, documented in docs/viajud.md.
func initViajudHandlers(g *fastglue.Fastglue) {
	const (
		base   = "/api/v1/viajud"
		read   = "viajud:read"
		write  = "viajud:write"
		file   = "viajud:file"
		manage = "viajud:manage"
	)
	g.GET(base+"/estado", perm(handleViajudState, read))
	g.GET(base+"/inicio", perm(handleViajudHome, read))
	g.GET(base+"/fila", perm(handleViajudQueue, read))
	g.POST(base+"/listas/atualizar", perm(handleViajudReadLists, write))
	g.POST(base+"/processar", perm(handleViajudProcess, write))
	g.GET(base+"/processos", perm(handleViajudCases, read))
	g.POST(base+"/processos/cadastrar", perm(handleViajudCreateCase, write))
	g.GET(base+"/processos/{id}", perm(handleViajudCase, read))
	g.GET(base+"/processos/{id}/documentos", perm(handleViajudDocument, read))
	g.POST(base+"/processos/{id}/orientacao", perm(handleViajudGuidance, write))
	g.POST(base+"/processos/{id}/ajustar", perm(handleViajudAdjust, write))
	g.POST(base+"/processos/{id}/assumir", perm(handleViajudTake, write))
	g.POST(base+"/processos/{id}/liberar", perm(handleViajudRelease, write))
	g.POST(base+"/processos/{id}/cancelar", perm(handleViajudCancel, write))
	g.POST(base+"/processos/{id}/regra", perm(handleViajudCaseRule, write))
	g.GET(base+"/arquivos", perm(handleViajudFile, read))
	g.POST(base+"/zip", perm(handleViajudZip, read))

	g.GET(base+"/calculo/opcoes", perm(handleViajudCalcOptions, read))
	g.POST(base+"/calculo", perm(handleViajudCalculate, read))
	g.POST(base+"/calculo/documento", perm(handleViajudCalcDocument, read))
	g.GET(base+"/indices", perm(handleViajudIndexes, read))
	g.POST(base+"/indices/atualizar", perm(handleViajudUpdateIndexes, write))

	g.GET(base+"/regras", perm(handleViajudRules, read))
	g.GET(base+"/regras/exportar", perm(handleViajudExportRules, read))
	g.POST(base+"/regras", perm(handleViajudCreateRules, write))
	g.PUT(base+"/regras/{id}", perm(handleViajudUpdateRule, write))
	g.DELETE(base+"/regras/{id}", perm(handleViajudDeleteRule, write))

	// Filings: the robot validates each request, files it and keeps the record.
	g.POST(base+"/protocolos/projudi/previa", perm(relayViajud("/api/fila/projudi/protocolos/previa"), file))
	g.POST(base+"/protocolos/projudi/catalogo", perm(handleViajudCatalogue, file))
	g.POST(base+"/protocolos/projudi", perm(relayViajud("/api/fila/projudi/protocolos"), file))
	g.POST(base+"/protocolos/eproc/previa", perm(relayViajud("/api/fila/eproc/protocolos/previa"), file))
	g.POST(base+"/renuncias/projudi/previa", perm(relayViajud("/api/fila/projudi/renuncias/previa"), file))
	g.POST(base+"/renuncias/projudi", perm(relayViajud("/api/fila/projudi/renuncias"), file))
	g.POST(base+"/processos/{id}/protocolo/anexos", perm(relayViajud("/api/processos/{id}/protocolo/anexos"), file))
	g.POST(base+"/processos/{id}/eproc/opcoes", perm(relayViajud("/api/processos/{id}/eproc/opcoes"), file))
	g.POST(base+"/processos/{id}/eproc/protocolar", perm(relayViajud("/api/processos/{id}/eproc/protocolar"), file))
	g.POST(base+"/processos/{id}/eproc/renuncia/previa", perm(relayViajud("/api/processos/{id}/eproc/renuncia/previa"), file))
	g.POST(base+"/processos/{id}/eproc/renunciar", perm(relayViajud("/api/processos/{id}/eproc/renunciar"), file))
	g.POST(base+"/processos/{id}/protocolos/{registro}/conferir", perm(relayViajud("/api/processos/{id}/protocolos/{registro}/conferir"), file))
	g.POST(base+"/processos/{id}/renuncias/{registro}/conferir", perm(relayViajud("/api/processos/{id}/renuncias/{registro}/conferir"), file))

	g.GET(base+"/config", perm(handleViajudConfig, manage))
	g.PUT(base+"/config", perm(handleViajudUpdateConfig, manage))
	g.PUT(base+"/config/segredos", perm(relayViajud("/api/config/segredos"), manage))
	g.PUT(base+"/config/certificado", perm(relayViajud("/api/config/certificado"), manage))
	g.DELETE(base+"/config/certificado", perm(relayViajud("/api/config/certificado"), manage))
	g.GET(base+"/ia/uso", perm(handleViajudAIUse, manage))
	for _, action := range []string{"testar", "clicar", "digitar", "tecla", "rolar", "inicio", "fechar"} {
		g.POST(base+"/sistemas/{sistema}/"+action, perm(relayViajud("/api/sistemas/{sistema}/"+action), manage))
	}
	g.GET(base+"/sistemas/{sistema}/codigo", perm(relayViajud("/api/sistemas/{sistema}/codigo"), manage))
	g.GET(base+"/sistemas/{sistema}/tela", perm(handleViajudScreen, manage))
}

// viajudUser is who is asking, and whether they may act on the cases of others.
func viajudUser(r *fastglue.Request) (viajud.User, error) {
	app := r.Context.(*App)
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return viajud.User{}, err
	}
	manager, err := app.authz.Enforce(user, "viajud", "manage")
	if err != nil {
		return viajud.User{}, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return viajud.User{ID: auser.ID, Manager: manager}, nil
}

func viajudID(r *fastglue.Request) (int64, error) {
	id, err := strconv.ParseInt(fmt.Sprint(r.RequestCtx.UserValue("id")), 10, 64)
	if err != nil || id <= 0 {
		return 0, envelope.NewError(envelope.InputError, r.Context.(*App).i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return id, nil
}

// viajudBody decodes the request body; an empty body is an empty object.
func viajudBody(r *fastglue.Request, out any) error {
	body := r.RequestCtx.PostBody()
	if len(body) == 0 {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	// Amounts keep the digits that were typed.
	dec.UseNumber()
	if err := dec.Decode(out); err != nil {
		return envelope.NewError(envelope.InputError, r.Context.(*App).i18n.T("globals.messages.badRequest"), nil)
	}
	return nil
}

// viajudReply sends data, or the error in the envelope.
func viajudReply(r *fastglue.Request, data any, err error) error {
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(data)
}

// viajudCaseAction runs an action on the case in the path.
func viajudCaseAction(r *fastglue.Request, body any, f func(id int64, user viajud.User) (any, error)) error {
	id, err := viajudID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if body != nil {
		if err := viajudBody(r, body); err != nil {
			return sendErrorEnvelope(r, err)
		}
	}
	user, err := viajudUser(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	data, err := f(id, user)
	return viajudReply(r, data, err)
}

// relayViajud forwards the request to the robot. Path parameters are checked here, since they become part of its URL.
func relayViajud(path string) fastglue.FastRequestHandler {
	return func(r *fastglue.Request) error {
		resp, err := callViajudRobot(r, path, viajudRelayTimeout)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		return r.SendEnvelope(json.RawMessage(resp.Body))
	}
}

func callViajudRobot(r *fastglue.Request, path string, timeout time.Duration) (viajud.RobotResponse, error) {
	app := r.Context.(*App)
	notFound := envelope.NewError(envelope.NotFoundError, app.i18n.T("globals.messages.notFound"), nil)
	for _, name := range []string{"id", "registro"} {
		if !strings.Contains(path, "{"+name+"}") {
			continue
		}
		n, err := strconv.ParseInt(fmt.Sprint(r.RequestCtx.UserValue(name)), 10, 64)
		if err != nil || n <= 0 {
			return viajud.RobotResponse{}, notFound
		}
		path = strings.ReplaceAll(path, "{"+name+"}", strconv.FormatInt(n, 10))
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	if strings.Contains(path, "{sistema}") {
		id := fmt.Sprint(r.RequestCtx.UserValue("sistema"))
		systems, _ := app.viajud.Systems(ctx)
		if !slices.ContainsFunc(systems, func(s viajud.System) bool { return s.ID == id }) {
			return viajud.RobotResponse{}, notFound
		}
		path = strings.ReplaceAll(path, "{sistema}", id)
	}
	user, err := viajudUser(r)
	if err != nil {
		return viajud.RobotResponse{}, err
	}
	// The body is copied because fasthttp reuses its buffer.
	body := slices.Clone(r.RequestCtx.PostBody())
	return app.viajud.Relay(ctx, string(r.RequestCtx.Method()), path, string(r.RequestCtx.Request.Header.ContentType()), body, user)
}

func handleViajudState(r *fastglue.Request) error {
	app := r.Context.(*App)
	systems, up := app.viajud.Systems(r.RequestCtx)
	out := make([]map[string]any, len(systems))
	for i, s := range systems {
		// Shown after the court's name, so it has to tell apart the systems of one court.
		short, level := "eproc", 1
		if s.Software == "projudi" {
			short = "Projudi"
		}
		if s.SecondLevel {
			short, level = short+" 2º grau", 2
		}
		out[i] = map[string]any{"id": s.ID, "nome": s.Name, "curto": short, "tribunal": s.Court, "software": s.Software, "configurado": s.Configured, "grupo": s.Group, "grau": level}
	}
	return r.SendEnvelope(map[string]any{"robo": up, "sistemas": out})
}

func handleViajudHome(r *fastglue.Request) error {
	user, err := viajudUser(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	home, err := r.Context.(*App).viajud.GetHome(r.RequestCtx, user)
	return viajudReply(r, home, err)
}

func handleViajudQueue(r *fastglue.Request) error {
	queue, err := r.Context.(*App).viajud.GetQueue(r.RequestCtx, string(r.RequestCtx.QueryArgs().Peek("sistema")))
	return viajudReply(r, queue, err)
}

func handleViajudReadLists(r *fastglue.Request) error {
	var req struct {
		Systems []string `json:"sistemas"`
		All     bool     `json:"todas"`
	}
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	user, err := viajudUser(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	out, err := r.Context.(*App).viajud.ReadLists(r.RequestCtx, req.Systems, req.All, user)
	return viajudReply(r, out, err)
}

func handleViajudProcess(r *fastglue.Request) error {
	var req struct {
		IDs      []int64 `json:"ids"`
		Mode     string  `json:"modo"`
		Guidance *string `json:"orientacao"`
	}
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	if req.Mode == "ajustar" {
		return sendErrorEnvelope(r, envelope.NewError(envelope.InputError, "Descreva o ajuste na página do processo.", nil))
	}
	user, err := viajudUser(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if req.Mode == "" {
		req.Mode = "gerar"
	}
	out, err := r.Context.(*App).viajud.Process(viajud.ProcessRequest{IDs: req.IDs, Mode: req.Mode, Guidance: req.Guidance}, user)
	return viajudReply(r, out, err)
}

func handleViajudCases(r *fastglue.Request) error {
	q := r.RequestCtx.QueryArgs()
	page, _ := strconv.Atoi(string(q.Peek("pagina")))
	out, err := r.Context.(*App).viajud.ListCases(string(q.Peek("q")), string(q.Peek("filtro")), page)
	return viajudReply(r, out, err)
}

func handleViajudCreateCase(r *fastglue.Request) error {
	return relayViajud("/api/processos/cadastrar")(r)
}

func handleViajudCase(r *fastglue.Request) error {
	return viajudCaseAction(r, nil, func(id int64, _ viajud.User) (any, error) {
		return r.Context.(*App).viajud.GetCase(id)
	})
}

func handleViajudDocument(r *fastglue.Request) error {
	id, err := viajudID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	f, err := r.Context.(*App).viajud.GetDocument(id, string(r.RequestCtx.QueryArgs().Peek("nome")))
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return serveViajudFile(r, f, true)
}

func handleViajudGuidance(r *fastglue.Request) error {
	var req struct {
		Text string `json:"texto"`
	}
	return viajudCaseAction(r, &req, func(id int64, user viajud.User) (any, error) {
		return true, r.Context.(*App).viajud.SetGuidance(id, user, req.Text)
	})
}

func handleViajudAdjust(r *fastglue.Request) error {
	var req struct {
		Adjustment string `json:"adendo"`
		Recollect  bool   `json:"recoletar"`
		SaveRule   bool   `json:"salvar_regra"`
	}
	return viajudCaseAction(r, &req, func(id int64, user viajud.User) (any, error) {
		if len([]rune(strings.TrimSpace(req.Adjustment))) < 3 {
			return nil, envelope.NewError(envelope.InputError, "Descreva o ajuste desejado.", nil)
		}
		mode := "ajustar"
		if req.Recollect {
			mode = "gerar"
		}
		return r.Context.(*App).viajud.Process(viajud.ProcessRequest{IDs: []int64{id}, Mode: mode, Adjustment: req.Adjustment, SaveRule: req.SaveRule}, user)
	})
}

// viajudOwnerRequest tells an owner that was not informed from one the screen showed as nobody.
type viajudOwnerRequest struct {
	Expected json.RawMessage `json:"responsavel_esperado"`
}

func (q viajudOwnerRequest) expected() (**int, error) {
	if len(q.Expected) == 0 {
		return nil, nil
	}
	var id *int
	if err := json.Unmarshal(q.Expected, &id); err != nil {
		return nil, envelope.NewError(envelope.InputError, "Atualize a tela e tente de novo.", nil)
	}
	return &id, nil
}

func handleViajudTake(r *fastglue.Request) error {
	var req viajudOwnerRequest
	return viajudCaseAction(r, &req, func(id int64, user viajud.User) (any, error) {
		expected, err := req.expected()
		if err != nil {
			return nil, err
		}
		return true, r.Context.(*App).viajud.Take(id, user, expected)
	})
}

func handleViajudRelease(r *fastglue.Request) error {
	var req viajudOwnerRequest
	return viajudCaseAction(r, &req, func(id int64, user viajud.User) (any, error) {
		expected, err := req.expected()
		if err != nil {
			return nil, err
		}
		return true, r.Context.(*App).viajud.Release(id, user, expected)
	})
}

func handleViajudCancel(r *fastglue.Request) error {
	return viajudCaseAction(r, nil, func(id int64, user viajud.User) (any, error) {
		return true, r.Context.(*App).viajud.Cancel(id, user)
	})
}

func handleViajudCaseRule(r *fastglue.Request) error {
	var req struct {
		Text string `json:"texto"`
	}
	return viajudCaseAction(r, &req, func(id int64, user viajud.User) (any, error) {
		return r.Context.(*App).viajud.CreateRuleFromCase(context.Background(), id, req.Text, user.ID)
	})
}

func handleViajudFile(r *fastglue.Request) error {
	q := r.RequestCtx.QueryArgs()
	f, err := r.Context.(*App).viajud.GetFile(string(q.Peek("caminho")))
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return serveViajudFile(r, f, string(q.Peek("ver")) == "1")
}

// serveViajudFile sends a case file. It is never cached: case files are confidential.
func serveViajudFile(r *fastglue.Request, f viajud.OpenedFile, inline bool) error {
	disposition := "attachment"
	if inline && (strings.HasPrefix(f.ContentType, "application/pdf") || strings.HasPrefix(f.ContentType, "text/plain")) {
		disposition = "inline"
	}
	r.RequestCtx.Response.SetBodyRaw(nil)
	sendStoredFile(r.RequestCtx, f.Path)
	h := &r.RequestCtx.Response.Header
	h.SetContentType(f.ContentType)
	h.Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": f.Name}))
	h.Set("Cache-Control", "private, no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	return nil
}

func handleViajudZip(r *fastglue.Request) error {
	var req struct {
		IDs     []int64 `json:"ids"`
		OnlyPDF bool    `json:"somente_pdf"`
	}
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	path, name, err := r.Context.(*App).viajud.Zip(req.IDs, req.OnlyPDF)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	f, err := os.Open(path)
	// The open file outlives its name, so nothing is left behind whatever happens to the connection.
	os.Remove(path)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return sendErrorEnvelope(r, err)
	}
	h := &r.RequestCtx.Response.Header
	h.SetContentType("application/zip")
	h.Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	h.Set("Cache-Control", "private, no-store")
	r.RequestCtx.SetBodyStream(f, int(st.Size()))
	return nil
}

func handleViajudCalcOptions(r *fastglue.Request) error {
	app := r.Context.(*App)
	options, current := calculo.Opcoes(), app.viajud.Options()
	status, err := app.viajud.Indices().Status()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	options["indice_padrao"], options["metodo_padrao"], options["status_indices"] = current["indice_padrao"], current["metodo_correcao"], status
	return r.SendEnvelope(options)
}

func handleViajudCalculate(r *fastglue.Request) error {
	var spec map[string]any
	if err := viajudBody(r, &spec); err != nil {
		return sendErrorEnvelope(r, err)
	}
	res, err := r.Context.(*App).viajud.Calculate(spec)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(res.JSON())
}

func handleViajudCalcDocument(r *fastglue.Request) error {
	var spec map[string]any
	if err := viajudBody(r, &spec); err != nil {
		return sendErrorEnvelope(r, err)
	}
	out, err := r.Context.(*App).viajud.CalculateDocument(r.RequestCtx, spec)
	return viajudReply(r, out, err)
}

func handleViajudIndexes(r *fastglue.Request) error {
	idx := r.Context.(*App).viajud.Indices()
	series := string(r.RequestCtx.QueryArgs().Peek("serie"))
	if series == "" {
		series = "ipca15"
	}
	status, err := idx.Status()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	table, err := idx.Tabela(series, 36)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(map[string]any{"status": status, "tabela": table})
}

func handleViajudUpdateIndexes(r *fastglue.Request) error {
	app := r.Context.(*App)
	go app.viajud.Indices().Atualizar(app.ctx)
	return r.SendEnvelope(true)
}

func handleViajudRules(r *fastglue.Request) error {
	out, err := r.Context.(*App).viajud.GetRules()
	return viajudReply(r, out, err)
}

func handleViajudExportRules(r *fastglue.Request) error {
	text, err := r.Context.(*App).viajud.ExportRules()
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	r.RequestCtx.SetContentType("text/markdown; charset=utf-8")
	r.RequestCtx.Response.Header.Set("Content-Disposition", `attachment; filename="regras-viajud.md"`)
	r.RequestCtx.SetBodyString(text)
	return nil
}

func handleViajudCreateRules(r *fastglue.Request) error {
	var req struct {
		Text string `json:"texto"`
	}
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	out, err := r.Context.(*App).viajud.CreateRules(context.Background(), req.Text, auser.ID, "Gerada pela IA na tela Aprendizado", "")
	return viajudReply(r, out, err)
}

func handleViajudUpdateRule(r *fastglue.Request) error {
	var req struct {
		Text   *string `json:"texto"`
		Active *bool   `json:"ativo"`
	}
	return viajudCaseAction(r, &req, func(id int64, _ viajud.User) (any, error) {
		return true, r.Context.(*App).viajud.UpdateRule(id, req.Text, req.Active)
	})
}

func handleViajudDeleteRule(r *fastglue.Request) error {
	return viajudCaseAction(r, nil, func(id int64, _ viajud.User) (any, error) {
		return true, r.Context.(*App).viajud.DeleteRule(id)
	})
}

// handleViajudCatalogue reads the movements the court offers and suggests one for the petition.
func handleViajudCatalogue(r *fastglue.Request) error {
	resp, err := callViajudRobot(r, "/api/fila/projudi/protocolos/catalogo", viajudRelayTimeout)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var out struct {
		Types      json.RawMessage `json:"tipos"`
		Suggestion string          `json:"sugestao"`
		Token      string          `json:"token"`
		NotOpened  bool            `json:"sem_ciencia,omitempty"`
		Signature  string          `json:"assinatura"`
		Version    int             `json:"versao"`
	}
	var req struct {
		ID int64 `json:"id"`
	}
	if err := json.Unmarshal(resp.Body, &out); err != nil {
		return sendErrorEnvelope(r, err)
	}
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	if out.Suggestion == "" {
		var types map[string]string
		if json.Unmarshal(out.Types, &types) == nil {
			out.Suggestion = r.Context.(*App).viajud.SuggestMovement(context.Background(), req.ID, types)
		}
	}
	return r.SendEnvelope(out)
}

func handleViajudConfig(r *fastglue.Request) error {
	resp, err := callViajudRobot(r, "/api/robo/config", viajudScreenTimeout)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	out := map[string]any{}
	if err := json.Unmarshal(resp.Body, &out); err != nil {
		return sendErrorEnvelope(r, err)
	}
	// The robot answers with the settings of its own, such as the login address of each court.
	options, _ := out["config"].(map[string]any)
	if options == nil {
		options = map[string]any{}
	}
	for k, v := range r.Context.(*App).viajud.Options() {
		options[k] = v
	}
	out["config"] = options
	return r.SendEnvelope(out)
}

func handleViajudUpdateConfig(r *fastglue.Request) error {
	var req map[string]any
	if err := viajudBody(r, &req); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return viajudReply(r, true, r.Context.(*App).viajud.UpdateOptions(req))
}

func handleViajudAIUse(r *fastglue.Request) error {
	days, err := strconv.Atoi(string(r.RequestCtx.QueryArgs().Peek("dias")))
	if err != nil {
		days = 30
	}
	out, err := r.Context.(*App).viajud.GetUse(days)
	return viajudReply(r, out, err)
}

// handleViajudScreen shows the court page open in the robot's browser, for a CAPTCHA or a device release.
func handleViajudScreen(r *fastglue.Request) error {
	resp, err := callViajudRobot(r, "/api/sistemas/{sistema}/tela", viajudScreenTimeout)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	r.RequestCtx.SetStatusCode(fasthttp.StatusOK)
	r.RequestCtx.SetContentType(resp.ContentType)
	r.RequestCtx.Response.Header.Set("X-Url", resp.PageURL)
	r.RequestCtx.Response.Header.Set("Cache-Control", "no-store")
	r.RequestCtx.SetBody(resp.Body)
	return nil
}
