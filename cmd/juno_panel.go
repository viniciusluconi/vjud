package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	"github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// Juno works in the panel through the panel's own API, called inside this process as the agent it helps.
// Permissions, checks, events and the activity log are then the same as when the agent does it by hand.

const panelAPI = "/api/v1"

// junoAgentKey marks a request made by Juno, with the ID of the agent it works for. Only code in this
// package can set it: a request that comes over the network has no way to.
type junoAgentKey struct{}

var errJunoInterrupted = errors.New("interrupted")

// junoAgent returns the agent a request of Juno's is made for. ok is false for any other request.
func junoAgent(r *fastglue.Request, app *App) (user models.User, ok bool, err error) {
	id, ok := r.RequestCtx.UserValue(junoAgentKey{}).(int)
	if !ok {
		return user, false, nil
	}
	if user, err = app.user.GetAgentCachedOrLoad(id); err != nil {
		return user, true, err
	}
	if !user.Enabled {
		return user, true, envelope.NewError(envelope.PermissionError, app.i18n.T("user.accountDisabled"), nil)
	}
	r.RequestCtx.SetUserValue("auth_method", authMethodSession)
	return user, true, nil
}

type panelRequest struct {
	method string
	// path comes after /api/v1.
	path  string
	query url.Values
	body  any
	// form goes out as a multipart form instead of body.
	form map[string]string
}

// panelError is the panel's own refusal, in the agent's language.
type panelError struct {
	message string
	status  int
	data    json.RawMessage
}

func (e panelError) Error() string { return e.message }

// send makes a request to the panel's API as the agent. When ctx ends first the request goes on by itself,
// and errJunoInterrupted is returned.
func (t *junoTurn) send(ctx context.Context, in panelRequest) (*fasthttp.Response, error) {
	var req fasthttp.Request
	req.Header.SetMethod(in.method)
	uri := panelAPI + in.path
	if len(in.query) > 0 {
		uri += "?" + in.query.Encode()
	}
	req.SetRequestURI(uri)
	if t.ip != nil {
		req.Header.Set(cmp.Or(t.app.clientIPHeader, "X-Client-IP"), t.ip.String())
	}
	switch {
	case in.form != nil:
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		for key, value := range in.form {
			if err := w.WriteField(key, value); err != nil {
				return nil, err
			}
		}
		if err := w.Close(); err != nil {
			return nil, err
		}
		req.Header.SetContentType(w.FormDataContentType())
		req.SetBody(body.Bytes())
	case in.body != nil:
		body, err := json.Marshal(in.body)
		if err != nil {
			return nil, err
		}
		req.Header.SetContentType("application/json")
		req.SetBody(body)
	}

	done := make(chan *fasthttp.RequestCtx, 1)
	go func() {
		defer func() {
			if p := recover(); p != nil {
				t.app.lo.Error("panel request of juno crashed", "method", in.method, "path", in.path, "error", p, "stack", string(debug.Stack()))
				done <- nil
			}
		}()
		rctx := new(fasthttp.RequestCtx)
		rctx.Init(&req, &net.TCPAddr{IP: t.ip}, nil)
		rctx.SetUserValue(junoAgentKey{}, t.user.ID)
		t.panel(rctx)
		done <- rctx
	}()
	select {
	case rctx := <-done:
		if rctx == nil {
			return nil, envelope.NewError(envelope.GeneralError, t.app.i18n.T("globals.messages.somethingWentWrong"), nil)
		}
		return &rctx.Response, nil
	case <-ctx.Done():
		return nil, errJunoInterrupted
	}
}

