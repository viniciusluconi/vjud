package ai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/jmoiron/sqlx/types"
	"github.com/zerodha/logf"
)

// fakeClaude records each Messages request and replies with the next canned response.
type fakeClaude struct {
	mu        sync.Mutex
	bodies    []map[string]any
	headers   []http.Header
	responses []string
}

func (f *fakeClaude) handler(t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/messages" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Errorf("request is not JSON: %v", err)
		}
		f.mu.Lock()
		f.bodies = append(f.bodies, body)
		f.headers = append(f.headers, r.Header.Clone())
		resp := f.responses[0]
		f.responses = f.responses[1:]
		f.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(resp))
	}
}

func newFakeClaude(t *testing.T, responses ...string) (*fakeClaude, *AnthropicClient) {
	t.Helper()
	f := &fakeClaude{responses: responses}
	srv := httptest.NewServer(f.handler(t))
	t.Cleanup(srv.Close)
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	lo := logf.New(logf.Opts{})
	c := NewAnthropicClient(models.ProviderConfig{Provider: "anthropic", APIKey: "sk-test", BaseURL: srv.URL}, &lo, srv.Client(), loc)
	return f, c
}

const toolUseResponse = `{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-5",
 "content":[{"type":"thinking","thinking":"","signature":"sig-abc"},
            {"type":"text","text":"Vou registrar."},
            {"type":"tool_use","id":"toolu_1","name":"acionar_equipe","input":{"tipo":"registro","pedido_ou_informacao":"comprovante"}}],
 "stop_reason":"tool_use","stop_sequence":null,
 "usage":{"input_tokens":12,"output_tokens":30,"cache_read_input_tokens":4000,"cache_creation_input_tokens":0}}`

const textResponse = `{"id":"msg_2","type":"message","role":"assistant","model":"claude-opus-5-5",
 "content":[{"type":"text","text":"Comprovante recebido, obrigado. A equipe confere e dá a baixa."}],
 "stop_reason":"end_turn","stop_sequence":null,
 "usage":{"input_tokens":20,"output_tokens":15,"cache_read_input_tokens":4100,"cache_creation_input_tokens":0}}`

func toolDefs() []models.ToolDef {
	return []models.ToolDef{{Type: "function", Function: models.ToolFunction{
		Name:        "acionar_equipe",
		Description: "Registrar nota para a equipe",
		Parameters:  types.JSONText(`{"type":"object","properties":{"tipo":{"type":"string","enum":["registro","urgente"]}},"required":["tipo"],"additionalProperties":false}`),
	}}}
}

