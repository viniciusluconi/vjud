package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"net"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/abhinavxd/libredesk/internal/ai"
	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	amodels "github.com/abhinavxd/libredesk/internal/auth/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/httputil"
	"github.com/abhinavxd/libredesk/internal/image"
	"github.com/abhinavxd/libredesk/internal/juno"
	jmodels "github.com/abhinavxd/libredesk/internal/juno/models"
	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	wsmodels "github.com/abhinavxd/libredesk/internal/ws/models"
	"github.com/google/uuid"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// Juno is the team's assistant. Each agent has a private conversation with it, answered in the background,
// and Juno works in the panel as that agent: its tools are in juno_tools.go and juno_actions.go, and the
// panel's own API, which it calls inside this process, in juno_panel.go.

const (
	// junoRunTimeout bounds the work on one answer. Waiting for the agent does not count.
	junoRunTimeout      = 20 * time.Minute
	junoApprovalTimeout = 30 * time.Minute
	junoMaxSteps        = 40
	// junoMaxRuns is how many answers are worked on at once, for the whole team. One that waits for its agent
	// does not count.
	junoMaxRuns = 4

	junoTextInterval = 120 * time.Millisecond
	junoSaveInterval = 2 * time.Second

	junoMaxFiles = 10
)

var junoSaveRetries = []time.Duration{time.Second, 5 * time.Second, 30 * time.Second}

var (
	errJunoTooLong = errors.New("the answer took too long")
	// errJunoNothingAsked is a question deleted before its turn.
	errJunoNothingAsked = errors.New("there is no question to answer")
)

type junoService struct {
	app   *App
	store *juno.Manager
	// panel answers a request to the panel's API.
	panel fasthttp.RequestHandler
	slots chan struct{}
	// posting keeps each answer right after its question.
	posting sync.Mutex

	mu   sync.Mutex
	runs map[int]*junoRun
	// links are the UUIDs of the conversations Juno wrote about, by number.
	links map[string]string
}

// junoRun is the work on an agent's answers, one after the other.
type junoRun struct {
	ip net.IP
	// again is set when something was queued while the run was ending.
	again  bool
	cancel context.CancelFunc
	// waiting is the confirmation the agent was asked for.
	waiting *junoWait
}

type junoWait struct {
	id     string
	answer chan bool
}

type junoMessageReq struct {
	Content     string `json:"content"`
	Attachments []int  `json:"attachments"`
	ReplyTo     string `json:"reply_to"`
	// Voice tells that the file is what the agent recorded in Juno's own box: it is the message itself.
	Voice bool `json:"voice"`
	// Mentions are the conversations picked with "@": the text has "@" and the name of each one.
	Mentions []junoMentionReq `json:"mentions"`
}

type junoMarkReq struct {
	Reaction *string `json:"reaction"`
	Feedback *string `json:"feedback"`
	Starred  *bool   `json:"starred"`
}

type junoDeleteReq struct {
	UUIDs       []string `json:"uuids"`
	All         bool     `json:"all"`
	KeepStarred bool     `json:"keep_starred"`
}

type junoApprovalReq struct {
	ID       string `json:"id"`
	Approved bool   `json:"approved"`
}

type junoPage struct {
	Messages []jmodels.Message `json:"messages"`
	HasMore  bool              `json:"has_more"`
}

func newJunoService(app *App, store *juno.Manager, panel fasthttp.RequestHandler) *junoService {
	// Answers a restart interrupted will not come.
	if _, err := store.Stop(0, jmodels.StatusQueued, jmodels.StatusRunning, jmodels.StatusWaiting); err != nil {
		app.lo.Error("error ending interrupted juno answers", "error", err)
	}
	return &junoService{app: app, store: store, panel: panel, slots: make(chan struct{}, junoMaxRuns), runs: map[int]*junoRun{}, links: map[string]string{}}
}

