package ai

// Native Claude provider, on the official Anthropic Go SDK (Messages API). It adapts the
// OpenAI-shaped payloads the rest of the AI package uses: system messages become cached system
// blocks, tool results are grouped into one user turn, and Claude's assistant turns (including
// thinking blocks) are carried through the tool loop unchanged, as the API requires.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
	"github.com/anthropics/anthropic-sdk-go/v2/packages/param"
	"github.com/zerodha/logf"
)

const (
	// ProviderAnthropic selects this client in a provider config.
	ProviderAnthropic = "anthropic"

	defaultAnthropicModel     = "claude-opus-5-5"
	defaultAnthropicMaxTokens = 16000
	defaultAnthropicEffort    = "medium"

	// claudeTimeout bounds a reply and its retries, except those of the document runs.
	claudeTimeout = 3 * time.Minute

	// anthropicAssistantKey wraps a Claude assistant turn stored in the first tool call's
	// ExtraContent, so the next request of the tool loop replays it byte for byte.
	anthropicAssistantKey = "anthropic_assistant"
	// anthropicTimeKey stores, next to that turn, the time the run's first request put in the
	// system prompt. Every later request of the run reuses it: Claude rejects replayed thinking
	// when the system prompt differs from the one that produced it.
	anthropicTimeKey = "anthropic_time"
)

// ErrNoEmbeddings is returned when Claude is configured as the embedding provider.
var ErrNoEmbeddings = errors.New("claude does not offer embeddings; configure an OpenAI-compatible embedding provider")

// serverFallbackModels accept the server-side refusal fallback ("default" routing).
var serverFallbackModels = map[string]bool{
	"claude-fable-5-2":  true,
	"claude-fable-5-1":  true,
	"claude-opus-5-6":   true,
	"claude-opus-5-5":   true,
	"claude-opus-5":     true,
	"claude-sonnet-5-6": true,
	"claude-sonnet-5-5": true,
}

var anthropicEfforts = map[string]anthropic.BetaOutputConfigEffort{
	"low":    anthropic.BetaOutputConfigEffortLow,
	"medium": anthropic.BetaOutputConfigEffortMedium,
	"high":   anthropic.BetaOutputConfigEffortHigh,
	"xhigh":  anthropic.BetaOutputConfigEffortXhigh,
	"max":    anthropic.BetaOutputConfigEffortMax,
}

var anthropicImageTypes = map[string]anthropic.BetaBase64ImageSourceMediaType{
	"image/jpeg": anthropic.BetaBase64ImageSourceMediaTypeImageJPEG,
	"image/jpg":  anthropic.BetaBase64ImageSourceMediaTypeImageJPEG,
	"image/png":  anthropic.BetaBase64ImageSourceMediaTypeImagePNG,
	"image/gif":  anthropic.BetaBase64ImageSourceMediaTypeImageGIF,
	"image/webp": anthropic.BetaBase64ImageSourceMediaTypeImageWebP,
}

// AnthropicClient talks to Claude through the Messages API.
type AnthropicClient struct {
	client anthropic.Client
	cfg    models.ProviderConfig
	lo     *logf.Logger
	loc    *time.Location
	// lastTools lets a closing request without tools still carry the definitions of the tool
	// calls already in its history, which the API requires.
	lastTools []anthropic.BetaToolUnionParam
	// now is the clock; tests replace it.
	now func() time.Time
	// stream reads the reply as it is written: a long document outlives the API's limit for a single response.
	stream bool
	// timeout bounds a request and its retries; 0 leaves it to the context.
	timeout time.Duration
}

// NewAnthropicClient builds a Claude client from the provider config.
func NewAnthropicClient(cfg models.ProviderConfig, lo *logf.Logger, httpClient *http.Client, loc *time.Location) *AnthropicClient {
	opts := []option.RequestOption{option.WithAPIKey(cfg.APIKey)}
	if base := strings.TrimSpace(cfg.BaseURL); base != "" {
		opts = append(opts, option.WithBaseURL(base))
	}
	if httpClient != nil {
		opts = append(opts, option.WithHTTPClient(httpClient))
	}
	if loc == nil {
		loc = time.UTC
	}
	return &AnthropicClient{client: anthropic.NewClient(opts...), cfg: cfg, lo: lo, loc: loc, now: time.Now}
}