// call makes a request to the panel's API and returns the data of its answer.
func (t *junoTurn) call(ctx context.Context, in panelRequest) (json.RawMessage, error) {
	res, err := t.send(ctx, in)
	if err != nil {
		return nil, err
	}
	var out struct {
		Status  string          `json:"status"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	body := res.Body()
	if err := json.Unmarshal(body, &out); err != nil {
		if res.StatusCode() < http.StatusBadRequest {
			// Not JSON: a file.
			return nil, panelError{message: t.app.i18n.T("juno.error.notText"), status: res.StatusCode()}
		}
		return nil, panelError{message: t.app.i18n.T("globals.messages.somethingWentWrong"), status: res.StatusCode()}
	}
	if res.StatusCode() >= http.StatusBadRequest || out.Status == "error" {
		return nil, panelError{message: cmp.Or(out.Message, t.app.i18n.T("globals.messages.somethingWentWrong")), status: res.StatusCode(), data: slices.Clone(out.Data)}
	}
	return slices.Clone(out.Data), nil
}

// junoToolError is what an error says to the agent, and to Juno.
func junoToolError(app *App, err error) string {
	var (
		refusal panelError
		usage   junoUsageError
	)
	switch {
	case errors.As(err, &refusal):
		return refusal.message
	case errors.As(err, &usage):
		return string(usage)
	case errors.Is(err, errJunoInterrupted):
		return app.i18n.T("juno.error.interrupted")
	}
	var known envelope.Error
	if !errors.As(err, &known) {
		app.lo.Error("error in a juno tool", "error", err)
	}
	return errorMessage(app, err)
}

// junoUsageError tells Juno what is wrong with a call. The agent does not see it.
type junoUsageError string

func (e junoUsageError) Error() string { return string(e) }

func usageError(format string, args ...any) error {
	return junoUsageError(fmt.Sprintf(format, args...))
}

// panelAction is something the API does that Juno may call by its path. What people ask for every day has a
// tool of its own.
type panelAction struct {
	area   string
	method string
	// path has {conversation} for a reference number, {message} for a message ID Juno has seen, and other
	// names for what the panel's own lists return.
	path string
	does string
	// query names the parameters taken after the path.
	query string
	// body is a value of the type the route reads, or nil when it takes none.
	body any
	// form tells a route that reads a multipart form: "fields" has one per key, any other name takes the JSON.
	form string
	note string
	// filing marks what reaches the court.
	filing bool
	// outside marks answers with text written by customers or third parties.
	outside bool
	// reads marks a POST that changes nothing.
	reads bool
	// slow marks what can take minutes.
	slow bool
}

// lookup reports whether the action only reads.
func (a panelAction) lookup() bool { return a.method == http.MethodGet || a.reads }

// The areas, in the order they are listed to Juno.
var panelAreas = []string{
	"conversations", "contacts", "tags", "macros", "views", "agents", "teams", "roles", "inboxes",
	"whatsapp_templates", "automations", "sla", "business_hours", "email_templates", "custom_attributes",
	"reports", "help_center", "ai", "integrations", "settings", "notifications", "viajud",
}

func panelActionsOf(area string) []panelAction {
	var out []panelAction
	for _, a := range panelActions {
		if a.area == area {
			out = append(out, a)
		}
	}
	return out
}

var (
	pathParam    = regexp.MustCompile(`\{([a-z_]+)\}`)
	safePathPart = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)
)

// matchPanelAction finds the action a call is for, and the values in its path. A fixed path such as /agents/me
// comes before one that takes any value there.
func matchPanelAction(method, path string) (action panelAction, values map[string]string, ok bool) {
	path = strings.TrimSuffix("/"+strings.Trim(strings.TrimPrefix(strings.TrimSpace(path), panelAPI), "/"), "/")
	given := strings.Split(path, "/")
	for _, a := range panelActions {
		want := strings.Split(a.path, "/")
		if a.method != strings.ToUpper(strings.TrimSpace(method)) || len(want) != len(given) {
			continue
		}
		if found, matches := pathValues(want, given); matches && (!ok || len(found) < len(values)) {
			action, values, ok = a, found, true
		}
	}
	return action, values, ok
}

func pathValues(want, given []string) (map[string]string, bool) {
	values := map[string]string{}
	for i := range want {
		if m := pathParam.FindStringSubmatch(want[i]); m != nil {
			value := strings.TrimPrefix(given[i], "#")
			if !safePathPart.MatchString(value) {
				return nil, false
			}
			values[m[1]] = value
		} else if want[i] != given[i] {
			return nil, false
		}
	}
	return values, true
}

// describe tells Juno how to call an action.
func (a panelAction) describe() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s %s: %s", a.method, a.path, a.does)
	if a.query != "" {
		fmt.Fprintf(&b, " Query: %s.", a.query)
	}
	if a.body != nil {
		fmt.Fprintf(&b, " Body: %s.", bodyShape(reflect.TypeOf(a.body), 0))
	}
	if a.note != "" {
		b.WriteString(" " + a.note)
	}
	if a.slow {
		b.WriteString(" It can take minutes.")
	}
	return b.String()
}

// The fields the panel fills in by itself.
var generatedFields = []string{"id", "uuid", "created_at", "updated_at", "usage_count", "meta_template_id", "rejection_reason"}

// bodyShape describes the JSON a type is read from.
func bodyShape(typ reflect.Type, depth int) string {
	for typ.Kind() == reflect.Pointer {
		typ = typ.Elem()
	}
	switch {
	case typ == reflect.TypeFor[time.Time]():
		return "date-time"
	case typ == reflect.TypeFor[json.RawMessage](), strings.HasSuffix(typ.String(), "types.JSONText"):
		return "JSON"
	case strings.HasPrefix(typ.String(), "null."):
		name := strings.ToLower(strings.TrimPrefix(typ.String(), "null."))
		if name == "json" {
			return "JSON"
		}
		return name + " or null"
	}
	switch typ.Kind() {
	case reflect.Struct:
		if depth > 3 {
			return "object"
		}
		var fields []string
		addFields(typ, depth, &fields)
		return "{" + strings.Join(fields, ", ") + "}"
	case reflect.Slice, reflect.Array:
		return "[" + bodyShape(typ.Elem(), depth+1) + "]"
	case reflect.Map:
		return "{" + bodyShape(typ.Key(), depth+1) + ": " + bodyShape(typ.Elem(), depth+1) + "}"
	case reflect.Bool:
		return "bool"
	case reflect.String:
		return "string"
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64, reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return "int"
	case reflect.Float32, reflect.Float64:
		return "number"
	}
	return "any"
}

func addFields(typ reflect.Type, depth int, fields *[]string) {
	for i := range typ.NumField() {
		f := typ.Field(i)
		name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
		if f.Anonymous && name == "" {
			addFields(f.Type, depth, fields)
			continue
		}
		if !f.IsExported() || name == "-" || (depth == 0 && slices.Contains(generatedFields, name)) {
			continue
		}
		*fields = append(*fields, cmp.Or(name, f.Name)+": "+bodyShape(f.Type, depth+1))
	}
}

// panelAnswer is what the panel answered, as Juno reads it.
func panelAnswer(data json.RawMessage) string {
	out := compactJSON(data)
	if cut := stringutil.TruncateRunes(out, junoMaxAnswerText); cut != out {
		return cut + "\n(cut: the answer is longer than this. Ask for less at a time.)"
	}
	return out
}

// compactJSON drops what an answer leaves empty, which costs Juno's attention and says nothing.
func compactJSON(data json.RawMessage) string {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var v any
	if err := decoder.Decode(&v); err != nil {
		return string(data)
	}
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(withoutEmpty(v)); err != nil {
		return string(data)
	}
	return strings.TrimSpace(out.String())
}

func withoutEmpty(v any) any {
	switch v := v.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, value := range v {
			value = withoutEmpty(value)
			switch value := value.(type) {
			case nil:
				continue
			case string:
				if value == "" {
					continue
				}
			case []any:
				if len(value) == 0 {
					continue
				}
			case map[string]any:
				if len(value) == 0 {
					continue
				}
			}
			out[key] = value
		}
		return out
	case []any:
		out := make([]any, len(v))
		for i := range v {
			out[i] = withoutEmpty(v[i])
		}
		return out
	}
	return v
}

// formFields turns the fields Juno gave into those of a form.
func formFields(kind string, body map[string]any) (map[string]string, error) {
	if kind != "fields" {
		b, err := json.Marshal(body)
		return map[string]string{kind: string(b)}, err
	}
	out := make(map[string]string, len(body))
	for key, value := range body {
		switch value := value.(type) {
		case nil:
		case string:
			out[key] = value
		case bool:
			out[key] = strconv.FormatBool(value)
		case float64:
			out[key] = strconv.FormatFloat(value, 'f', -1, 64)
		default:
			b, err := json.Marshal(value)
			if err != nil {
				return nil, err
			}
			out[key] = string(b)
		}
	}
	return out, nil
}