// handleGetJunoMessages returns a page of the agent's conversation with Juno, oldest first.
func handleGetJunoMessages(r *fastglue.Request) error {
	var (
		app      = r.Context.(*App)
		auser    = r.RequestCtx.UserValue("user").(amodels.User)
		args     = r.RequestCtx.QueryArgs()
		before   = args.GetUintOrZero("before_id")
		limit    = args.GetUintOrZero("limit")
		from     = string(args.Peek("from"))
		out      junoPage
		messages []jmodels.Message
	)
	if from != "" {
		first, err := app.juno.store.GetMessage(auser.ID, from)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		// A few messages before it, so it does not open at the very top.
		older, more, err := app.juno.store.GetMessages(auser.ID, juno.Page{BeforeID: first.ID, Limit: 10})
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		newer, err := app.juno.store.GetMessagesFrom(auser.ID, first.ID)
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		messages, out.HasMore = append(older, newer...), more
	} else {
		page, more, err := app.juno.store.GetMessages(auser.ID, juno.Page{BeforeID: before, Limit: limit, Starred: args.GetBool("starred")})
		if err != nil {
			return sendErrorEnvelope(r, err)
		}
		messages, out.HasMore = page, more
	}
	var err error
	if out.Messages, err = app.juno.present(auser.ID, messages); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(out)
}

// handleSearchJunoMessages finds messages of the agent's conversation with Juno, newest first.
func handleSearchJunoMessages(r *fastglue.Request) error {
	app := r.Context.(*App)
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	found, err := app.juno.store.Search(auser.ID, string(r.RequestCtx.QueryArgs().Peek("q")))
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(found)
}

// handleGetJunoFiles returns the files the agent sent to Juno, newest first.
func handleGetJunoFiles(r *fastglue.Request) error {
	app := r.Context.(*App)
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	files, err := app.juno.store.GetFiles(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	out := make([]jmodels.File, len(files))
	for i, f := range files {
		out[len(files)-1-i] = app.juno.file(f)
	}
	return r.SendEnvelope(out)
}

// handlePostJunoMessage sends a message to Juno. The answer comes over the WebSocket.
func handlePostJunoMessage(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		req   junoMessageReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	req.Content = strings.TrimSpace(req.Content)
	if req.Content == "" && len(req.Attachments) == 0 {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	if len([]rune(req.Content)) > juno.MaxTextChars {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("juno.error.tooLong"), nil, envelope.InputError)
	}
	if len(req.Attachments) > junoMaxFiles {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.Ts("juno.error.tooManyFiles", "max", strconv.Itoa(junoMaxFiles)), nil, envelope.InputError)
	}
	files, err := app.juno.uploads(auser.ID, req.Attachments)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	mentions, err := app.juno.mentions(auser.ID, req.Content, req.Mentions)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	question, answer, err := app.juno.post(auser.ID, req, files, mentions)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	out, err := app.juno.present(auser.ID, []jmodels.Message{question, answer})
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	// Other tabs of the agent follow along.
	for _, msg := range out {
		app.juno.push(auser.ID, wsmodels.MessageTypeJunoMessage, msg)
	}
	app.juno.wake(auser.ID, net.ParseIP(httputil.ClientIP(r.RequestCtx, app.clientIPHeader)))
	return r.SendEnvelope(out)
}

// handleMarkJunoMessage sets the agent's reaction, opinion or star on a message.
func handleMarkJunoMessage(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		id    = r.RequestCtx.UserValue("uuid").(string)
		req   junoMarkReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	if req.Reaction != nil && *req.Reaction != "" && !isReactionEmoji(*req.Reaction) {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("conversation.reactions.invalidEmoji"), nil, envelope.InputError)
	}
	if req.Feedback != nil && !slices.Contains([]string{"", jmodels.FeedbackGood, jmodels.FeedbackBad}, *req.Feedback) {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	if err := app.juno.store.Mark(auser.ID, id, juno.Marks{Reaction: req.Reaction, Feedback: req.Feedback, Starred: req.Starred}); err != nil {
		return sendErrorEnvelope(r, err)
	}
	msg, err := app.juno.store.GetMessage(auser.ID, id)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(map[string]any{"uuid": msg.UUID, "reaction": msg.Reaction, "feedback": msg.Feedback, "starred": msg.Starred})
}

// handleDeleteJunoMessages deletes messages of the agent's conversation with Juno, or all of it, with their files.
func handleDeleteJunoMessages(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		req   junoDeleteReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	files, err := app.juno.store.GetFiles(auser.ID)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	var removed []int
	if req.All {
		// What Juno is still doing goes with the conversation.
		if removed, err = app.juno.store.Clear(auser.ID, req.KeepStarred); err == nil {
			app.juno.interrupt(auser.ID)
		}
	} else {
		removed, err = app.juno.store.Delete(auser.ID, req.UUIDs)
	}
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	for _, f := range files {
		if !slices.Contains(removed, f.ModelID.Int) {
			continue
		}
		if err := app.media.Delete(f.UUID); err != nil {
			app.lo.Error("error deleting juno file", "media_id", f.ID, "error", err)
			continue
		}
		if strings.HasPrefix(f.ContentType, "image/") {
			app.media.Delete(image.ThumbPrefix + f.UUID)
		}
	}
	// The agent's other tabs take them off too.
	out := map[string]any{"ids": removed}
	app.juno.push(auser.ID, wsmodels.MessageTypeJunoDeleted, out)
	return r.SendEnvelope(out)
}

