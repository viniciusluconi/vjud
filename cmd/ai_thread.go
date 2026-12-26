package main

import (
	"errors"
	"net"
	"slices"
	"strconv"

	"github.com/abhinavxd/libredesk/internal/aiagent"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/httputil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// The conversation between each AI assistant and the team: requests, send confirmations,
// scheduled returns and lessons. It covers every conversation the assistants handle, so it needs
// conversations:read_all; acting on it also needs messages:write.

type aiThreadPostReq struct {
	Content string `json:"content"`
	ReplyTo string `json:"reply_to"`
	// Mentions are the conversations picked with "@": the text has "@" and the name of each one.
	Mentions []junoMentionReq `json:"mentions"`
}

type aiThreadActionReq struct {
	Action string `json:"action"`
}

type aiThreadReadReq struct {
	LastReadID int `json:"last_read_id"`
}

// threadAgent loads the signed-in agent, who must be able to write messages to act on a thread.
func threadAgent(r *fastglue.Request, write bool) (umodels.User, error) {
	app := r.Context.(*App)
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return user, err
	}
	if write && !slices.Contains(user.Permissions, "messages:write") {
		return user, envelope.NewError(envelope.PermissionError, app.i18n.T("status.deniedPermission"), nil)
	}
	return user, nil
}

func threadAssistantID(r *fastglue.Request) (int, error) {
	app := r.Context.(*App)
	id, err := strconv.Atoi(r.RequestCtx.UserValue("id").(string))
	if err != nil || id <= 0 {
		return 0, envelope.NewError(envelope.InputError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return id, nil
}

// handleGetAIThreads returns the threads of the enabled WhatsApp assistants, for the top of the
// conversation list.
func handleGetAIThreads(r *fastglue.Request) error {
	app := r.Context.(*App)
	user, err := threadAgent(r, false)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	threads, err := app.aiAgent.GetThreads(user.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(threads)
}

// handleGetAIThreadMessages returns a page of a thread, oldest first.
func handleGetAIThreadMessages(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := threadAssistantID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	beforeID, _ := strconv.Atoi(string(r.RequestCtx.QueryArgs().Peek("before_id")))
	limit, _ := strconv.Atoi(string(r.RequestCtx.QueryArgs().Peek("limit")))
	msgs, err := app.aiAgent.GetThreadMessages(id, beforeID, limit)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(msgs)
}

// handleGetAIThreadOpen returns what waits in a thread: undecided requests and confirmations, and
// the returns still scheduled.
func handleGetAIThreadOpen(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := threadAssistantID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	msgs, err := app.aiAgent.GetOpenThreadMessages(id)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(msgs)
}

// handlePostAIThreadMessage writes a team message in a thread, usually a reply to a request. A command, or a message about
// conversations picked with "@", is answered there (juno_thread.go).
func handlePostAIThreadMessage(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := threadAssistantID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	user, err := threadAgent(r, true)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var req aiThreadPostReq
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	mentions, err := app.juno.mentions(user.ID, req.Content, req.Mentions)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if app.juno.answersInThread(id, req.Content, req.ReplyTo, mentions) {
		question, err := app.juno.askInThread(id, req.Content, req.ReplyTo, mentions, user, net.ParseIP(httputil.ClientIP(r.RequestCtx, app.clientIPHeader)))
		if err != nil {
			return sendThreadError(r, err)
		}
		return r.SendEnvelope(question)
	}
	msg, err := app.aiAgent.PostAgentThreadMessage(id, req.Content, req.ReplyTo, user.ID, user.FullName())
	if err != nil {
		return sendThreadError(r, err)
	}
	return r.SendEnvelope(msg)
}

// handleAIThreadAction applies a button under a thread message.
func handleAIThreadAction(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := threadAssistantID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	user, err := threadAgent(r, true)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var req aiThreadActionReq
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	uuid := r.RequestCtx.UserValue("uuid").(string)
	msg, err := app.aiAgent.ThreadAction(id, uuid, req.Action, user.ID, user.FullName())
	if err != nil {
		return sendThreadError(r, err)
	}
	return r.SendEnvelope(msg)
}

// handleMarkAIThreadRead records how far the agent has read a thread.
func handleMarkAIThreadRead(r *fastglue.Request) error {
	app := r.Context.(*App)
	id, err := threadAssistantID(r)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	user, err := threadAgent(r, false)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var req aiThreadReadReq
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	if err := app.aiAgent.MarkThreadRead(id, user.ID, req.LastReadID); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// sendThreadError turns the thread's errors into messages the agent can act on.
func sendThreadError(r *fastglue.Request, err error) error {
	app := r.Context.(*App)
	switch {
	case errors.Is(err, aiagent.ErrThreadNotFound):
		return r.SendErrorEnvelope(fasthttp.StatusNotFound, app.i18n.T("aiThread.error.notFound"), nil, envelope.NotFoundError)
	case errors.Is(err, aiagent.ErrThreadNotPending):
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("aiThread.error.notPending"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrThreadStale):
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("aiThread.error.stale"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrThreadCannotSend):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("aiThread.error.windowClosed"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrThreadEmpty):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("aiThread.error.empty"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrSuggestionNotWithAI):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.aiSuggestion.notWithAI"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrSuggestionWindowClosed):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.aiSuggestion.windowClosed"), nil, envelope.InputError)
	}
	return sendErrorEnvelope(r, err)
}
