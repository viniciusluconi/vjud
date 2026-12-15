package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/attachment"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// Message meta keys of a voice message's transcription. The AI assistant reads metaTranscript.
const (
	metaTranscript       = "transcript"
	metaTranscriptStatus = "transcript_status"

	transcriptPending     = "pending"
	transcriptDone        = "done"
	transcriptEmpty       = "empty"
	transcriptFailed      = "failed"
	transcriptUnsupported = "unsupported"

	// inboundTranscribeTimeout bounds the wait for a transcript before a received voice message is stored.
	inboundTranscribeTimeout = 45 * time.Second
	// manualTranscribeTimeout bounds a transcription an agent asked for.
	manualTranscribeTimeout = 90 * time.Second
)

// transcriptPatch is the meta a transcription result leaves on its message.
func transcriptPatch(text string, err error) map[string]any {
	switch {
	case err == nil && strings.TrimSpace(text) == "":
		return map[string]any{metaTranscriptStatus: transcriptEmpty}
	case err == nil:
		return map[string]any{metaTranscript: strings.TrimSpace(text), metaTranscriptStatus: transcriptDone}
	case errors.Is(err, ai.ErrAudioFormatUnsupported), errors.Is(err, ai.ErrAudioTooLarge):
		return map[string]any{metaTranscriptStatus: transcriptUnsupported}
	default:
		return map[string]any{metaTranscriptStatus: transcriptFailed}
	}
}

// transcribeInboundAudio transcribes a received voice message before it is stored, so the AI assistant
// reads the words with the message. A failure only marks the message; it never holds the message back.
func transcribeInboundAudio(ctx context.Context, app *App, atts attachment.Attachments) map[string]any {
	if app.ai == nil || !app.ai.TranscriptionEnabled() {
		return nil
	}
	for _, att := range atts {
		if !strings.HasPrefix(att.ContentType, "audio/") || len(att.Content) == 0 {
			continue
		}
		tctx, cancel := context.WithTimeout(ctx, inboundTranscribeTimeout)
		start := time.Now()
		text, err := app.ai.Transcribe(tctx, att.Content, att.ContentType)
		cancel()
		if err != nil && !errors.Is(err, ai.ErrAudioFormatUnsupported) {
			app.lo.Warn("error transcribing whatsapp audio", "content_type", att.ContentType, "size", att.Size, "error", err)
		} else {
			app.lo.Debug("transcribed whatsapp audio", "content_type", att.ContentType, "size", att.Size, "chars", len(text), "took", time.Since(start).String())
		}
		return transcriptPatch(text, err)
	}
	return nil
}

// withMetaPatch returns meta with the patch's keys set; meta that is not a JSON object is replaced.
func withMetaPatch(meta json.RawMessage, patch map[string]any) json.RawMessage {
	if len(patch) == 0 {
		return meta
	}
	merged := map[string]any{}
	if len(meta) > 0 {
		_ = json.Unmarshal(meta, &merged)
		if merged == nil {
			merged = map[string]any{}
		}
	}
	for k, v := range patch {
		merged[k] = v
	}
	out, err := json.Marshal(merged)
	if err != nil {
		return meta
	}
	return out
}

// handleGetTranscriptionStatus tells the conversation view whether voice messages can be transcribed.
func handleGetTranscriptionStatus(r *fastglue.Request) error {
	app := r.Context.(*App)
	return r.SendEnvelope(map[string]bool{"enabled": app.ai.TranscriptionEnabled()})
}

// handleTranscribeMessage transcribes a message's voice recording on an agent's request and stores the text on the message.
func handleTranscribeMessage(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		cuuid = r.RequestCtx.UserValue("cuuid").(string)
		muuid = r.RequestCtx.UserValue("uuid").(string)
	)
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

	var audio *attachment.Attachment
	for i := range msg.Attachments {
		if strings.HasPrefix(msg.Attachments[i].ContentType, "audio/") {
			audio = &msg.Attachments[i]
			break
		}
	}
	if audio == nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("ai.transcription.noAudio"), nil, envelope.InputError)
	}
	if !app.ai.TranscriptionEnabled() {
		return sendErrorEnvelope(r, app.ai.TranscriptionUserError(ai.ErrTranscriptionDisabled))
	}
	if !ai.TranscribableAudio(audio.ContentType) {
		_ = app.conversation.SetMessageTranscript(msg.UUID, transcriptPatch("", ai.ErrAudioFormatUnsupported))
		return sendErrorEnvelope(r, app.ai.TranscriptionUserError(ai.ErrAudioFormatUnsupported))
	}

	blob, err := app.media.GetBlob(audio.UUID)
	if err != nil {
		app.lo.Error("error reading audio for transcription", "media_uuid", audio.UUID, "error", err)
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}

	// Other agents with the conversation open see it being transcribed.
	_ = app.conversation.SetMessageTranscript(msg.UUID, map[string]any{metaTranscriptStatus: transcriptPending})

	ctx, cancel := context.WithTimeout(context.Background(), manualTranscribeTimeout)
	defer cancel()
	text, terr := app.ai.Transcribe(ctx, blob, audio.ContentType)
	patch := transcriptPatch(text, terr)
	if err := app.conversation.SetMessageTranscript(msg.UUID, patch); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	if terr != nil {
		return sendErrorEnvelope(r, app.ai.TranscriptionUserError(terr))
	}
	return r.SendEnvelope(patch)
}