// handleStopJuno interrupts what Juno is doing for the agent, and what is queued.
func handleStopJuno(r *fastglue.Request) error {
	app := r.Context.(*App)
	auser := r.RequestCtx.UserValue("user").(amodels.User)
	if err := app.juno.stop(auser.ID); err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(true)
}

// handleDecideJunoApproval answers what Juno asked the agent to confirm.
func handleDecideJunoApproval(r *fastglue.Request) error {
	var (
		app   = r.Context.(*App)
		auser = r.RequestCtx.UserValue("user").(amodels.User)
		req   junoApprovalReq
	)
	if err := r.Decode(&req, "json"); err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusBadRequest, app.i18n.T("errors.parsingRequest"), nil, envelope.InputError)
	}
	if !app.juno.decide(auser.ID, req.ID, req.Approved) {
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("juno.error.approvalExpired"), nil, envelope.ConflictError)
	}
	return r.SendEnvelope(true)
}

// post stores a question, with its files, and the answer that waits for its turn.
func (s *junoService) post(userID int, req junoMessageReq, files []int, mentions []jmodels.Mention) (question, answer jmodels.Message, err error) {
	s.posting.Lock()
	defer s.posting.Unlock()
	if question, err = s.store.Insert(userID, jmodels.RoleUser, jmodels.StatusDone, req.Content, req.ReplyTo, mentions...); err != nil {
		return question, answer, err
	}
	if len(files) > 0 {
		if err = s.app.media.LinkJunoMedia(question.ID, files, userID, req.Voice && len(files) == 1); err != nil {
			return question, answer, err
		}
	}
	answer, err = s.store.Insert(userID, jmodels.RoleAssistant, jmodels.StatusQueued, "", "")
	return question, answer, err
}

// uploads checks that the files were uploaded by the agent for Juno and are in no message yet.
func (s *junoService) uploads(userID int, ids []int) ([]int, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	files, err := s.app.media.GetMany(ids)
	if err != nil {
		return nil, err
	}
	out := make([]int, 0, len(files))
	for _, f := range files {
		if !f.UploadedByUser(userID) || f.Model.String != mmodels.ModelJuno || f.ModelID.Int > 0 {
			return nil, envelope.NewError(envelope.PermissionError, s.app.i18n.T("status.deniedPermission"), nil)
		}
		out = append(out, f.ID)
	}
	return out, nil
}

// present adds what the panel shows: the text as HTML and the files.
func (s *junoService) present(userID int, msgs []jmodels.Message) ([]jmodels.Message, error) {
	ids := make([]int, 0, len(msgs))
	for _, msg := range msgs {
		if msg.Role == jmodels.RoleUser {
			ids = append(ids, msg.ID)
		}
	}
	files := map[int][]jmodels.File{}
	if len(ids) > 0 {
		all, err := s.store.GetFiles(userID, ids...)
		if err != nil {
			return nil, err
		}
		for _, f := range all {
			files[f.ModelID.Int] = append(files[f.ModelID.Int], s.file(f))
		}
	}
	out := make([]jmodels.Message, len(msgs))
	for i, msg := range msgs {
		msg.HTML = s.html(msg)
		msg.Attachments = files[msg.ID]
		if msg.Attachments == nil {
			msg.Attachments = []jmodels.File{}
		}
		if msg.Steps == nil {
			msg.Steps = jmodels.Steps{}
		}
		out[i] = msg
	}
	return out, nil
}

func (s *junoService) file(f jmodels.SentFile) jmodels.File {
	out := jmodels.File{UUID: f.UUID, MessageUUID: f.MessageUUID, Name: f.Filename, ContentType: f.ContentType, Size: f.Size, CreatedAt: f.CreatedAt, URL: s.app.media.GetURL(f.UUID, f.ContentType, f.Filename)}
	if strings.HasPrefix(f.ContentType, "image/") {
		out.ThumbnailURL = s.app.media.GetThumbnailURL(f.UUID)
	}
	return out
}

