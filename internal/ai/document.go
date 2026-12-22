package ai

// Document runs: one long request that reads case files or other large material, may consult
// read-only tools and must end in a JSON object that matches a schema. They use the workspace's
// completion provider, like every other AI feature.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/jmoiron/sqlx/types"
)

const (
	documentDeliverTool = "entregar_resultado"

	documentMaxTokens    = 32000
	documentTimeout      = 25 * time.Minute
	documentMaxSteps     = 12
	documentMaxReminders = 2
)

// ErrDocumentFormat means the model answered but never delivered an object that matches the schema.
var ErrDocumentFormat = errors.New("the AI did not deliver the result in the expected format")

// DocumentRun describes a document run.
type DocumentRun struct {
	System string
	Prompt string
	Images []models.ChatImage
	// Schema is the JSON schema of the object to deliver.
	Schema types.JSONText
	Tools  []Tool
	// Model and Effort replace the workspace's choice when the provider is Claude.
	Model  string
	Effort string
	// MaxSteps caps the rounds of tool calls.
	MaxSteps int
}

// DocumentResult is what a document run delivered.
type DocumentResult struct {
	Output json.RawMessage
	Model  string
	Usage  models.TokenUsage
}

// UsesClaude reports whether the completion provider is Claude, so callers may pick a Claude model per task.
func (m *Manager) UsesClaude() bool {
	cfg, err := m.getRawProviderConfig(models.ProviderTypeCompletion)
	return err == nil && isClaudeProvider(providerName(cfg))
}

// CompletionReady reports whether the completion provider has a credential.
func (m *Manager) CompletionReady() bool {
	cfg, err := m.getRawProviderConfig(models.ProviderTypeCompletion)
	return err == nil && cfg.APIKey != ""
}

// RunDocument runs in on the completion provider. Its errors are the provider's own or
// ErrDocumentFormat; ProviderError turns them into messages for people.
func (m *Manager) RunDocument(ctx context.Context, in DocumentRun) (DocumentResult, error) {
	cfg, err := m.getProviderConfig(models.ProviderTypeCompletion)
	if err != nil {
		return DocumentResult{}, err
	}
	if isClaudeProvider(providerName(cfg)) {
		if in.Model != "" {
			cfg.Model = in.Model
		}
		if in.Effort != "" {
			cfg.ReasoningEffort = in.Effort
		}
	}
	cfg.MaxTokens = max(cfg.MaxTokens, documentMaxTokens)
	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, documentTimeout)
		defer cancel()
	}
	res, err := runDocument(ctx, m.newDocumentClient(cfg), in)
	res.Model = cfg.Model
	if err != nil {
		m.lo.Error("error running AI document request", "model", cfg.Model, "error", err)
	}
	return res, err
}

// ProviderError turns an error of RunDocument into a message that can be shown.
func (m *Manager) ProviderError(err error) error {
	return m.providerError(err)
}

// newDocumentClient returns a client that can wait many minutes for a reply.
func (m *Manager) newDocumentClient(cfg models.ProviderConfig) ProviderClient {
	switch providerName(cfg) {
	case ProviderClaudeCode:
		c := NewClaudeCodeClient(cfg, m.lo, m.WorkspaceLocation())
		c.slots = claudeCodeDocumentSlots
		return c
	case ProviderAnthropic:
		c := NewAnthropicClient(cfg, m.lo, m.transcriptionHTTPClient, m.WorkspaceLocation())
		c.stream = true
		return c
	}
	c := NewOpenAIClient(cfg, m.lo, m.transcriptionHTTPClient, m.WorkspaceLocation())
	c.timeout = documentTimeout
	return c
}

