package main

import (
	"context"
	"encoding/json"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	authzmodels "github.com/abhinavxd/libredesk/internal/authz/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	jmodels "github.com/abhinavxd/libredesk/internal/juno/models"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// What an agent teaches the AI, through Juno. internal/ai keeps it and puts it in the instructions of the chats.

const (
	learnParams = `{"type":"object","properties":{
		"title":{"type":"string","description":"The subject in a few words, such as \"Office hours in January\". Up to 80 characters."},
		"content":{"type":"string","description":"What to keep in mind or do, and when it applies, complete on its own. Keep names, amounts, dates and conditions as the person gave them. Up to 500 characters."},
		"for":{"type":"string","enum":["everyone","team","me"],"description":"everyone: every AI chat, the assistants that answer customers included. The usual choice for how to treat customers and for facts about the office. team: only the chats the team uses, for what customers must not know, such as internal matters or the details of one customer. me: only this person's chats, for their own preferences."},
		"article":{"type":"string","description":"The full details, when they do not fit in content: a procedure, a price list, a policy. It goes to the knowledge base, which the assistants use to answer customers, so only with for: everyone. In Markdown."},
		"replaces":{"type":"integer","description":"Number of the memory this one takes the place of. Everything is replaced, the article included."}},
		"required":["title","content","for"]}`
	forgetParams = `{"type":"object","properties":{
		"memory":{"type":"integer","description":"Number of the memory."}},
		"required":["memory"]}`
)

type junoMemory struct {
	aimodels.Memory
	CanDelete bool `json:"can_delete"`
}

// canChangeMemory reports whether an agent may change a memory: its own, or a shared one with the permission to manage the AI.
func canChangeMemory(user umodels.User, memory aimodels.Memory) bool {
	return !memory.Shared() || slices.Contains(user.Permissions, authzmodels.PermAIManage)
}

// handleGetJunoMemories returns what the AI remembers in the agent's chats, the last changed first.
func handleGetJunoMemories(r *fastglue.Request) error {
	app := r.Context.(*App)
	user, err := app.user.GetAgentCachedOrLoad(r.RequestCtx.UserValue("user").(amodels.User).ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	memories, err := app.ai.Memories(user.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	out := make([]junoMemory, 0, len(memories))
	for _, memory := range slices.Backward(memories) {
		out = append(out, junoMemory{Memory: memory, CanDelete: canChangeMemory(user, memory)})
	}
	return r.SendEnvelope(out)
}

// handleDeleteJunoMemory forgets a memory.
func handleDeleteJunoMemory(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	user, err := app.user.GetAgentCachedOrLoad(r.RequestCtx.UserValue("user").(amodels.User).ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	memory, err := app.ai.Memory(user.ID, id)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if !canChangeMemory(user, memory) {
		return sendErrorEnvelope(r, envelope.NewError(envelope.PermissionError, app.i18n.T("status.deniedPermission"), nil))
	}
	if err := app.ai.DeleteMemory(memory); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// memoryToChange returns a memory by the number Juno knows it by, when the person may change it.
func (t *junoTurn) memoryToChange(id int) (aimodels.Memory, error) {
	memory, err := t.app.ai.Memory(t.memoryOwner(), id)
	if err != nil {
		return memory, usageError("there is no memory %d", id)
	}
	if !canChangeMemory(t.user, memory) {
		return memory, usageError("only who manages the AI can change what everyone taught: this person cannot change memory %d", id)
	}
	return memory, nil
}

func (t *junoTurn) prepareLearn(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		Title    string `json:"title"`
		Content  string `json:"content"`
		For      string `json:"for"`
		Article  string `json:"article"`
		Replaces int    `json:"replaces"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	// Each memory is a line of the instructions.
	in.Title, in.Content = strings.Join(strings.Fields(in.Title), " "), strings.Join(strings.Fields(in.Content), " ")
	in.Article = strings.TrimSpace(in.Article)
	switch {
	case in.Title == "" || in.Content == "":
		return nil, usageError("give title and content")
	case utf8.RuneCountInString(in.Title) > ai.MaxMemoryTitle:
		return nil, usageError("title takes up to %d characters", ai.MaxMemoryTitle)
	case utf8.RuneCountInString(in.Content) > ai.MaxMemoryContent:
		return nil, usageError("content takes up to %d characters: keep the rule there and put the details in article, or save one memory for each subject", ai.MaxMemoryContent)
	case utf8.RuneCountInString(in.Article) > ai.MaxMemoryArticle:
		return nil, usageError("article takes up to %d characters: split it by subject", ai.MaxMemoryArticle)
	case t.thread != nil && in.For == junoLearnForAssistant:
		if in.Article != "" {
			return nil, usageError("article only goes with for: everyone")
		}
		return t.prepareLearnRule(in.Title, in.Content, in.Replaces)
	case t.thread != nil && in.For == aimodels.MemoryForMe:
		return nil, usageError("for: me does not exist in this chat")
	case !slices.Contains([]string{aimodels.MemoryForEveryone, aimodels.MemoryForTeam, aimodels.MemoryForMe}, in.For):
		return nil, usageError("for is everyone, team or me")
	case in.Article != "" && in.For != aimodels.MemoryForEveryone:
		return nil, usageError("article only goes with for: everyone, because the knowledge base is used to answer customers")
	}
	if in.For != aimodels.MemoryForMe && t.can(authzmodels.PermAIManage) != nil {
		if t.thread != nil {
			return nil, usageError("this person can only teach this assistant (for: assistant). Teaching everyone takes the permission to manage the AI")
		}
		return nil, usageError("this person can only teach you for themselves (for: me). Teaching everyone takes the permission to manage the AI")
	}
	if in.Replaces != 0 {
		if _, err := t.memoryToChange(in.Replaces); err != nil {
			return nil, err
		}
	}
	action := &junoAction{
		tool: "learn", text: in.Content,
		title:  t.app.i18n.Ts("juno.action.learn.title", "title", in.Title),
		done:   t.app.i18n.Ts("juno.action.learn.done", "title", in.Title),
		fields: []jmodels.ApprovalField{t.field("applies_to", t.app.i18n.T("juno.memory.for."+in.For))},
	}
	if in.Article != "" {
		action.fields = append(action.fields, t.field("knowledge_base", in.Article))
	}
	action.run = func(context.Context, *junoAction) (string, error) {
		_, err := t.app.ai.SaveMemory(ai.MemoryInput{UserID: t.user.ID, Scope: in.For, Title: in.Title, Content: in.Content, Article: in.Article, Replaces: in.Replaces})
		if err != nil {
			return "", err
		}
		return "Saved. It applies from the next answer on.", nil
	}
	return action, nil
}

func (t *junoTurn) prepareForget(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		Memory int `json:"memory"`
		Rule   int `json:"rule"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	if t.thread != nil && in.Rule != 0 {
		return t.prepareForgetRule(in.Rule)
	}
	memory, err := t.memoryToChange(in.Memory)
	if err != nil {
		return nil, err
	}
	return &junoAction{
		tool: "forget", text: memory.Content, deletes: true,
		title:  t.app.i18n.Ts("juno.action.forget.title", "title", memory.Title),
		done:   t.app.i18n.Ts("juno.action.forget.done", "title", memory.Title),
		fields: []jmodels.ApprovalField{t.field("applies_to", t.app.i18n.T("juno.memory.for."+memory.Scope))},
		run: func(context.Context, *junoAction) (string, error) {
			if err := t.app.ai.DeleteMemory(memory); err != nil {
				return "", err
			}
			return "Forgotten.", nil
		},
	}, nil
}