func (s *junoService) html(msg jmodels.Message) string {
	switch {
	case msg.Role == jmodels.RoleUser:
		// The panel formats it, as it does the texts of the conversations.
		return ""
	case msg.Active():
		msg.Content = juno.Settle(msg.Content)
	}
	return s.linkConversations(stringutil.Markdown2HTML(msg.Content))
}

func (s *junoService) push(userID int, kind string, data any) {
	if s.app.wsHub == nil {
		return
	}
	b, err := json.Marshal(wsmodels.Message{Type: kind, Data: data})
	if err != nil {
		s.app.lo.Error("error encoding juno event", "error", err)
		return
	}
	s.app.wsHub.BroadcastMessage(wsmodels.BroadcastMessage{Data: b, Users: []int{userID}})
}

// wake has the agent's queued messages answered. ip is where the agent is, for the activity log.
func (s *junoService) wake(userID int, ip net.IP) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if run, ok := s.runs[userID]; ok {
		run.again, run.ip = true, ip
		return
	}
	run := &junoRun{ip: ip}
	s.runs[userID] = run
	go s.serve(userID, run)
}

func (s *junoService) serve(userID int, run *junoRun) {
	for {
		var (
			msg jmodels.Message
			ok  bool
		)
		err := s.insist(func() (err error) {
			msg, ok, err = s.store.NextQueued(userID)
			return err
		})
		if err == nil && ok {
			s.answer(userID, run, msg)
			continue
		}
		s.mu.Lock()
		if err != nil || !run.again {
			delete(s.runs, userID)
			s.mu.Unlock()
			return
		}
		run.again = false
		s.mu.Unlock()
	}
}

// insist repeats what the database refused for a while, so an answer does not stay waiting because of a hiccup.
func (s *junoService) insist(do func() error) error {
	err := do()
	for _, wait := range junoSaveRetries {
		var known envelope.Error
		if err == nil || (errors.As(err, &known) && known.ErrorType == envelope.NotFoundError) {
			return err
		}
		select {
		case <-time.After(wait):
		case <-s.app.ctx.Done():
			return err
		}
		err = do()
	}
	return err
}

// stop interrupts the answer being worked on and drops the queued ones.
func (s *junoService) stop(userID int) error {
	stopped, err := s.store.Stop(userID, jmodels.StatusQueued)
	if err != nil {
		return err
	}
	s.interrupt(userID)
	for _, id := range stopped {
		if msg, err := s.store.GetMessage(userID, id); err == nil {
			s.pushMessage(msg)
		}
	}
	return nil
}

func (s *junoService) interrupt(userID int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if run, ok := s.runs[userID]; ok && run.cancel != nil {
		run.cancel()
	}
}

func (s *junoService) pushMessage(msg jmodels.Message) {
	out, err := s.present(msg.UserID, []jmodels.Message{msg})
	if err != nil {
		return
	}
	s.push(msg.UserID, wsmodels.MessageTypeJunoMessage, out[0])
}

// decide passes on the agent's decision, and reports whether Juno was waiting for it.
func (s *junoService) decide(userID int, id string, approved bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	run, ok := s.runs[userID]
	if !ok || run.waiting == nil || run.waiting.id != id {
		return false
	}
	run.waiting.answer <- approved
	run.waiting = nil
	return true
}

