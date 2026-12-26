package ai

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

// What goes wrong at a provider is told in the workspace's language. What the provider wrote only shows when nothing else explains it.
func TestProviderErrorsAreTold(t *testing.T) {
	var (
		translations = testutil.NewI18n(t)
		lo           = logf.New(logf.Opts{Level: logf.FatalLevel})
		m            = &Manager{i18n: translations, lo: &lo}
		question     = models.ChatCompletionPayload{Messages: []models.ChatMessage{{Role: models.RoleUser, Content: "oi"}}}
	)
	answering := func(t *testing.T, status int, contentType, body string) string {
		t.Helper()
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", contentType)
			// The SDK does not wait to try again.
			w.Header().Set("x-should-retry", "false")
			w.WriteHeader(status)
			w.Write([]byte(body))
		}))
		t.Cleanup(srv.Close)
		return srv.URL
	}
	failure := func(kind, message string) string {
		return `{"type":"error","error":{"type":"` + kind + `","message":"` + message + `"}}`
	}
	ended := func(reason string) string {
		return `{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-6","content":[{"type":"text","text":"Pela met"}],
			"stop_reason":"` + reason + `","usage":{"input_tokens":1,"output_tokens":1}}`
	}

	for name, tc := range map[string]struct {
		status       int
		contentType  string
		body         string
		key          string
		is           error
		inTheirWords string
	}{
		"key":               {401, "application/json", failure("authentication_error", "invalid x-api-key"), "ai.invalidAPIKey", ErrInvalidAPIKey, ""},
		"no permission":     {403, "application/json", failure("permission_error", "not allowed"), "ai.invalidAPIKey", ErrInvalidAPIKey, ""},
		"credit":            {400, "application/json", failure("invalid_request_error", "Your credit balance is too low to access the Anthropic API."), "ai.noCredit", ErrNoCredit, ""},
		"too many":          {429, "application/json", failure("rate_limit_error", "slow down"), "ai.rateLimited", ErrRateLimited, ""},
		"overloaded":        {529, "application/json", failure("overloaded_error", "Overloaded"), "ai.providerUnavailable", ErrProviderUnavailable, ""},
		"half way":          {200, "text/event-stream", "event: error\ndata: " + failure("overloaded_error", "Overloaded") + "\n\n", "ai.providerUnavailable", ErrProviderUnavailable, ""},
		"the request":       {400, "application/json", failure("invalid_request_error", "The PDF specified was not valid."), "ai.providerSaid", ErrRequestRefused, "The PDF specified was not valid."},
		"declined":          {200, "application/json", ended("refusal"), "ai.declined", ErrDeclined, ""},
		"cut in the middle": {200, "application/json", ended("max_tokens"), "ai.replyTooLong", ErrReplyTooLong, ""},
	} {
		t.Run(name, func(t *testing.T) {
			client := NewAnthropicClient(models.ProviderConfig{APIKey: "sk-test", BaseURL: answering(t, tc.status, tc.contentType, tc.body)}, &lo, nil, nil)
			client.stream = strings.HasPrefix(tc.contentType, "text/event-stream")
			_, err := client.SendChatCompletion(t.Context(), question)
			if !errors.Is(err, tc.is) {
				t.Fatalf("got %v, want %v", err, tc.is)
			}
			want := translations.T(tc.key)
			if tc.inTheirWords != "" {
				want = translations.Ts(tc.key, "error", tc.inTheirWords)
			}
			if got := m.providerError(err).Error(); got != want {
				t.Fatalf("told %q, want %q", got, want)
			}
		})
	}

	t.Run("nobody there", func(t *testing.T) {
		srv := httptest.NewServer(http.NotFoundHandler())
		srv.Close()
		client := NewAnthropicClient(models.ProviderConfig{APIKey: "sk-test", BaseURL: srv.URL}, &lo, nil, nil)
		_, err := client.SendChatCompletion(t.Context(), question)
		if got := m.providerError(err).Error(); got != translations.T("ai.providerUnavailable") {
			t.Fatalf("told %q (%v)", got, err)
		}
	})

	t.Run("what an OpenAI-compatible provider refuses", func(t *testing.T) {
		for name, tc := range map[string]struct{ contentType, body, want string }{
			"an object":     {"application/json", `{"error":{"message":"The model does not exist","code":"model_not_found"}}`, translations.Ts("ai.providerSaid", "error", "The model does not exist")},
			"a text":        {"application/json", `{"error":"model not found, try pulling it first"}`, translations.Ts("ai.providerSaid", "error", "model not found, try pulling it first")},
			"a proxy":       {"text/html", `<html><h1>404 Not Found</h1></html>`, translations.T("ai.providerUnavailable")},
			"an empty body": {"application/json", `{}`, translations.T("ai.providerUnavailable")},
		} {
			client := NewOpenAIClient(models.ProviderConfig{APIKey: "k", BaseURL: answering(t, 404, tc.contentType, tc.body)}, &lo, http.DefaultClient, time.UTC)
			_, err := client.SendChatCompletion(t.Context(), question)
			if got := m.providerError(err).Error(); got != tc.want {
				t.Errorf("%s: told %q, want %q (%v)", name, got, tc.want, err)
			}
			if !strings.Contains(err.Error(), "404") {
				t.Errorf("%s: the log lost the status: %v", name, err)
			}
		}
	})

	t.Run("an answer nobody understands", func(t *testing.T) {
		url := answering(t, 200, "application/json", `<html>`)
		_, err := NewOpenAIClient(models.ProviderConfig{APIKey: "k", BaseURL: url}, &lo, http.DefaultClient, time.UTC).SendChatCompletion(t.Context(), question)
		if got := m.providerError(err).Error(); got != translations.T("ai.providerUnavailable") {
			t.Fatalf("told %q (%v)", got, err)
		}
	})

	t.Run("half an answer of an OpenAI-compatible provider", func(t *testing.T) {
		url := answering(t, 200, "application/json", `{"choices":[{"message":{"content":"Pela met"},"finish_reason":"length"}]}`)
		_, err := NewOpenAIClient(models.ProviderConfig{APIKey: "k", BaseURL: url}, &lo, http.DefaultClient, time.UTC).SendChatCompletion(t.Context(), question)
		if !errors.Is(err, ErrReplyTooLong) {
			t.Fatalf("got %v", err)
		}
	})
}