func (a *AnthropicClient) model() string {
	if m := strings.TrimSpace(a.cfg.Model); m != "" {
		return m
	}
	return defaultAnthropicModel
}

// SendPrompt sends one system + user prompt and returns the text reply.
func (a *AnthropicClient) SendPrompt(ctx context.Context, payload models.PromptPayload) (string, error) {
	res, err := a.SendChatCompletion(ctx, models.ChatCompletionPayload{
		Messages: []models.ChatMessage{
			{Role: models.RoleSystem, Content: payload.SystemPrompt},
			{Role: models.RoleUser, Content: payload.UserPrompt},
		},
	})
	if err != nil {
		return "", err
	}
	return res.Content, nil
}

// GetEmbeddings is not offered by Claude.
func (a *AnthropicClient) GetEmbeddings(context.Context, string) ([]float32, error) {
	return nil, ErrNoEmbeddings
}

// GetEmbeddingsBatch is not offered by Claude.
func (a *AnthropicClient) GetEmbeddingsBatch(context.Context, []string) ([][]float32, error) {
	return nil, ErrNoEmbeddings
}

// SendChatCompletion runs one Messages request and returns the assistant turn.
func (a *AnthropicClient) SendChatCompletion(ctx context.Context, payload models.ChatCompletionPayload) (models.ChatCompletionResult, error) {
	if strings.TrimSpace(a.cfg.APIKey) == "" {
		return models.ChatCompletionResult{}, ErrApiKeyNotSet
	}
	now := conversationTime(payload.Messages, NowFrom(ctx, a.now()))
	params, err := a.buildParams(payload, now)
	if err != nil {
		return models.ChatCompletionResult{}, err
	}
	a.lo.Debug("claude request", "model", params.Model, "messages", len(params.Messages), "tools", len(params.Tools), "system_blocks", len(params.System))

	if a.timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, a.timeout)
		defer cancel()
	}
	resp, err := a.send(ctx, params, payload.OnText)
	if err != nil {
		return models.ChatCompletionResult{}, claudeError(err)
	}
	return a.parseResponse(resp, now)
}

// claudeError tells what kind of problem an error of Claude's API is, as the other clients do.
func claudeError(err error) error {
	var kind error
	if apiErr, ok := errors.AsType[*anthropic.Error](err); ok {
		// An error in the middle of a reply has the status of the reply, 200, and only its type says what happened.
		switch status, what := apiErr.StatusCode, string(apiErr.Type()); {
		case status == http.StatusPaymentRequired, what == "billing_error", strings.Contains(strings.ToLower(apiErr.Message), "credit balance"):
			kind = ErrNoCredit
		case status == http.StatusUnauthorized, status == http.StatusForbidden, what == "authentication_error", what == "permission_error":
			kind = ErrInvalidAPIKey
		case status == http.StatusTooManyRequests, what == "rate_limit_error":
			kind = ErrRateLimited
		case status >= http.StatusInternalServerError, what == "api_error", what == "overloaded_error", what == "timeout_error":
			kind = ErrProviderUnavailable
		case status == http.StatusBadRequest, status == http.StatusRequestEntityTooLarge:
			kind = ErrRequestRefused
		}
	} else if _, ok := errors.AsType[*url.Error](err); ok {
		kind = ErrProviderUnavailable
	}
	if kind == nil {
		return err
	}
	return fmt.Errorf("%w: %w", kind, err)
}

