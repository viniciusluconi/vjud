package main

import (
	"errors"

	"github.com/abhinavxd/libredesk/internal/aiagent"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

type aiSuggestionDecisionReq struct {
	Accept bool `json:"accept"`
}

// handleDecideAISuggestion accepts or rejects the suggestion in an AI assistant's note. Accepting
// has the assistant continue the conversation following the suggestion.
func handleDecideAISuggestion(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		cuuid = r.RequestCtx.UserValue("cuuid").(string)
		muuid = r.RequestCtx.UserValue("uuid").(string)
		req   aiSuggestionDecisionReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if _, err := enforceConversationAccess(app, cuuid, user); err != nil {
		return sendErrorEnvelope(r, err)
	}
	meta, err := app.aiAgent.DecideSuggestion(cuuid, muuid, req.Accept, user.ID, user.FullName())
	switch {
	case errors.Is(err, aiagent.ErrSuggestionNotPending):
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("conversation.aiSuggestion.notPending"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrSuggestionNotWithAI):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.aiSuggestion.notWithAI"), nil, envelope.InputError)
	case errors.Is(err, aiagent.ErrSuggestionWindowClosed):
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.aiSuggestion.windowClosed"), nil, envelope.InputError)
	case err != nil:
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(map[string]any{"meta": meta})
}
