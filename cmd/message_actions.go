package main

import (
	"bytes"
	"context"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/image"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/google/uuid"
	"github.com/valyala/fasthttp"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/fastglue"
)

// maxForwardConversations is how many chats WhatsApp lets a message be forwarded to at once.
const maxForwardConversations = 5

// whatsAppPlaceholder matches the text kept for a WhatsApp message whose media did not arrive. It is no text to forward.
var whatsAppPlaceholder = regexp.MustCompile(`^\[(image|video|audio|document|sticker|whatsapp message|unsupported message: [^\]]*)\]$`)

type reactionReq struct {
	Emoji string `json:"emoji"`
}

type forwardReq struct {
	ConversationUUIDs []string `json:"conversation_uuids"`
}

type forwardResult struct {
	ConversationUUID string `json:"conversation_uuid"`
	OK               bool   `json:"ok"`
	Error            string `json:"error,omitempty"`
}

// handleReactToMessage sets the business's reaction on a WhatsApp message, or takes it back when the emoji is empty.
func handleReactToMessage(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		cuuid = r.RequestCtx.UserValue("cuuid").(string)
		muuid = r.RequestCtx.UserValue("uuid").(string)
		req   reactionReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	emoji := strings.TrimSpace(req.Emoji)
	if emoji != "" && !isReactionEmoji(emoji) {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.reactions.invalidEmoji"), nil, envelope.InputError)
	}

	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	conv, err := enforceConversationAccess(app, cuuid, user)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	msg, err := conversationMessage(app, cuuid, muuid)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if !msg.WhatsAppLinked {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.reactions.notSupported"), nil, envelope.InputError)
	}
	inbox, err := app.inbox.GetDBRecord(conv.InboxID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if !inbox.Enabled {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("status.disabledInbox"), nil, envelope.InputError)
	}
	if inbox.Channel != whatsappChannel.ChannelWhatsApp || app.whatsappClient == nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.reactions.notSupported"), nil, envelope.InputError)
	}
	// A reaction is a free-form message, which WhatsApp delivers only while the contact's 24-hour window is open.
	if !app.conversation.WhatsAppWindowOpen(conv.ContactID, conv.InboxID) {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.whatsapp.error.windowClosed"), nil, envelope.InputError)
	}
	toPhone, err := app.user.GetChannelIdentity(conv.ContactID, whatsappChannel.ChannelWhatsApp)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if toPhone == "" {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.reactions.notSupported"), nil, envelope.InputError)
	}
	cfg, err := whatsAppConfigForInbox(app, conv.InboxID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), whatsappChannel.MetaCallTimeout)
	defer cancel()
	sourceID, err := app.whatsappClient.SendReaction(ctx, cfg.Account(), toPhone, msg.SourceID.String, emoji)
	if err != nil {
		app.lo.Error("error sending whatsapp reaction", "conversation_uuid", cuuid, "message_uuid", muuid, "error", err)
		return r.SendErrorEnvelope(fasthttp.StatusBadGateway, app.i18n.T("conversation.reactions.sendFailed"), nil, envelope.GeneralError)
	}
	app.conversation.RememberWhatsAppReaction(sourceID, msg.ID, emoji)

	reaction := cmodels.Reaction{Emoji: emoji, From: cmodels.ParticipantAgent, UserID: user.ID, Name: user.FullName()}
	if err := app.conversation.SetReaction(msg.ID, reaction); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// handleForwardMessage sends a copy of a message, with its files, to up to five other WhatsApp conversations.
func handleForwardMessage(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		cuuid = r.RequestCtx.UserValue("cuuid").(string)
		muuid = r.RequestCtx.UserValue("uuid").(string)
		req   forwardReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	targets := make([]string, 0, len(req.ConversationUUIDs))
	for _, t := range req.ConversationUUIDs {
		t = strings.TrimSpace(t)
		if t != "" && !slices.Contains(targets, t) {
			targets = append(targets, t)
		}
	}
	if len(targets) == 0 || len(targets) > maxForwardConversations {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("conversation.forward.tooMany", "max", "5"), nil, envelope.InputError)
	}

	user, err := app.user.GetAgentCachedOrLoad(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	if _, err := enforceConversationAccess(app, cuuid, user); err != nil {
		return sendErrorEnvelope(r, err)
	}
	msg, err := conversationMessage(app, cuuid, muuid)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	files, err := app.media.GetByModel(msg.ID, mmodels.ModelMessages)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	files = slices.DeleteFunc(files, func(f mmodels.Media) bool { return f.Disposition.String == mmodels.DispositionInline })
	content := forwardContent(msg)
	if content == "" && len(files) == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.forward.empty"), nil, envelope.InputError)
	}

	results := make([]forwardResult, 0, len(targets))
	for _, target := range targets {
		res := forwardResult{ConversationUUID: target, OK: true}
		if err := forwardMessageTo(app, user, content, files, target); err != nil {
			res.OK = false
			res.Error = errorMessage(app, err)
		}
		results = append(results, res)
	}
	return r.SendEnvelope(results)
}

// handleGetForwardTargets lists the WhatsApp conversations the agent can forward a message to, newest first.
func handleGetForwardTargets(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		term  = string(r.RequestCtx.QueryArgs().Peek("q"))
	)
	scope, err := readScope(app, auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	results, err := app.search.ForwardTargets(term, scope, 0)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	for i := range results {
		app.conversation.SignAvatarURL(&results[i].Contact.AvatarURL)
	}
	return r.SendEnvelope(results)
}