func (a *AnthropicClient) send(ctx context.Context, params anthropic.BetaMessageNewParams, onText func(string)) (*anthropic.BetaMessage, error) {
	if !a.stream && onText == nil {
		return a.client.Beta.Messages.New(ctx, params)
	}
	stream := a.client.Beta.Messages.NewStreaming(ctx, params)
	defer stream.Close()
	var (
		msg  anthropic.BetaMessage
		text strings.Builder
	)
	for stream.Next() {
		event := stream.Current()
		if err := msg.Accumulate(event); err != nil {
			return nil, fmt.Errorf("reading claude reply: %w", err)
		}
		if onText == nil {
			continue
		}
		switch {
		case event.Type == "content_block_start" && event.ContentBlock.Type == "text" && text.Len() > 0:
			text.WriteString("\n\n")
		case event.Type == "content_block_delta" && event.Delta.Type == "text_delta" && event.Delta.Text != "":
			text.WriteString(event.Delta.Text)
			onText(text.String())
		}
	}
	if err := stream.Err(); err != nil {
		return nil, err
	}
	return &msg, nil
}

type nowKey struct{}

// WithNow fixes the moment the providers put in the prompt, for previews that simulate another time.
func WithNow(ctx context.Context, t time.Time) context.Context {
	return context.WithValue(ctx, nowKey{}, t)
}

// NowFrom returns the moment fixed by WithNow, or fallback.
func NowFrom(ctx context.Context, fallback time.Time) time.Time {
	if t, ok := ctx.Value(nowKey{}).(time.Time); ok && !t.IsZero() {
		return t
	}
	return fallback
}

// conversationTime returns the time stored with the run's replayed Claude turns, so the whole
// tool loop sends a byte-identical system prompt; a new conversation gets fallback.
func conversationTime(msgs []models.ChatMessage, fallback time.Time) time.Time {
	for _, msg := range msgs {
		if msg.Role != models.RoleAssistant || len(msg.ToolCalls) == 0 || len(msg.ToolCalls[0].ExtraContent) == 0 {
			continue
		}
		var wrapper map[string]json.RawMessage
		if json.Unmarshal(msg.ToolCalls[0].ExtraContent, &wrapper) != nil {
			continue
		}
		var stamp string
		if raw, ok := wrapper[anthropicTimeKey]; ok && json.Unmarshal(raw, &stamp) == nil {
			if t, err := time.Parse(time.RFC3339Nano, stamp); err == nil {
				return t
			}
		}
	}
	return fallback
}

// buildParams converts the OpenAI-shaped payload into a Messages request.
func (a *AnthropicClient) buildParams(payload models.ChatCompletionPayload, now time.Time) (anthropic.BetaMessageNewParams, error) {
	var stable, volatile []string
	var turns []models.ChatMessage
	for _, msg := range payload.Messages {
		if msg.Role != models.RoleSystem {
			turns = append(turns, msg)
			continue
		}
		s, v := splitVolatile(msg.Content)
		if s = strings.TrimSpace(s); s != "" {
			stable = append(stable, s)
		}
		if v = strings.TrimSpace(v); v != "" {
			volatile = append(volatile, v)
		}
	}
	// Same time context the OpenAI client adds, kept out of the cached block: it changes every call.
	local := now.In(a.loc)
	volatile = append(volatile, fmt.Sprintf(timeContextPrompt, a.loc, local.Format(time.RFC3339), local.Weekday()))

	var system []anthropic.BetaTextBlockParam
	if len(stable) > 0 {
		system = append(system, anthropic.BetaTextBlockParam{
			Text:         strings.Join(stable, "\n\n"),
			CacheControl: anthropic.NewBetaCacheControlEphemeralParam(),
		})
	}
	system = append(system, anthropic.BetaTextBlockParam{Text: strings.Join(volatile, "\n\n")})

	tools, err := convertTools(payload.Tools)
	if err != nil {
		return anthropic.BetaMessageNewParams{}, err
	}
	messages, hasToolBlocks, err := convertMessages(turns)
	if err != nil {
		return anthropic.BetaMessageNewParams{}, err
	}

	maxTokens := int64(a.cfg.MaxTokens)
	if maxTokens <= 0 {
		maxTokens = defaultAnthropicMaxTokens
	}
	effort := anthropicEfforts[strings.ToLower(strings.TrimSpace(a.cfg.ReasoningEffort))]
	if effort == "" {
		effort = anthropicEfforts[defaultAnthropicEffort]
	}
	params := anthropic.BetaMessageNewParams{
		Model:     a.model(),
		MaxTokens: maxTokens,
		System:    system,
		Messages:  messages,
		// Caches the conversation so far too; the explicit breakpoint above covers the instructions.
		CacheControl: anthropic.NewBetaCacheControlEphemeralParam(),
		OutputConfig: anthropic.BetaOutputConfigParam{Effort: effort},
	}
	switch {
	case len(tools) > 0:
		a.lastTools = tools
		params.Tools = tools
	case hasToolBlocks && len(a.lastTools) > 0:
		// The closing request of an exhausted tool loop: keep the definitions, forbid new calls.
		params.Tools = a.lastTools
		params.ToolChoice = anthropic.BetaToolChoiceUnionParam{OfNone: &anthropic.BetaToolChoiceNoneParam{}}
	}
	if serverFallbackModels[params.Model] {
		params.Betas = []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01}
		params.Fallbacks = anthropic.BetaFallbacksParamOfDefault()
	}
	return params, nil
}

