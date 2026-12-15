package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	"github.com/abhinavxd/libredesk/internal/attachment"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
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

	// transcribeQueueSize caps the recordings waiting for the transcriber.
	transcribeQueueSize = 500
	// transcribeJobTimeout bounds one recording, which a CPU Whisper takes about its length to transcribe.
	transcribeJobTimeout = 25 * time.Minute
	// pendingTranscriptRecovery is how far back a start looks for transcriptions a restart interrupted.
	pendingTranscriptRecovery = 24 * time.Hour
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

// inboundTranscriptMeta is the transcription meta a received voice message is stored with: pending
// when it will be transcribed in the background, so the bubble and the AI assistant know to wait.
func inboundTranscriptMeta(app *App, atts attachment.Attachments) map[string]any {
	if app.ai == nil || app.transcriber == nil || !app.ai.TranscriptionEnabled() {
		return nil
	}
	audio := firstAudio(atts)
	if audio == nil || len(audio.Content) == 0 {
		return nil
	}
	if !ai.TranscribableAudio(audio.ContentType) {
		return transcriptPatch("", ai.ErrAudioFormatUnsupported)
	}
	return map[string]any{metaTranscriptStatus: transcriptPending}
}

// queueInboundTranscript hands a stored voice message to the transcriber when it was stored as pending.
func queueInboundTranscript(app *App, patch map[string]any, messageUUID string) {
	if patch[metaTranscriptStatus] != transcriptPending || messageUUID == "" {
		return
	}
	if !app.transcriber.enqueue(messageUUID) {
		app.lo.Warn("transcription queue full, voice message left untranscribed", "message_uuid", messageUUID)
		_ = app.conversation.SetMessageTranscript(messageUUID, map[string]any{metaTranscriptStatus: transcriptFailed})
	}
}

func firstAudio(atts attachment.Attachments) *attachment.Attachment {
	for i := range atts {
		if strings.HasPrefix(atts[i].ContentType, "audio/") {
			return &atts[i]
		}
	}
	return nil
}

// transcriber transcribes voice messages one at a time in the background: a Whisper on this
// server's CPU takes about as long as the recording, and one at a time keeps the CPU for the app.
type transcriber struct {
	app  *App
	jobs chan string
}

func startTranscriber(ctx context.Context, app *App) *transcriber {
	t := &transcriber{app: app, jobs: make(chan string, transcribeQueueSize)}
	go t.run(ctx)
	return t
}

// enqueue queues a message's recording for transcription; false when the queue is full.
func (t *transcriber) enqueue(messageUUID string) bool {
	if t == nil {
		return false
	}
	select {
	case t.jobs <- messageUUID:
		return true
	default:
		return false
	}
}

func (t *transcriber) run(ctx context.Context) {
	// Recordings a restart interrupted are still marked pending: transcribe them again.
	if uuids, err := t.app.conversation.PendingTranscriptMessages(pendingTranscriptRecovery); err == nil && len(uuids) > 0 {
		t.app.lo.Info("resuming interrupted transcriptions", "count", len(uuids))
		for _, u := range uuids {
			if !t.enqueue(u) {
				_ = t.app.conversation.SetMessageTranscript(u, map[string]any{metaTranscriptStatus: transcriptFailed})
			}
		}
	}
	for {
		select {
		case <-ctx.Done():
			return
		case u := <-t.jobs:
			t.transcribe(ctx, u)
		}
	}
}

// transcribe transcribes one message's recording and stores the result on the message.
func (t *transcriber) transcribe(ctx context.Context, messageUUID string) {
	app := t.app
	defer func() {
		if r := recover(); r != nil {
			app.lo.Error("recovered from panic in transcriber", "message_uuid", messageUUID, "panic", r)
		}
	}()
	fail := func(reason string, args ...any) {
		app.lo.Error(reason, append([]any{"message_uuid", messageUUID}, args...)...)
		_ = app.conversation.SetMessageTranscript(messageUUID, map[string]any{metaTranscriptStatus: transcriptFailed})
	}
	msg, err := app.conversation.GetMessage(messageUUID)
	if err != nil {
		fail("error loading message to transcribe", "error", err)
		return
	}
	audio := firstAudio(msg.Attachments)
	if audio == nil {
		fail("message to transcribe has no audio")
		return
	}
	blob, err := app.media.GetBlob(audio.UUID)
	if err != nil {
		fail("error reading audio for transcription", "media_uuid", audio.UUID, "error", err)
		return
	}

	tctx, cancel := context.WithTimeout(ctx, transcribeJobTimeout)
	defer cancel()
	start := time.Now()
	text, err := app.ai.Transcribe(tctx, blob, audio.ContentType)
	if ctx.Err() != nil {
		// Shutting down: the message stays pending and is picked up again at the next start.
		return
	}
	if err != nil && !errors.Is(err, ai.ErrAudioFormatUnsupported) {
		app.lo.Warn("error transcribing voice message", "message_uuid", messageUUID, "content_type", audio.ContentType, "size", len(blob), "took", time.Since(start).String(), "error", err)
	} else {
		app.lo.Info("transcribed voice message", "message_uuid", messageUUID, "size", len(blob), "chars", len(text), "took", time.Since(start).String())
	}
	if err := app.conversation.SetMessageTranscript(messageUUID, transcriptPatch(text, err)); err != nil {
		app.lo.Error("error storing transcript", "message_uuid", messageUUID, "error", err)
	}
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

// handleTranscribeMessage queues a message's voice recording for transcription on an agent's request.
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

	audio := firstAudio(msg.Attachments)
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

	// The transcript arrives over the socket when the transcriber is done.
	patch := map[string]any{metaTranscriptStatus: transcriptPending}
	if err := app.conversation.SetMessageTranscript(msg.UUID, patch); err != nil {
		return sendErrorEnvelope(r, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil))
	}
	if !app.transcriber.enqueue(msg.UUID) {
		_ = app.conversation.SetMessageTranscript(msg.UUID, map[string]any{metaTranscriptStatus: transcriptFailed})
		return r.SendErrorEnvelope(fasthttp.StatusServiceUnavailable, app.i18n.T("ai.transcription.busy"), nil, envelope.GeneralError)
	}
	return r.SendEnvelope(patch)
}
