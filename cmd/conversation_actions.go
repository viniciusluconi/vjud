package main

import (
	"errors"
	"strconv"
	"strings"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/conversation"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/httputil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

type pinConversationReq struct {
	Pinned bool `json:"pinned"`
}

// handlePinConversation pins a conversation to the top of the agent's own lists, or unpins it,
// as WhatsApp's "Fixar conversa" does.
func handlePinConversation(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		uuid  = r.RequestCtx.UserValue("uuid").(string)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		req   = pinConversationReq{}
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if _, err := enforceConversationAccess(app, uuid, user); err != nil {
		return sendErrorEnvelope(r, err)
	}

	if req.Pinned {
		err = app.conversation.PinConversation(user.ID, uuid)
		// Pins on conversations the agent can no longer open would hold places they cannot see.
		if errors.Is(err, conversation.ErrPinLimit) && dropInaccessiblePins(app, user) > 0 {
			err = app.conversation.PinConversation(user.ID, uuid)
		}
		if errors.Is(err, conversation.ErrPinLimit) {
			return r.SendErrorEnvelope(fasthttp.StatusBadRequest,
				app.i18n.Ts("conversation.pinLimit", "count", strconv.Itoa(conversation.MaxPinnedConversations)), nil, envelope.InputError)
		}
	} else {
		err = app.conversation.UnpinConversation(user.ID, uuid)
	}
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	state := map[string]any{"conversation_uuid": uuid, "pinned": req.Pinned}
	app.conversation.BroadcastConversationPin(user.ID, state)
	return r.SendEnvelope(state)
}

type markConversationReq struct {
	Favorite *bool   `json:"favorite"`
	Archived *bool   `json:"archived"`
	Mute     *string `json:"mute"`
}

// handleMarkConversation changes the agent's own marks on a conversation: favorite, archived or muted.
func handleMarkConversation(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		uuid  = r.RequestCtx.UserValue("uuid").(string)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		req   = markConversationReq{}
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if _, err := enforceConversationAccess(app, uuid, user); err != nil {
		return sendErrorEnvelope(r, err)
	}

	marks, err := app.conversation.SetConversationMarks(user.ID, uuid, conversation.MarksChange(req))
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	app.conversation.BroadcastConversationMarks(user.ID, marks)
	if marks.Archived && req.Archived != nil {
		app.conversation.BroadcastConversationPin(user.ID, map[string]any{"conversation_uuid": uuid, "pinned": false})
	}
	return r.SendEnvelope(marks)
}

// handleGetConversationMarks returns the agent's own marks on the conversations.
func handleGetConversationMarks(r *fastglue.Request) error {
	var (
		app  = r.Context.(*App)
		user = r.RequestCtx.UserValue("user").(amodels.User)
	)
	marks, err := app.conversation.GetConversationMarks(user.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(marks)
}

// dropInaccessiblePins unpins the agent's conversations they can no longer open and returns how many.
func dropInaccessiblePins(app *App, user umodels.User) int {
	uuids, err := app.conversation.PinnedConversationUUIDs(user.ID)
	if err != nil {
		return 0
	}
	dropped := 0
	for _, uuid := range uuids {
		if _, err := enforceConversationAccess(app, uuid, user); err == nil {
			continue
		}
		if app.conversation.UnpinConversation(user.ID, uuid) == nil {
			dropped++
		}
	}
	return dropped
}

// handleDeleteConversation deletes a conversation with its messages for everyone, as WhatsApp's
// "Apagar conversa" does on one phone. Only agents with conversations:delete reach it.
func handleDeleteConversation(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		uuid  = r.RequestCtx.UserValue("uuid").(string)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
	)
	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	conv, err := enforceConversationAccess(app, uuid, user)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	app.lo.Info("deleting conversation", "uuid", uuid, "conversation_id", conv.ID, "actor_id", user.ID)
	if err := app.conversation.DeleteConversation(uuid); err != nil {
		return sendErrorEnvelope(r, err)
	}
	// The hub still holds the list and open subscriptions to the deleted conversation.
	app.conversation.BroadcastConversationDeleted(uuid)

	contactName := strings.TrimSpace(conv.Contact.FirstName + " " + conv.Contact.LastName)
	if err := app.activityLog.ConversationDeleted(auser.ID, auser.Email, httputil.ClientIP(r.RequestCtx, app.clientIPHeader), conv.ID, conv.ReferenceNumber, contactName); err != nil {
		app.lo.Error("error creating conversation deleted activity log", "error", err)
	}
	return r.SendEnvelope(true)
}
