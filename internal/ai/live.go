package ai

import (
	"context"

	"github.com/abhinavxd/libredesk/internal/ai/models"
)

// LiveHooks lets a caller follow and steer a run while it happens.
type LiveHooks struct {
	// OnText receives the text of the reply being written, whole, each time it grows. A reply that ends
	// in tool calls is not the answer: its text comes back in BeforeCalls.
	OnText func(text string)
	// BeforeCalls sees the tool calls of a turn before any of them runs, and may hold them while a person
	// decides. It returns the calls that must not run, by ID, with what the model is told instead.
	BeforeCalls func(ctx context.Context, text string, calls []models.ToolCall) (map[string]string, error)
	// AfterCalls returns what the turn's calls opened for the model to look at, as user messages that
	// follow the results.
	AfterCalls func() []models.ChatMessage
}

type toolCallKey struct{}

// ToolCallID returns the ID of the call a tool runs for.
func ToolCallID(ctx context.Context) string {
	id, _ := ctx.Value(toolCallKey{}).(string)
	return id
}

// ReadsDocuments reports whether the completion provider takes whole PDFs.
func (m *Manager) ReadsDocuments() bool {
	cfg, err := m.getRawProviderConfig(models.ProviderTypeCompletion)
	return err == nil && providerName(cfg) == ProviderAnthropic
}

// LiveRun describes a run a person follows as it happens.
type LiveRun struct {
	// AgentID is the person, whose own memories go into the run.
	AgentID int
	System  string
	History []models.ChatMessage
	// Lighter is the history without what the provider may refuse, such as old files. When it refuses the first
	// request, this one goes in its place.
	Lighter  []models.ChatMessage
	Tools    []Tool
	MaxSteps int
	Hooks    LiveHooks
}

// RunLive runs the tool-calling loop, reporting to the run's hooks, and returns the answer in Markdown.
func (m *Manager) RunLive(ctx context.Context, in LiveRun) (string, error) {
	run, err := m.newAgentRun(in.System, in.History, in.MaxSteps, ToolContext{}, nil, true, true, in.Tools, AgentRunScope{AgentID: in.AgentID}, false)
	if err != nil {
		return "", err
	}
	cfg, err := m.getProviderConfig(models.ProviderTypeCompletion)
	if err != nil {
		return "", err
	}
	// A long answer outlives the other features' time limit.
	run.Client = m.newDocumentClient(cfg)
	run.Hooks = &in.Hooks
	run.Lighter = in.Lighter
	res, err := m.continueAgentRun(ctx, run)
	if err != nil {
		return "", err
	}
	return res.Content, nil
}

func (run *pendingAgentRun) onText() func(string) {
	if run.Hooks == nil {
		return nil
	}
	return run.Hooks.OnText
}