// conversationMessage returns a message of the conversation that the contact sees: no private note, activity or deleted message.
func conversationMessage(app *App, conversationUUID, messageUUID string) (cmodels.Message, error) {
	msg, err := app.conversation.GetMessage(messageUUID)
	if err != nil {
		return msg, err
	}
	deleted := strings.Contains(string(msg.Meta), `"deleted_at"`)
	if msg.ConversationUUID != conversationUUID || msg.Private || deleted ||
		(msg.Type != cmodels.MessageIncoming && msg.Type != cmodels.MessageOutgoing) {
		return msg, envelope.NewError(envelope.NotFoundError, app.i18n.T("conversation.reply.messageNotFound"), nil)
	}
	return msg, nil
}

// forwardContent returns a message's text as the editor's HTML, which the send path turns back into WhatsApp formatting.
func forwardContent(msg cmodels.Message) string {
	if msg.ContentType != cmodels.ContentTypeText {
		return strings.TrimSpace(msg.Content)
	}
	text := strings.TrimSpace(msg.Content)
	if whatsAppPlaceholder.MatchString(text) || strings.Contains(string(msg.Meta), `"wa_unsupported"`) {
		return ""
	}
	return stringutil.WhatsApp2HTML(text)
}

// forwardMessageTo queues the copy in one conversation. WhatsApp takes one file per message, so each file goes out on its own, the text with the first.
func forwardMessageTo(app *App, user umodels.User, content string, files []mmodels.Media, conversationUUID string) error {
	conv, err := enforceConversationAccess(app, conversationUUID, user)
	if err != nil {
		return err
	}
	inbox, err := app.inbox.GetDBRecord(conv.InboxID)
	if err != nil {
		return err
	}
	if inbox.Channel != whatsappChannel.ChannelWhatsApp {
		return envelope.NewError(envelope.InputError, app.i18n.T("conversation.forward.notSupported"), nil)
	}
	if !app.conversation.WhatsAppWindowOpen(conv.ContactID, conv.InboxID) {
		return envelope.NewError(envelope.InputError, app.i18n.T("conversation.whatsapp.error.windowClosed"), nil)
	}
	if len(files) == 0 {
		_, err := app.conversation.QueueReply(nil, conv.InboxID, user.ID, conv.ContactID, conversationUUID, content, nil, nil, nil, "", map[string]any{"forwarded": true})
		return err
	}
	for i, f := range files {
		copied, err := copyMediaForSend(app, f, user.ID)
		if err != nil {
			return err
		}
		body := ""
		if i == 0 {
			body = content
		}
		if _, err := app.conversation.QueueReply([]mmodels.Media{copied}, conv.InboxID, user.ID, conv.ContactID, conversationUUID, body, nil, nil, nil, "", map[string]any{"forwarded": true}); err != nil {
			return err
		}
	}
	return nil
}

// copyMediaForSend stores a copy of a file, thumbnail included, as an upload of the agent's that a new message can take.
func copyMediaForSend(app *App, src mmodels.Media, userID int) (mmodels.Media, error) {
	blob, err := app.media.GetBlob(src.UUID)
	if err != nil {
		return mmodels.Media{}, err
	}
	name := uuid.New().String()
	if thumb, err := app.media.GetBlob(image.ThumbPrefix + src.UUID); err == nil && len(thumb) > 0 {
		if _, _, err := app.media.Upload(image.ThumbPrefix+name, src.ContentType, bytes.NewReader(thumb)); err != nil {
			app.lo.Warn("error copying thumbnail for forward", "media_uuid", src.UUID, "error", err)
		}
	}
	_, contentType, err := app.media.Upload(name, src.ContentType, bytes.NewReader(blob))
	if err != nil {
		app.media.Delete(image.ThumbPrefix + name)
		return mmodels.Media{}, err
	}
	meta := []byte(src.Meta)
	if len(meta) == 0 || string(meta) == "null" {
		meta = []byte("{}")
	}
	copied, err := app.media.Insert(null.StringFrom(mmodels.DispositionAttachment), src.Filename, contentType, "", null.StringFrom(mmodels.ModelMessages), name, null.Int{}, len(blob), meta, true, null.IntFrom(userID))
	if err != nil {
		app.media.Delete(name)
		app.media.Delete(image.ThumbPrefix + name)
		return mmodels.Media{}, err
	}
	return copied, nil
}

// errorMessage returns the message of an envelope error, or the generic one.
func errorMessage(app *App, err error) string {
	if e, ok := err.(envelope.Error); ok && e.Message != "" {
		return e.Message
	}
	return app.i18n.T("globals.messages.somethingWentWrong")
}

// isReactionEmoji reports whether s looks like one emoji: no letters, spaces or control characters, and at least one pictograph.
func isReactionEmoji(s string) bool {
	if s == "" || len(s) > 64 || utf8.RuneCountInString(s) > 16 {
		return false
	}
	pictograph := false
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsSpace(r) || unicode.IsControl(r) {
			return false
		}
		if r >= 0x2000 {
			pictograph = true
		}
	}
	return pictograph
}