// splitVolatile separates the cacheable part of a system prompt from the part after the marker.
func splitVolatile(s string) (string, string) {
	before, after, found := strings.Cut(s, models.VolatileContextMarker)
	if !found {
		return s, ""
	}
	return before, after
}

func convertTools(defs []models.ToolDef) ([]anthropic.BetaToolUnionParam, error) {
	out := make([]anthropic.BetaToolUnionParam, 0, len(defs))
	for _, d := range defs {
		schema := map[string]any{}
		if len(d.Function.Parameters) > 0 {
			if err := json.Unmarshal(d.Function.Parameters, &schema); err != nil {
				return nil, fmt.Errorf("tool %q: invalid parameters schema: %w", d.Function.Name, err)
			}
		}
		input := anthropic.BetaToolInputSchemaParam{Properties: schema["properties"]}
		if req, ok := schema["required"].([]any); ok {
			for _, r := range req {
				if s, ok := r.(string); ok {
					input.Required = append(input.Required, s)
				}
			}
		}
		extra := map[string]any{}
		for k, v := range schema {
			if k != "type" && k != "properties" && k != "required" {
				extra[k] = v
			}
		}
		if len(extra) > 0 {
			input.ExtraFields = extra
		}
		if input.Properties == nil {
			input.Properties = map[string]any{}
		}
		tool := anthropic.BetaToolParam{Name: d.Function.Name, InputSchema: input}
		if desc := strings.TrimSpace(d.Function.Description); desc != "" {
			tool.Description = anthropic.String(desc)
		}
		out = append(out, anthropic.BetaToolUnionParam{OfTool: &tool})
	}
	return out, nil
}