// answer works on one answer until it is done, fails or is stopped.
func (s *junoService) answer(userID int, run *junoRun, msg jmodels.Message) {
	app := s.app
	ctx, cancel := context.WithCancelCause(app.ctx)
	defer cancel(nil)
	limit := time.AfterFunc(junoRunTimeout, func() { cancel(errJunoTooLong) })
	defer limit.Stop()

	s.mu.Lock()
	run.cancel = func() { cancel(context.Canceled) }
	ip := run.ip
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		run.cancel, run.waiting = nil, nil
		s.mu.Unlock()
	}()

	turn := &junoTurn{junoService: s, run: run, msg: msg, ip: ip, limit: limit}
	defer func() {
		// A crash here would take the whole panel down.
		if p := recover(); p != nil {
			app.lo.Error("juno crashed", "error", p, "stack", string(debug.Stack()))
			turn.finish(jmodels.StatusFailed, turn.msg.Content, app.i18n.T("globals.messages.somethingWentWrong"))
		}
	}()

	defer turn.leave()
	if turn.enter(ctx) != nil {
		turn.finish(jmodels.StatusStopped, "", "")
		return
	}

	user, err := app.user.GetAgentCachedOrLoad(userID)
	if err == nil && !user.Enabled {
		err = envelope.NewError(envelope.PermissionError, app.i18n.T("user.accountDisabled"), nil)
	}
	if err != nil {
		turn.finish(jmodels.StatusFailed, "", errorMessage(app, err))
		return
	}
	turn.user = user
	content, err := turn.work(ctx)
	switch {
	case errors.Is(context.Cause(ctx), errJunoTooLong):
		turn.finish(jmodels.StatusFailed, turn.msg.Content, app.i18n.T("juno.error.timeout"))
	case ctx.Err() != nil, errors.Is(err, errJunoNothingAsked):
		turn.finish(jmodels.StatusStopped, juno.Settle(turn.msg.Content), "")
	case err != nil:
		turn.finish(jmodels.StatusFailed, turn.msg.Content, errorMessage(app, err))
	case strings.TrimSpace(content) == "":
		turn.finish(jmodels.StatusFailed, "", app.i18n.T("ai.emptyResponse"))
	default:
		turn.finish(jmodels.StatusDone, content, "")
	}
}

// junoTurn is the work on one answer. Its methods all run on the goroutine of that answer.
type junoTurn struct {
	*junoService
	run   *junoRun
	user  umodels.User
	ip    net.IP
	msg   jmodels.Message
	limit *time.Timer
	// thread is the chat with an assistant it answers in, or nil in Juno's own conversation.
	thread *junoThread
	// working is set while it holds one of the slots.
	working bool

	pushedAt, savedAt time.Time

	junoRefs
	junoGuard
	// planned are the actions of the calls Juno made, checked before they run, by call.
	planned map[string]*junoAction
	// opened are the files the tools opened, for Juno to look at; openBytes and openPages add up all it has.
	opened               []aimodels.ChatMessage
	openBytes, openPages int
	// builtin are the steps of tools that are not Juno's own.
	builtin []int
}

