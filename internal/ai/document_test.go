package ai

import (
	"context"
	"errors"
	"testing"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/jmoiron/sqlx/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type scriptedClient struct {
	replies  []models.ChatCompletionResult
	requests []models.ChatCompletionPayload
}

func (c *scriptedClient) SendPrompt(context.Context, models.PromptPayload) (string, error) {
	return "", nil
}

func (c *scriptedClient) SendChatCompletion(_ context.Context, p models.ChatCompletionPayload) (models.ChatCompletionResult, error) {
	c.requests = append(c.requests, p)
	if len(c.replies) == 0 {
		return models.ChatCompletionResult{}, errors.New("no more replies")
	}
	r := c.replies[0]
	c.replies = c.replies[1:]
	return r, nil
}

func (c *scriptedClient) GetEmbeddings(context.Context, string) ([]float32, error) { return nil, nil }

func (c *scriptedClient) GetEmbeddingsBatch(context.Context, []string) ([][]float32, error) {
	return nil, nil
}

type echoTool struct{ calls int }

func (t *echoTool) Name() string               { return "ler" }
func (t *echoTool) Description() string        { return "lê" }
func (t *echoTool) Parameters() types.JSONText { return types.JSONText(`{"type":"object"}`) }
func (t *echoTool) Execute(_ context.Context, args string) (string, error) {
	t.calls++
	return "conteúdo de " + args, nil
}

func call(name, args string) models.ChatCompletionResult {
	return models.ChatCompletionResult{
		ToolCalls: []models.ToolCall{{ID: "1", Function: models.ToolCallFunction{Name: name, Arguments: args}}},
		Usage:     models.TokenUsage{PromptTokens: 10, CompletionTokens: 5, TotalTokens: 15},
	}
}

var documentTestSchema = types.JSONText(`{"type":"object","required":["peca"]}`)

func TestRunDocumentConsultsToolsThenDelivers(t *testing.T) {
	tool := &echoTool{}
	c := &scriptedClient{replies: []models.ChatCompletionResult{
		call("ler", `{"a":1}`),
		call(documentDeliverTool, `{"outra":1}`),
		call(documentDeliverTool, `{"peca":"texto"}`),
	}}
	res, err := runDocument(t.Context(), c, DocumentRun{System: "s", Prompt: "p", Schema: documentTestSchema, Tools: []Tool{tool}})
	require.NoError(t, err)
	assert.JSONEq(t, `{"peca":"texto"}`, string(res.Output))
	assert.Equal(t, 1, tool.calls)
	assert.Equal(t, 45, res.Usage.TotalTokens)
	last := c.requests[2].Messages
	assert.Contains(t, last[len(last)-1].Content, "incompleto", "an incomplete object must go back to the model")
}

func TestRunDocumentAcceptsPlainJSON(t *testing.T) {
	c := &scriptedClient{replies: []models.ChatCompletionResult{{Content: "Segue:\n```json\n{\"peca\":\"x\"}\n```"}}}
	res, err := runDocument(t.Context(), c, DocumentRun{Schema: documentTestSchema})
	require.NoError(t, err)
	assert.JSONEq(t, `{"peca":"x"}`, string(res.Output))
}

func TestRunDocumentGivesUp(t *testing.T) {
	prose := models.ChatCompletionResult{Content: "não sei"}
	c := &scriptedClient{replies: []models.ChatCompletionResult{prose, prose, prose, prose}}
	_, err := runDocument(t.Context(), c, DocumentRun{Schema: documentTestSchema})
	require.ErrorIs(t, err, ErrDocumentFormat)
	assert.Len(t, c.requests, documentMaxReminders+1)
}

func TestRunDocumentStopsEndlessConsultation(t *testing.T) {
	tool := &echoTool{}
	c := &scriptedClient{}
	for range 20 {
		c.replies = append(c.replies, call("ler", `{}`))
	}
	_, err := runDocument(t.Context(), c, DocumentRun{Schema: documentTestSchema, Tools: []Tool{tool}, MaxSteps: 3})
	require.ErrorIs(t, err, ErrDocumentFormat)
	assert.Equal(t, 3, tool.calls)
}

func TestStrongerModelMayHelp(t *testing.T) {
	assert.True(t, StrongerModelMayHelp(ErrDocumentFormat))
	assert.False(t, StrongerModelMayHelp(ErrInvalidAPIKey))
	assert.False(t, StrongerModelMayHelp(context.DeadlineExceeded))
	assert.False(t, StrongerModelMayHelp(errors.New("claude code: Your credit balance is too low")))
}