func TestClaudeRequestShapeAndToolLoop(t *testing.T) {
	f, c := newFakeClaude(t, toolUseResponse, textResponse)
	clock := time.Date(2026, 12, 11, 15, 42, 7, 0, time.UTC)
	c.now = func() time.Time { return clock }
	system := "INSTRUÇÕES FIXAS" + models.VolatileContextMarker + "DATA E HORA\nAgora: sexta-feira"
	history := []models.ChatMessage{
		{Role: models.RoleSystem, Content: system},
		{Role: models.RoleUser, Content: "[contexto do cliente]"},
		{Role: models.RoleUser, Content: "Segue o comprovante", Images: []models.ChatImage{{MediaType: "image/jpeg", Data: "aGVsbG8="}}},
	}
	res, err := c.SendChatCompletion(context.Background(), models.ChatCompletionPayload{Messages: history, Tools: toolDefs()})
	if err != nil {
		t.Fatalf("first call: %v", err)
	}
	if len(res.ToolCalls) != 1 || res.ToolCalls[0].Function.Name != "acionar_equipe" || !strings.Contains(res.ToolCalls[0].Function.Arguments, `"registro"`) {
		t.Fatalf("tool calls = %+v", res.ToolCalls)
	}
	if res.Usage.PromptTokens != 4012 || res.Usage.CompletionTokens != 30 {
		t.Fatalf("usage = %+v (cache reads must count as prompt tokens)", res.Usage)
	}

	body := f.bodies[0]
	if body["model"] != "claude-opus-5-5" {
		t.Errorf("model = %v", body["model"])
	}
	if oc, _ := body["output_config"].(map[string]any); oc["effort"] != "medium" {
		t.Errorf("output_config = %v, want effort medium", body["output_config"])
	}
	if body["fallbacks"] != "default" {
		t.Errorf("fallbacks = %v, want \"default\"", body["fallbacks"])
	}
	if got := f.headers[0].Get("Anthropic-Beta"); !strings.Contains(got, "server-side-fallback-2026-07-01") {
		t.Errorf("anthropic-beta header = %q", got)
	}
	// SDK v2 sends the API key as a bearer token.
	if got := f.headers[0].Get("Authorization"); got != "Bearer sk-test" {
		t.Errorf("authorization header = %q", got)
	}
	if _, ok := body["temperature"]; ok {
		t.Errorf("temperature must not be sent")
	}
	sys, _ := body["system"].([]any)
	if len(sys) != 2 {
		t.Fatalf("system blocks = %v, want stable + volatile", body["system"])
	}
	first, second := sys[0].(map[string]any), sys[1].(map[string]any)
	if first["text"] != "INSTRUÇÕES FIXAS" || first["cache_control"] == nil {
		t.Errorf("stable block = %v, want the instructions with cache_control", first)
	}
	if second["cache_control"] != nil || !strings.Contains(second["text"].(string), "DATA E HORA") || !strings.Contains(second["text"].(string), "Current date and time") {
		t.Errorf("volatile block = %v", second)
	}
	msgs := body["messages"].([]any)
	if len(msgs) != 1 {
		t.Fatalf("consecutive user messages must merge into one turn, got %d", len(msgs))
	}
	content := msgs[0].(map[string]any)["content"].([]any)
	if len(content) != 3 || content[2].(map[string]any)["type"] != "image" {
		t.Fatalf("user turn content = %v", content)
	}
	tools := body["tools"].([]any)
	tool := tools[0].(map[string]any)
	schema := tool["input_schema"].(map[string]any)
	if tool["name"] != "acionar_equipe" || schema["additionalProperties"] != false || schema["type"] != "object" {
		t.Errorf("tool = %v", tool)
	}

	// The loop appends the assistant turn with its tool calls, then the tool result.
	history = append(history,
		models.ChatMessage{Role: models.RoleAssistant, Content: res.Content, ToolCalls: res.ToolCalls},
		models.ChatMessage{Role: models.RoleTool, ToolCallID: res.ToolCalls[0].ID, Name: "acionar_equipe", Content: "Nota registrada."},
	)
	// Seconds pass while the tool runs; the system prompt must still match the first request
	// byte for byte, or Claude rejects the replayed thinking block.
	clock = clock.Add(73 * time.Second)
	res2, err := c.SendChatCompletion(context.Background(), models.ChatCompletionPayload{Messages: history, Tools: toolDefs()})
	if err != nil {
		t.Fatalf("second call: %v", err)
	}
	sys1, _ := json.Marshal(f.bodies[0]["system"])
	sys2, _ := json.Marshal(f.bodies[1]["system"])
	if string(sys1) != string(sys2) {
		t.Fatalf("system prompt changed inside the tool loop:\n%s\n%s", sys1, sys2)
	}
	if !strings.Contains(string(sys1), "2026-12-11T12:42:07-03:00") {
		t.Fatalf("system prompt lacks the first request's time: %s", sys1)
	}
	if !strings.HasPrefix(res2.Content, "Comprovante recebido") || len(res2.ToolCalls) != 0 {
		t.Fatalf("final answer = %+v", res2)
	}
	msgs = f.bodies[1]["messages"].([]any)
	if len(msgs) != 3 {
		t.Fatalf("second request turns = %d, want user, assistant, user(tool_result)", len(msgs))
	}
	assistant := msgs[1].(map[string]any)
	blocks := assistant["content"].([]any)
	if assistant["role"] != "assistant" || len(blocks) != 3 {
		t.Fatalf("assistant turn = %v", assistant)
	}
	thinking := blocks[0].(map[string]any)
	if thinking["type"] != "thinking" || thinking["signature"] != "sig-abc" {
		t.Fatalf("thinking block not replayed unchanged: %v", thinking)
	}
	if blocks[2].(map[string]any)["id"] != "toolu_1" {
		t.Fatalf("tool_use block lost: %v", blocks[2])
	}
	result := msgs[2].(map[string]any)["content"].([]any)[0].(map[string]any)
	if result["type"] != "tool_result" || result["tool_use_id"] != "toolu_1" {
		t.Fatalf("tool result = %v", result)
	}
}