// enter waits for one of the slots.
func (t *junoTurn) enter(ctx context.Context) error {
	select {
	case t.slots <- struct{}{}:
		t.working = true
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (t *junoTurn) leave() {
	if t.working {
		t.working = false
		<-t.slots
	}
}

func (t *junoTurn) work(ctx context.Context) (string, error) {
	t.msg.Status = jmodels.StatusRunning
	if err := t.save(); err != nil {
		return "", err
	}
	t.planned = map[string]*junoAction{}
	history, err := t.history(ctx)
	if err != nil {
		return "", err
	}
	return t.app.ai.RunLive(ctx, ai.LiveRun{
		AgentID:  t.user.ID,
		System:   t.instructions(),
		History:  history,
		Lighter:  withoutEarlierFiles(history),
		Tools:    t.tools(),
		MaxSteps: junoMaxSteps,
		Hooks:    ai.LiveHooks{OnText: t.onText, BeforeCalls: t.beforeCalls, AfterCalls: t.afterCalls},
	})
}

// save stores the answer as it is and shows it to the agent, unless it is gone from the conversation.
func (t *junoTurn) save() error {
	if t.thread != nil {
		t.showProgress()
		return nil
	}
	t.pushedAt, t.savedAt = time.Now(), time.Now()
	if err := t.store.UpdateAnswer(&t.msg); err != nil {
		return err
	}
	t.pushMessage(t.msg)
	return nil
}

func (t *junoTurn) finish(status, content, reason string) {
	t.msg.Status, t.msg.Content, t.msg.Error, t.msg.Approval = status, content, reason, nil
	for i := range t.msg.Steps {
		if t.msg.Steps[i].Status == jmodels.StepRunning {
			t.msg.Steps[i].Status = jmodels.StepFailed
		}
	}
	// Left as running, it would look like Juno never ends.
	t.insist(t.save)
}

// onText shows the answer as it is written.
func (t *junoTurn) onText(text string) {
	t.msg.Content = text
	if time.Since(t.pushedAt) < junoTextInterval {
		return
	}
	t.pushedAt = time.Now()
	t.push(t.msg.UserID, wsmodels.MessageTypeJunoText, map[string]string{"uuid": t.msg.UUID, "html": t.html(t.msg)})
	if time.Since(t.savedAt) > junoSaveInterval {
		t.savedAt = time.Now()
		t.store.UpdateAnswer(&t.msg)
	}
}

// addStep records what Juno starts doing and returns its place in the answer's steps.
func (t *junoTurn) addStep(step jmodels.Step) int {
	step.ID = cmp.Or(step.ID, uuid.NewString())
	step.At = time.Now()
	step.Label = stringutil.TruncateRunes(step.Label, 200)
	step.Detail = stringutil.TruncateRunes(step.Detail, 500)
	t.msg.Steps = append(t.msg.Steps, step)
	return len(t.msg.Steps) - 1
}

// beforeCalls checks the actions Juno asked for, and asks the agent to confirm the ones that need it.
func (t *junoTurn) beforeCalls(ctx context.Context, text string, calls []aimodels.ToolCall) (map[string]string, error) {
	// What came before the calls was not the answer.
	t.msg.Content = ""
	// Some providers use the same IDs again, which must not bring back an action left undone.
	clear(t.planned)
	if text = strings.TrimSpace(text); text != "" {
		t.addStep(jmodels.Step{Label: text, Status: jmodels.StepDone})
	}
	refused := map[string]string{}
	actions := make([]*junoAction, 0, len(calls))
	for _, call := range calls {
		prepare, ok := t.actionTools()[call.Function.Name]
		if !ok {
			if call.Function.Name == ai.ToolSearchArticles {
				t.builtin = append(t.builtin, t.addStep(jmodels.Step{Tool: call.Function.Name, Label: t.app.i18n.T("juno.step.searchArticles.doing"), Status: jmodels.StepRunning}))
			}
			continue
		}
		action, err := prepare(ctx, json.RawMessage(call.Function.Arguments))
		if err != nil {
			refused[call.ID] = "error: " + junoToolError(t.app, err)
			continue
		}
		if action == nil {
			// Only a lookup, which runs like the others.
			continue
		}
		action.callID = call.ID
		t.planned[call.ID] = action
		actions = append(actions, action)
	}
	ask, reason := t.needConfirmation(actions)
	if t.thread != nil {
		t.refuseInThread(ask, refused)
		ask = nil
	}
	if len(ask) > 0 {
		approved, err := t.confirm(ctx, ask, reason)
		if err != nil {
			return nil, err
		}
		if !approved {
			for _, action := range ask {
				refused[action.callID] = "The person declined this on the confirmation card. Do not try it again unless they ask."
				t.addStep(action.step(jmodels.StepDeclined))
			}
		}
	}
	for _, action := range actions {
		if _, no := refused[action.callID]; !no {
			t.cleared(action, slices.Contains(ask, action))
		}
	}
	t.save()
	return refused, nil
}

// afterCalls returns the files the calls opened.
func (t *junoTurn) afterCalls() []aimodels.ChatMessage {
	for _, i := range t.builtin {
		t.msg.Steps[i].Status = jmodels.StepDone
		t.msg.Steps[i].Label = t.app.i18n.T("juno.step.searchArticles.done")
	}
	if len(t.builtin) > 0 {
		t.save()
	}
	opened := t.opened
	t.opened, t.builtin = nil, nil
	return opened
}

// confirm shows the actions to the agent and waits for the decision.
func (t *junoTurn) confirm(ctx context.Context, actions []*junoAction, reason string) (bool, error) {
	approval := &jmodels.Approval{ID: uuid.NewString(), Reason: reason}
	for _, action := range actions {
		approval.Items = append(approval.Items, action.item())
	}
	wait := &junoWait{id: approval.ID, answer: make(chan bool, 1)}
	t.mu.Lock()
	t.run.waiting = wait
	t.mu.Unlock()
	t.limit.Stop()
	t.leave()
	t.msg.Status, t.msg.Approval = jmodels.StatusWaiting, approval
	t.save()

	expired := time.NewTimer(junoApprovalTimeout)
	defer expired.Stop()
	approved := false
	select {
	case approved = <-wait.answer:
	case <-expired.C:
	case <-ctx.Done():
		return false, ctx.Err()
	}
	t.mu.Lock()
	t.run.waiting = nil
	t.mu.Unlock()
	t.limit.Reset(junoRunTimeout)
	t.msg.Status, t.msg.Approval = jmodels.StatusRunning, nil
	return approved, t.enter(ctx)
}
