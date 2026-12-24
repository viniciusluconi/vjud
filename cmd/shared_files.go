package main

import (
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/conversation"
	"github.com/zerodha/fastglue"
)

// handleListSharedFiles lists a page of the photos and videos, documents or links shared in the
// conversations the agent can read, for the "Media" screen.
func handleListSharedFiles(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		args  = r.RequestCtx.QueryArgs()
	)
	scope, err := readScope(app, auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	_, pageSize := getPagination(r)
	items, hasMore, next, err := app.conversation.ListSharedFiles(conversation.SharedListQuery{
		Kind:     string(args.Peek("kind")),
		Term:     string(args.Peek("q")),
		SentBy:   string(args.Peek("sent_by")),
		Sort:     string(args.Peek("sort")),
		Cursor:   string(args.Peek("cursor")),
		PageSize: pageSize,
		Scope:    scope,
	})
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(searchPageResults{
		Results:    items,
		PerPage:    pageSize,
		HasMore:    hasMore,
		NextCursor: next,
	})
}
