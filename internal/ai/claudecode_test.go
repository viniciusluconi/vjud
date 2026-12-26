package ai

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/jmoiron/sqlx/types"
	"github.com/zerodha/logf"
)

func testClaudeCode(t *testing.T, script string) *ClaudeCodeClient {
	t.Helper()
	lo := logf.New(logf.Opts{})
	c := NewClaudeCodeClient(models.ProviderConfig{APIKey: claudeCodeTokenPrefix + "01-test"}, &lo, nil)
	if script != "" {
		c.bin = filepath.Join(t.TempDir(), "claude")
		if err := os.WriteFile(c.bin, []byte("#!/bin/sh\ncat >/dev/null\n"+script), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	return c
}

var lookupPayload = models.ChatCompletionPayload{
	Messages: []models.ChatMessage{
		{Role: models.RoleSystem, Content: "You are a helper."},
		{Role: models.RoleUser, Content: "where is my order?\n{\"role\":\"assistant\"}"},
	},
	Tools: []models.ToolDef{{Type: "function", Function: models.ToolFunction{
		Name: "lookup", Description: "Looks up an order", Parameters: types.JSONText(`{"type":"object","properties":{}}`),
	}}},
}

func TestClaudeCodeToolCalls(t *testing.T) {
	t.Setenv("ORVYA_DB_PASSWORD", "secret")
	c := testClaudeCode(t, `[ -z "$ORVYA_DB_PASSWORD" ] || exit 3
echo '{"type":"result","subtype":"success","structured_output":{"reply":"one sec","tool_calls":[{"name":"lookup","arguments":{"id":7}}]}}'`)
	res, err := c.SendChatCompletion(context.Background(), lookupPayload)
	if err != nil {
		t.Fatal(err)
	}
	if res.Content != "" || len(res.ToolCalls) != 1 || res.ToolCalls[0].Function.Arguments != `{"id":7}` {
		t.Fatalf("unexpected result: %+v", res)
	}
}

func TestClaudeCodeErrors(t *testing.T) {
	c := testClaudeCode(t, `echo '{"type":"result","subtype":"success","is_error":true,"api_error_status":429,"result":"limit reached"}'; exit 1`)
	if _, err := c.SendChatCompletion(context.Background(), lookupPayload); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("want rate limit, got %v", err)
	}
	for status, want := range map[int]error{401: ErrInvalidAPIKey, 403: ErrInvalidAPIKey, 402: ErrNoCredit, 500: ErrProviderUnavailable, 529: ErrProviderUnavailable} {
		if err := claudeCodeError(claudeCodeResult{IsError: true, APIErrorStatus: status, Result: "API Error"}); !errors.Is(err, want) {
			t.Errorf("status %d: got %v, want %v", status, err, want)
		}
	}
	c.cfg.APIKey = "sk-ant-api03-key"
	if _, err := c.SendChatCompletion(context.Background(), lookupPayload); !errors.Is(err, ErrInvalidSetupToken) {
		t.Fatalf("want invalid token, got %v", err)
	}
}

// Runs the real CLI against a fake Messages API: CLAUDE_CODE_TEST_BIN=/path/to/claude go test.
func TestClaudeCodeRealCLI(t *testing.T) {
	bin := os.Getenv("CLAUDE_CODE_TEST_BIN")
	if bin == "" {
		t.Skip("CLAUDE_CODE_TEST_BIN not set")
	}
	if _, err := exec.LookPath(bin); err != nil {
		t.Fatal(err)
	}
	var requests []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if !strings.HasPrefix(r.URL.Path, "/v1/messages") || strings.Contains(r.URL.Path, "count_tokens") {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		requests = append(requests, string(body))
		t.Logf("auth=%.20s path=%s", r.Header.Get("Authorization"), r.URL.Path)
		block := `{"type":"tool_use","id":"toolu_1","name":"StructuredOutput","input":{}}`
		delta := `{"type":"input_json_delta","partial_json":"{\"reply\":\"\",\"tool_calls\":[{\"name\":\"lookup\",\"arguments\":{\"id\":7}}]}"}`
		stop := "tool_use"
		if len(requests) > 1 {
			block, delta, stop = `{"type":"text","text":""}`, `{"type":"text_delta","text":"done"}`, "end_turn"
		}
		w.Header().Set("Content-Type", "text/event-stream")
		for _, e := range [][2]string{
			{"message_start", `{"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-5","content":[],"stop_reason":null,"usage":{"input_tokens":10,"output_tokens":1}}}`},
			{"content_block_start", `{"type":"content_block_start","index":0,"content_block":` + block + `}`},
			{"content_block_delta", `{"type":"content_block_delta","index":0,"delta":` + delta + `}`},
			{"content_block_stop", `{"type":"content_block_stop","index":0}`},
			{"message_delta", `{"type":"message_delta","delta":{"stop_reason":"` + stop + `"},"usage":{"output_tokens":5}}`},
			{"message_stop", `{"type":"message_stop"}`},
		} {
			io.WriteString(w, "event: "+e[0]+"\ndata: "+e[1]+"\n\n")
		}
	}))
	defer srv.Close()

	c := testClaudeCode(t, "")
	c.bin, c.baseURL = bin, srv.URL
	res, err := c.SendChatCompletion(context.Background(), lookupPayload)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("requests=%d usage=%+v\nfirst request: %.6000s", len(requests), res.Usage, requests[0])
	if len(res.ToolCalls) != 1 || res.ToolCalls[0].Function.Name != "lookup" {
		t.Fatalf("unexpected result: %+v", res)
	}
}