// convertMessages turns the non-system history into alternating user/assistant turns. Consecutive
// same-role messages merge into one turn, and tool results join the user turn that follows a call.
func convertMessages(turns []models.ChatMessage) ([]anthropic.BetaMessageParam, bool, error) {
	var (
		out           []anthropic.BetaMessageParam
		userBlocks    []anthropic.BetaContentBlockParamUnion
		lastRole      string
		hasToolBlocks bool
		// restored marks assistant turns replayed verbatim; nothing may be appended to them.
		restored = map[int]bool{}
	)
	flushUser := func() {
		if len(userBlocks) > 0 {
			out = append(out, anthropic.NewBetaUserMessage(userBlocks...))
			userBlocks = nil
		}
	}
	for _, msg := range turns {
		switch msg.Role {
		case models.RoleUser, models.RoleTool:
			if msg.Role == models.RoleTool {
				hasToolBlocks = true
				userBlocks = append(userBlocks, anthropic.NewBetaToolResultBlock(msg.ToolCallID, nonEmpty(msg.Content, "(sem resultado)"), false))
			} else {
				if text := strings.TrimSpace(msg.Content); text != "" {
					userBlocks = append(userBlocks, anthropic.NewBetaTextBlock(msg.Content))
				}
				for _, img := range msg.Images {
					mt, ok := anthropicImageTypes[strings.ToLower(img.MediaType)]
					if !ok || img.Data == "" {
						continue
					}
					userBlocks = append(userBlocks, anthropic.BetaContentBlockParamUnion{OfImage: &anthropic.BetaImageBlockParam{
						Source: anthropic.BetaImageBlockParamSourceUnion{OfBase64: &anthropic.BetaBase64ImageSourceParam{Data: img.Data, MediaType: mt}},
					}})
				}
				for _, doc := range msg.Documents {
					if doc.Data == "" {
						continue
					}
					block := &anthropic.BetaRequestDocumentBlockParam{
						Source: anthropic.BetaRequestDocumentBlockSourceUnionParam{OfBase64: &anthropic.BetaBase64PDFSourceParam{Data: doc.Data}},
					}
					if doc.Name != "" {
						block.Title = anthropic.String(doc.Name)
					}
					userBlocks = append(userBlocks, anthropic.BetaContentBlockParamUnion{OfDocument: block})
				}
			}
			lastRole = models.RoleUser
		case models.RoleAssistant:
			flushUser()
			blocks, raw, err := assistantBlocks(msg)
			if err != nil {
				return nil, false, err
			}
			if len(msg.ToolCalls) > 0 {
				hasToolBlocks = true
			}
			switch {
			case raw != nil:
				restored[len(out)] = true
				out = append(out, anthropic.BetaMessageParam{OfAssistant: raw})
			case len(blocks) == 0:
				continue
			case lastRole == models.RoleAssistant && len(out) > 0 && out[len(out)-1].OfAssistant != nil && !restored[len(out)-1]:
				prev := out[len(out)-1].OfAssistant
				prev.Content = append(prev.Content, blocks...)
			default:
				out = append(out, anthropic.BetaMessageParam{OfAssistant: &anthropic.BetaAssistantMessageParam{Content: blocks}})
			}
			lastRole = models.RoleAssistant
		}
	}
	flushUser()
	if len(out) == 0 || out[0].OfUser == nil {
		// The first turn must be the user's.
		out = append([]anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock("(início da conversa)"))}, out...)
	}
	if out[len(out)-1].OfAssistant != nil {
		// Current models take no assistant prefill: end on a user turn.
		out = append(out, anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock("(continue a partir do histórico acima)")))
	}
	return out, hasToolBlocks, nil
}

// assistantBlocks rebuilds an assistant turn: the stored Claude turn when there is one (it carries
// the thinking blocks the tool loop must replay unchanged), otherwise text and tool calls.
func assistantBlocks(msg models.ChatMessage) ([]anthropic.BetaContentBlockParamUnion, *anthropic.BetaAssistantMessageParam, error) {
	if len(msg.ToolCalls) > 0 && len(msg.ToolCalls[0].ExtraContent) > 0 {
		var wrapper map[string]json.RawMessage
		if err := json.Unmarshal(msg.ToolCalls[0].ExtraContent, &wrapper); err == nil {
			if raw, ok := wrapper[anthropicAssistantKey]; ok && len(raw) > 0 {
				restored := param.Override[anthropic.BetaAssistantMessageParam](raw)
				return nil, &restored, nil
			}
		}
	}
	var blocks []anthropic.BetaContentBlockParamUnion
	if text := strings.TrimSpace(msg.Content); text != "" {
		blocks = append(blocks, anthropic.NewBetaTextBlock(msg.Content))
	}
	for _, tc := range msg.ToolCalls {
		var input any = map[string]any{}
		if args := strings.TrimSpace(tc.Function.Arguments); args != "" {
			if err := json.Unmarshal([]byte(args), &input); err != nil {
				return nil, nil, fmt.Errorf("tool call %q: invalid arguments: %w", tc.Function.Name, err)
			}
		}
		blocks = append(blocks, anthropic.BetaContentBlockParamUnion{OfToolUse: &anthropic.BetaToolUseBlockParam{ID: tc.ID, Name: tc.Function.Name, Input: input}})
	}
	return blocks, nil, nil
}