func runDocument(ctx context.Context, client ProviderClient, in DocumentRun) (DocumentResult, error) {
	var (
		out      DocumentResult
		registry = make(map[string]Tool, len(in.Tools))
		defs     = make([]models.ToolDef, 0, len(in.Tools)+1)
		required = requiredKeys(in.Schema)
		maxSteps = in.MaxSteps
	)
	if maxSteps <= 0 {
		maxSteps = documentMaxSteps
	}
	for _, t := range in.Tools {
		registry[t.Name()] = t
		defs = append(defs, documentToolDef(t.Name(), t.Description(), t.Parameters()))
	}
	defs = append(defs, documentToolDef(documentDeliverTool, "Entrega o resultado final da tarefa. Chame uma única vez, no fim, com o objeto completo.", in.Schema))

	messages := []models.ChatMessage{
		{Role: models.RoleSystem, Content: in.System + "\n\nEntregue o resultado chamando a ferramenta " + documentDeliverTool + " com o objeto JSON completo."},
		{Role: models.RoleUser, Content: in.Prompt, Images: in.Images},
	}
	reminders := 0
	for step := 0; ; {
		res, err := client.SendChatCompletion(ctx, models.ChatCompletionPayload{Messages: messages, Tools: defs})
		if err != nil {
			return out, err
		}
		out.Usage.PromptTokens += res.Usage.PromptTokens
		out.Usage.CompletionTokens += res.Usage.CompletionTokens
		out.Usage.TotalTokens += res.Usage.TotalTokens

		if i := slices.IndexFunc(res.ToolCalls, func(tc models.ToolCall) bool { return tc.Function.Name == documentDeliverTool }); i >= 0 {
			if obj, ok := documentObject(res.ToolCalls[i].Function.Arguments, required); ok {
				out.Output = obj
				return out, nil
			}
		} else if len(res.ToolCalls) == 0 {
			if obj, ok := documentObject(res.Content, required); ok {
				out.Output = obj
				return out, nil
			}
		}

		if len(res.ToolCalls) == 0 {
			if reminders++; reminders > documentMaxReminders {
				return out, ErrDocumentFormat
			}
			messages = append(messages,
				models.ChatMessage{Role: models.RoleAssistant, Content: nonEmpty(res.Content, "(resposta vazia)")},
				models.ChatMessage{Role: models.RoleUser, Content: "O resultado não chegou no formato pedido. Chame " + documentDeliverTool + " com o objeto completo, inclusive os campos obrigatórios: " + strings.Join(required, ", ") + "."})
			continue
		}

		step++
		messages = append(messages, models.ChatMessage{Role: models.RoleAssistant, Content: res.Content, ToolCalls: res.ToolCalls})
		for _, tc := range res.ToolCalls {
			messages = append(messages, models.ChatMessage{Role: models.RoleTool, ToolCallID: tc.ID, Name: tc.Function.Name, Content: runDocumentTool(ctx, registry, tc, step, maxSteps, required)})
		}
		if step > maxSteps+documentMaxReminders {
			return out, ErrDocumentFormat
		}
	}
}

func runDocumentTool(ctx context.Context, registry map[string]Tool, tc models.ToolCall, step, maxSteps int, required []string) string {
	if tc.Function.Name == documentDeliverTool {
		return "O objeto está incompleto ou não é um JSON válido. Chame de novo com todos os campos obrigatórios: " + strings.Join(required, ", ") + "."
	}
	if step > maxSteps {
		return "Limite de consultas atingido. Entregue o resultado agora com " + documentDeliverTool + "."
	}
	tool, ok := registry[tc.Function.Name]
	if !ok {
		return "Ferramenta inexistente."
	}
	result, err := tool.Execute(ctx, tc.Function.Arguments)
	if err != nil {
		return "Não foi possível: " + err.Error()
	}
	if len(result) > maxToolResultChars {
		result = trimToRuneBoundary(result, maxToolResultChars) + "\n[conteúdo cortado]"
	}
	return nonEmpty(result, "(sem conteúdo)")
}

func documentToolDef(name, description string, params types.JSONText) models.ToolDef {
	return models.ToolDef{Type: "function", Function: models.ToolFunction{Name: name, Description: description, Parameters: params}}
}

func requiredKeys(schema types.JSONText) []string {
	var s struct {
		Required []string `json:"required"`
	}
	_ = json.Unmarshal(schema, &s)
	return s.Required
}

// documentObject finds the JSON object in text, which some models wrap in prose or in a code fence.
func documentObject(text string, required []string) (json.RawMessage, bool) {
	start, end := strings.Index(text, "{"), strings.LastIndex(text, "}")
	if start < 0 || end <= start {
		return nil, false
	}
	raw := json.RawMessage(text[start : end+1])
	var obj map[string]json.RawMessage
	if json.Unmarshal(raw, &obj) != nil {
		return nil, false
	}
	for _, k := range required {
		if _, ok := obj[k]; !ok {
			return nil, false
		}
	}
	return raw, true
}

// StrongerModelMayHelp reports whether repeating a failed document run on a better model makes
// sense. Account, quota and time problems follow the request to any model.
func StrongerModelMayHelp(err error) bool {
	if err == nil {
		return false
	}
	for _, e := range []error{context.Canceled, context.DeadlineExceeded, ErrInvalidAPIKey, ErrApiKeyNotSet, ErrInvalidSetupToken, ErrRateLimited} {
		if errors.Is(err, e) {
			return false
		}
	}
	if apiErr, ok := errors.AsType[*anthropic.Error](err); ok {
		switch apiErr.StatusCode {
		case http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden, http.StatusTooManyRequests:
			return false
		}
	}
	msg := strings.ToLower(fmt.Sprint(err))
	return !strings.Contains(msg, "credit balance") && !strings.Contains(msg, "billing")
}