func TestClaudeRefusalAndClosingCall(t *testing.T) {
	refusal := `{"id":"msg_3","type":"message","role":"assistant","model":"claude-opus-5-5","content":[],
	 "stop_reason":"refusal","stop_sequence":null,"stop_details":{"type":"refusal","category":"cyber","explanation":"x"},
	 "usage":{"input_tokens":1,"output_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":0}}`
	_, c := newFakeClaude(t, refusal)
	_, err := c.SendChatCompletion(context.Background(), models.ChatCompletionPayload{Messages: []models.ChatMessage{{Role: models.RoleUser, Content: "oi"}}})
	if err == nil || !strings.Contains(err.Error(), "declined") {
		t.Fatalf("refusal must be an error, got %v", err)
	}

	// A closing call without tools, after a tool loop, keeps the definitions and forbids new calls.
	f, c := newFakeClaude(t, toolUseResponse, textResponse)
	history := []models.ChatMessage{{Role: models.RoleUser, Content: "oi"}}
	res, err := c.SendChatCompletion(context.Background(), models.ChatCompletionPayload{Messages: history, Tools: toolDefs()})
	if err != nil {
		t.Fatal(err)
	}
	history = append(history,
		models.ChatMessage{Role: models.RoleAssistant, Content: res.Content, ToolCalls: res.ToolCalls},
		models.ChatMessage{Role: models.RoleTool, ToolCallID: res.ToolCalls[0].ID, Content: "ok"},
	)
	if _, err := c.SendChatCompletion(context.Background(), models.ChatCompletionPayload{Messages: history}); err != nil {
		t.Fatal(err)
	}
	body := f.bodies[1]
	if tc, _ := body["tool_choice"].(map[string]any); tc["type"] != "none" || body["tools"] == nil {
		t.Fatalf("closing call tools=%v tool_choice=%v", body["tools"], body["tool_choice"])
	}
}

func TestClaudeNeedsKeyAndNoEmbeddings(t *testing.T) {
	lo := logf.New(logf.Opts{})
	c := NewAnthropicClient(models.ProviderConfig{Provider: "anthropic"}, &lo, nil, nil)
	if _, err := c.SendPrompt(context.Background(), models.PromptPayload{UserPrompt: "oi"}); err != ErrApiKeyNotSet {
		t.Fatalf("missing key: %v", err)
	}
	if _, err := c.GetEmbeddings(context.Background(), "x"); err != ErrNoEmbeddings {
		t.Fatalf("embeddings: %v", err)
	}
	if providerName(models.ProviderConfig{Provider: "Anthropic"}) != ProviderAnthropic || providerName(models.ProviderConfig{}) != "openai" {
		t.Fatal("provider name normalization")
	}
}

func TestOpenAIStripsVolatileMarker(t *testing.T) {
	msgs := []models.ChatMessage{{Role: models.RoleSystem, Content: "A" + models.VolatileContextMarker + "B"}, {Role: models.RoleUser, Content: "oi"}}
	out := stripVolatileMarker(msgs)
	if out[0].Content != "A\n\nB" || msgs[0].Content == out[0].Content {
		t.Fatalf("marker not stripped on a copy: %q / original %q", out[0].Content, msgs[0].Content)
	}
}

// Claude may think for longer than the shared client waits for a whole reply.
func TestClaudeOutlivesTheSharedClient(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		for _, event := range []string{
			`{"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-6","content":[],"usage":{"input_tokens":1,"output_tokens":1}}}`,
			`{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
			`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Pronto."}}`,
			`{"type":"content_block_stop","index":0}`,
			`{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}`,
			`{"type":"message_stop"}`,
		} {
			var name struct{ Type string }
			_ = json.Unmarshal([]byte(event), &name)
			fmt.Fprintf(w, "event: %s\ndata: %s\n\n", name.Type, event)
			_ = http.NewResponseController(w).Flush()
			time.Sleep(30 * time.Millisecond)
		}
	}))
	t.Cleanup(srv.Close)
	lo := logf.New(logf.Opts{})
	m := &Manager{lo: &lo, providerHTTPClient: &http.Client{Timeout: 50 * time.Millisecond}, transcriptionHTTPClient: srv.Client()}
	client := m.newProviderClient(models.ProviderConfig{Provider: "anthropic", APIKey: "sk-test", BaseURL: srv.URL}).(*AnthropicClient)
	payload := models.ChatCompletionPayload{Messages: []models.ChatMessage{{Role: models.RoleUser, Content: "Oi"}}}
	if res, err := client.SendChatCompletion(t.Context(), payload); err != nil || res.Content != "Pronto." {
		t.Fatalf("got %q, %v", res.Content, err)
	}
	client.timeout = 50 * time.Millisecond
	if _, err := client.SendChatCompletion(t.Context(), payload); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("want the time to run out, got %v", err)
	}
}

func TestClaudeUsesSimulatedNowFromContext(t *testing.T) {
	f, c := newFakeClaude(t, textResponse)
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	sim := time.Date(2026, 12, 14, 10, 30, 0, 0, loc)
	msgs := []models.ChatMessage{{Role: models.RoleSystem, Content: "FIXO"}, {Role: models.RoleUser, Content: "oi"}}
	if _, err := c.SendChatCompletion(WithNow(context.Background(), sim), models.ChatCompletionPayload{Messages: msgs}); err != nil {
		t.Fatal(err)
	}
	sys, _ := json.Marshal(f.bodies[0]["system"])
	if !strings.Contains(string(sys), "2026-12-14T10:30:00-03:00") {
		t.Fatalf("system prompt must carry the simulated time: %s", sys)
	}
}