// parseResponse maps the Claude message to text or tool calls, keeping the whole assistant turn
// for replay when the model asks for tools.
func (a *AnthropicClient) parseResponse(resp *anthropic.BetaMessage, now time.Time) (models.ChatCompletionResult, error) {
	usage := models.TokenUsage{
		PromptTokens:     int(resp.Usage.InputTokens + resp.Usage.CacheReadInputTokens + resp.Usage.CacheCreationInputTokens),
		CompletionTokens: int(resp.Usage.OutputTokens),
	}
	usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
	a.lo.Debug("claude response", "model", resp.Model, "stop_reason", resp.StopReason,
		"input_tokens", resp.Usage.InputTokens, "cache_read_tokens", resp.Usage.CacheReadInputTokens,
		"cache_write_tokens", resp.Usage.CacheCreationInputTokens, "output_tokens", resp.Usage.OutputTokens)

	switch resp.StopReason {
	case anthropic.BetaStopReasonRefusal:
		return models.ChatCompletionResult{}, fmt.Errorf("%w (%s)", ErrDeclined, resp.StopDetails.Category)
	case anthropic.BetaStopReasonMaxTokens:
		return models.ChatCompletionResult{}, fmt.Errorf("%w (%d output tokens)", ErrReplyTooLong, resp.Usage.OutputTokens)
	}

	var texts []string
	var calls []models.ToolCall
	for _, block := range resp.Content {
		switch b := block.AsAny().(type) {
		case anthropic.BetaTextBlock:
			if t := strings.TrimSpace(b.Text); t != "" {
				texts = append(texts, b.Text)
			}
		case anthropic.BetaToolUseBlock:
			args := b.JSON.Input.Raw()
			if strings.TrimSpace(args) == "" {
				args = "{}"
			}
			calls = append(calls, models.ToolCall{ID: b.ID, Type: "function", Function: models.ToolCallFunction{Name: b.Name, Arguments: args}})
		}
	}
	res := models.ChatCompletionResult{Content: strings.TrimSpace(strings.Join(texts, "\n\n")), ToolCalls: calls, Usage: usage}
	if len(calls) > 0 {
		assistant := resp.ToParam().OfAssistant
		if assistant != nil {
			raw, err := json.Marshal(assistant)
			if err != nil {
				return models.ChatCompletionResult{}, fmt.Errorf("encoding claude assistant turn: %w", err)
			}
			stamp, _ := json.Marshal(now.Format(time.RFC3339Nano))
			wrapper, _ := json.Marshal(map[string]json.RawMessage{anthropicAssistantKey: raw, anthropicTimeKey: stamp})
			res.ToolCalls[0].ExtraContent = wrapper
		}
	}
	return res, nil
}

func nonEmpty(s, fallback string) string {
	if strings.TrimSpace(s) == "" {
		return fallback
	}
	return s
}

// providerName normalizes the provider field of a config.
func providerName(cfg models.ProviderConfig) string {
	switch p := strings.ToLower(strings.TrimSpace(cfg.Provider)); p {
	case ProviderAnthropic, ProviderClaudeCode:
		return p
	}
	return "openai"
}

// isClaudeProvider reports whether the provider is Claude, by API key or by subscription.
func isClaudeProvider(name string) bool {
	return name == ProviderAnthropic || name == ProviderClaudeCode
}

// newProviderClient returns the client for the configured provider.
func (m *Manager) newProviderClient(cfg models.ProviderConfig) ProviderClient {
	switch providerName(cfg) {
	case ProviderClaudeCode:
		return NewClaudeCodeClient(cfg, m.lo, m.WorkspaceLocation())
	case ProviderAnthropic:
		// Thinking before answering may take longer than the minute the shared client waits for a whole reply.
		c := NewAnthropicClient(cfg, m.lo, m.transcriptionHTTPClient, m.WorkspaceLocation())
		c.stream, c.timeout = true, claudeTimeout
		return c
	}
	return NewOpenAIClient(cfg, m.lo, m.providerHTTPClient, m.WorkspaceLocation())
}

var _ ProviderClient = (*AnthropicClient)(nil)
