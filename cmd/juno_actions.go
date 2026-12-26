package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/abhinavxd/libredesk/internal/ai"
	authzmodels "github.com/abhinavxd/libredesk/internal/authz/models"
	automodels "github.com/abhinavxd/libredesk/internal/automation/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/abhinavxd/libredesk/internal/countries"
	"github.com/abhinavxd/libredesk/internal/inbox"
	whatsappChannel "github.com/abhinavxd/libredesk/internal/inbox/channel/whatsapp"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	jmodels "github.com/abhinavxd/libredesk/internal/juno/models"
	mmodels "github.com/abhinavxd/libredesk/internal/media/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	umodels "github.com/abhinavxd/libredesk/internal/user/models"
	"github.com/abhinavxd/libredesk/internal/whatsapp"
	wtmodels "github.com/abhinavxd/libredesk/internal/whatsapp/template/models"
)

// What Juno does. An action is checked and described before it runs, because the agent may have to confirm it.

const (
	// junoMaxRecipients is how many people Juno writes to without asking, each time.
	junoMaxRecipients    = 3
	junoMaxConversations = 100
	junoMaxFilesToSend   = 10

	// Why Juno asks the agent to confirm, from the most serious.
	junoAsksFiling  = "filing"
	junoAsksDelete  = "delete"
	junoAsksMany    = "many"
	junoAsksOutside = "outside"
)

var junoReasons = []string{junoAsksFiling, junoAsksDelete, junoAsksMany, junoAsksOutside}

// junoAction is something Juno will do once it is cleared to.
type junoAction struct {
	callID string
	tool   string
	// title and done name it before and after, in the agent's language.
	title, done string
	// text is what goes out or gets written, as it will be.
	text   string
	fields []jmodels.ApprovalField
	// conversation and number are the only conversation it touches, or empty.
	conversation, number string
	// link is a page of the panel where the agent sees the result.
	link string
	// recipients are the people a message goes to.
	recipients []string
	deletes    bool
	filing     bool
	// internal marks what only organises the team's work and is easily undone: it never waits.
	internal bool
	run      func(ctx context.Context, action *junoAction) (string, error)
}

func (a *junoAction) item() jmodels.ApprovalItem {
	return jmodels.ApprovalItem{Title: a.title, Text: a.text, Fields: a.fields}
}

func (a *junoAction) step(status string) jmodels.Step {
	return jmodels.Step{Tool: a.tool, Label: a.title, Detail: stringutil.TruncateRunes(a.text, 500), Status: status, Action: true, ConversationUUID: a.conversation, ConversationNumber: a.number, URL: a.link}
}

type junoPrepare func(ctx context.Context, args json.RawMessage) (*junoAction, error)

func (t *junoTurn) actionTools() map[string]junoPrepare {
	return map[string]junoPrepare{
		"send_message":        t.prepareMessage,
		"send_template":       t.prepareTemplate,
		"write_note":          t.prepareNote,
		"order_assistant":     t.prepareOrder,
		"update_conversation": t.prepareUpdate,
		"act_on_message":      t.prepareMessageAction,
		"run_panel_action":    t.preparePanelAction,
		"learn":               t.prepareLearn,
		"forget":              t.prepareForget,
	}
}

// needConfirmation returns the actions the agent has to confirm, and the most serious reason.
func (t *junoTurn) needConfirmation(actions []*junoAction) ([]*junoAction, string) {
	recipients := maps.Clone(t.recipients)
	if recipients == nil {
		recipients = map[string]bool{}
	}
	for _, a := range actions {
		for _, r := range a.recipients {
			recipients[r] = true
		}
	}
	var (
		ask     []*junoAction
		reasons []string
	)
	for _, a := range actions {
		reason := ""
		switch {
		case a.filing:
			reason = junoAsksFiling
		case a.deletes:
			reason = junoAsksDelete
		case len(a.recipients) > 0 && len(recipients) > junoMaxRecipients:
			reason = junoAsksMany
		case !a.internal && !t.trusts(a.conversation):
			reason = junoAsksOutside
		default:
			continue
		}
		ask = append(ask, a)
		reasons = append(reasons, reason)
	}
	for _, reason := range junoReasons {
		if slices.Contains(reasons, reason) {
			return ask, reason
		}
	}
	return nil, ""
}

// cleared counts the people an action writes to. A list the agent confirmed starts the count again.
func (t *junoTurn) cleared(action *junoAction, confirmed bool) {
	if confirmed {
		// A yes to a deletion or to a filing says nothing about writing to people.
		if len(action.recipients) > 0 {
			t.recipients = nil
		}
		return
	}
	if t.recipients == nil {
		t.recipients = map[string]bool{}
	}
	for _, r := range action.recipients {
		t.recipients[r] = true
	}
}

// act runs an action that was checked before the calls of the turn.
func (t *junoTurn) act(ctx context.Context, _ json.RawMessage) (string, error) {
	action := t.planned[ai.ToolCallID(ctx)]
	if action == nil {
		return "", usageError("this call was not checked and did not run")
	}
	delete(t.planned, action.callID)
	i := t.addStep(action.step(jmodels.StepRunning))
	t.save()
	out, err := action.run(ctx, action)
	step := action.step(jmodels.StepDone)
	step.ID, step.At, step.Label = t.msg.Steps[i].ID, t.msg.Steps[i].At, action.done
	if err != nil {
		step.Status, step.Label = jmodels.StepFailed, action.title
		var usage junoUsageError
		if !errors.As(err, &usage) {
			step.Detail = junoToolError(t.app, err)
		}
	}
	t.msg.Steps[i] = step
	t.save()
	return out, err
}

func (t *junoTurn) field(name, value string) jmodels.ApprovalField {
	return jmodels.ApprovalField{Label: t.fieldLabel(name), Value: value}
}

// fieldLabel names a field in the agent's language, or as the panel's API calls it.
func (t *junoTurn) fieldLabel(name string) string {
	key := "juno.field." + camelCase(name)
	if label := t.app.i18n.T(key); label != key && label != "" {
		return label
	}
	return name
}

func (t *junoTurn) fileNames(files []mmodels.Media) []jmodels.ApprovalField {
	if len(files) == 0 {
		return nil
	}
	names := make([]string, len(files))
	for i, f := range files {
		names[i] = f.Filename
	}
	return []jmodels.ApprovalField{t.field("files", strings.Join(names, ", "))}
}

// Where a message goes: a conversation, a contact or a number.
type junoTarget struct {
	Conversation string `json:"conversation"`
	ContactID    int    `json:"contact_id"`
	Phone        string `json:"phone"`
	Country      string `json:"country"`
	Name         string `json:"name"`
	InboxID      int    `json:"inbox_id"`
}

type junoDestination struct {
	// conv is the conversation the message goes to, or nil when it starts one.
	conv  *cmodels.Conversation
	inbox imodels.Inbox
	// contact is who it starts with, or phone and country when the number is new.
	contact        umodels.User
	phone, country string
	name           string
	// address is the number or e-mail it goes to, as the agent reads it.
	address string
	// person tells one recipient from another.
	person string
}

// conversation returns the UUID and the number of the conversation, empty when there is none yet.
func (d junoDestination) conversation() (id, number string) {
	if d.conv == nil {
		return "", ""
	}
	return d.conv.UUID, d.conv.ReferenceNumber
}

// whereItGoes tells people of the same name apart on the card the agent confirms.
func (t *junoTurn) whereItGoes(d junoDestination) []jmodels.ApprovalField {
	var fields []jmodels.ApprovalField
	if d.address != "" {
		name := "phone_number"
		if d.inbox.Channel == inbox.ChannelEmail {
			name = "email"
		}
		fields = append(fields, t.field(name, d.address))
	}
	if _, number := d.conversation(); number != "" {
		fields = append(fields, t.field("conversation", "#"+number))
	}
	return fields
}

// addressOf returns where a contact gets the messages of a channel, or nothing when only WhatsApp knows it.
func (t *junoTurn) addressOf(channel string, contactID int, email, phone, country string) string {
	switch channel {
	case inbox.ChannelEmail:
		return email
	case whatsappChannel.ChannelWhatsApp:
		number, err := t.app.user.GetChannelIdentity(contactID, channel)
		if err != nil || strings.Contains(number, ".") {
			// Somebody who hides the number is known by an ID.
			return ""
		}
		if number == "" {
			number, _ = stringutil.WhatsAppPhoneForDialCode(phone, countries.DialCodeForISO(country))
		}
		return stringutil.FormatWhatsAppNumber(number)
	}
	return ""
}

const targetParams = `
		"conversation":{"type":"string","description":"Conversation number. Give this, contact_id or phone."},
		"contact_id":{"type":"integer","description":"Goes to the contact's open conversation, or starts one."},
		"phone":{"type":"string","description":"WhatsApp number, with area code."},
		"country":{"type":"string","description":"Country of the phone in two letters. BR when left out."},
		"name":{"type":"string","description":"Name of the person, when the phone is not a contact yet."},
		"inbox_id":{"type":"integer","description":"Inbox to start the conversation from. Only needed when there is more than one."},`

const (
	sendMessageParams = `{"type":"object","properties":{` + targetParams + `
		"text":{"type":"string","description":"The message as the customer will read it, in the person's voice. WhatsApp formatting: *bold*, _italic_, ~strikethrough~."},
		"files":{"type":"array","items":{"type":"string"},"description":"IDs of files to send with it."},
		"reply_to":{"type":"integer","description":"Number of the message it answers, in the same conversation."},
		"subject":{"type":"string","description":"Only to start an e-mail conversation."}}}`
	sendTemplateParams = `{"type":"object","properties":{` + targetParams + `
		"template_id":{"type":"integer"},
		"params":{"type":"object","additionalProperties":{"type":"string"},"description":"A value for each variable, by the names list_templates gives, such as body:1."},
		"file":{"type":"string","description":"ID of the PDF, for a template that needs one."}},
		"required":["template_id"]}`
	writeNoteParams = `{"type":"object","properties":{
		"conversation":{"type":"string","description":"Conversation number."},
		"text":{"type":"string"},
		"mentions":{"type":"array","items":{"type":"integer"},"description":"IDs of agents to notify. Write @name in the text too."}},
		"required":["conversation","text"]}`
	updateConversationParams = `{"type":"object","properties":{
		"conversations":{"type":"array","items":{"type":"string"},"description":"Conversation numbers."},
		"priority":{"type":"string","description":"Name of a priority."},
		"responsible":{"type":"string","description":"\"me\", \"nobody\" or an agent's ID."},
		"team":{"type":"string","description":"Name of a team, or \"none\"."},
		"add_tags":{"type":"array","items":{"type":"string"}},
		"remove_tags":{"type":"array","items":{"type":"string"}},
		"pinned":{"type":"boolean","description":"Only in the person's own list."},
		"unread":{"type":"boolean","description":"true marks as not read, only for the person."}},
		"required":["conversations"]}`
	actOnMessageParams = `{"type":"object","properties":{
		"message":{"type":"integer","description":"Number of a message you have read in this answer."},
		"action":{"type":"string","enum":["react","forward","resend","delete_note"]},
		"emoji":{"type":"string","description":"For react. Empty takes the reaction back."},
		"to":{"type":"array","items":{"type":"string"},"description":"For forward: numbers of up to 5 WhatsApp conversations."}},
		"required":["message","action"]}`
	runPanelActionParams = `{"type":"object","properties":{
		"method":{"type":"string","enum":["GET","POST","PUT","DELETE"]},
		"path":{"type":"string","description":"As listed, with the values in place of the braces, such as /tags/12."},
		"query":{"type":"object","additionalProperties":{"type":"string"}},
		"body":{"type":["object","array"],"description":"As listed."},
		"summary":{"type":"string","description":"What this does, in one short sentence in the person's language. They read it."}},
		"required":["method","path","summary"]}`
)

func (t *junoTurn) whatsAppInboxes() ([]imodels.Inbox, error) {
	all, err := t.app.inbox.GetAll()
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(all, func(i imodels.Inbox) bool { return !i.Enabled || i.Channel != whatsappChannel.ChannelWhatsApp }), nil
}

// inboxFor returns the inbox a new conversation starts from.
func (t *junoTurn) inboxFor(id int) (imodels.Inbox, error) {
	if id > 0 {
		inbox, err := t.app.inbox.GetDBRecord(id)
		if err != nil || !inbox.Enabled {
			return inbox, usageError("there is no enabled inbox %d", id)
		}
		return inbox, nil
	}
	inboxes, err := t.whatsAppInboxes()
	if err != nil {
		return imodels.Inbox{}, err
	}
	switch len(inboxes) {
	case 0:
		return imodels.Inbox{}, usageError("there is no WhatsApp inbox")
	case 1:
		return inboxes[0], nil
	}
	return imodels.Inbox{}, usageError("there is more than one WhatsApp inbox: give inbox_id, or ask which one")
}

// destination finds where a message goes.
func (t *junoTurn) destination(in junoTarget) (junoDestination, error) {
	given := 0
	for _, ok := range []bool{in.Conversation != "", in.ContactID > 0, in.Phone != ""} {
		if ok {
			given++
		}
	}
	if given != 1 {
		return junoDestination{}, usageError("give exactly one of conversation, contact_id and phone")
	}
	if in.Conversation != "" {
		conv, err := t.conversationByNumber(in.Conversation)
		if err != nil {
			return junoDestination{}, err
		}
		return t.toConversation(conv)
	}

	box, err := t.inboxFor(in.InboxID)
	if err != nil {
		return junoDestination{}, err
	}
	out := junoDestination{inbox: box}
	contactID := in.ContactID
	if in.Phone != "" {
		if box.Channel != whatsappChannel.ChannelWhatsApp {
			return out, usageError("a phone number needs a WhatsApp inbox")
		}
		out.phone, out.country = in.Phone, strings.ToUpper(cmp.Or(strings.TrimSpace(in.Country), "BR"))
		number, _, err := internationalNumber(t.app, out.phone, out.country)
		if err != nil {
			return out, err
		}
		for _, n := range []string{number, stringutil.BrazilMobileVariant(number)} {
			if contactID, err = whatsAppContactID(t.app, n); err != nil {
				return out, err
			}
			if contactID > 0 {
				break
			}
		}
		out.person = "phone:" + number
		out.address = stringutil.FormatWhatsAppNumber(number)
		out.name = cmp.Or(strings.TrimSpace(in.Name), out.address)
	}
	if contactID == 0 {
		return out, t.can(authzmodels.PermContactsWrite)
	}
	if err := t.can(authzmodels.PermContactsRead); err != nil {
		return out, err
	}
	contact, err := t.app.user.GetContactOrVisitor(contactID, "")
	if err != nil {
		return out, usageError("there is no contact %d", contactID)
	}
	if box.Channel == whatsappChannel.ChannelWhatsApp {
		if _, id, err := t.app.conversation.GetLatestOpenConversationForContact(contactID, box.ID); err == nil {
			conv, err := enforceConversationAccess(t.app, id, t.user)
			if err != nil {
				return out, err
			}
			return t.toConversation(*conv)
		}
	}
	out.contact, out.phone, out.country = contact, "", ""
	out.name = cmp.Or(strings.TrimSpace(contact.FullName()), out.name, "#"+strconv.Itoa(contactID))
	out.person = "contact:" + strconv.Itoa(contactID)
	out.address = t.addressOf(box.Channel, contactID, contact.Email.String, contact.PhoneNumber.String, contact.PhoneNumberCountryCode.String)
	return out, nil
}

func (t *junoTurn) toConversation(conv cmodels.Conversation) (junoDestination, error) {
	box, err := t.app.inbox.GetDBRecord(conv.InboxID)
	if err != nil {
		return junoDestination{}, err
	}
	to := junoDestination{conv: &conv, inbox: box, name: contactLabel(conv), person: "contact:" + strconv.Itoa(conv.ContactID)}
	to.address = t.addressOf(box.Channel, conv.ContactID, conv.Contact.Email.String, conv.Contact.PhoneNumber.String, conv.Contact.PhoneNumberCountryCode.String)
	return to, nil
}

// filesToSend checks the files a message takes. Copies are only made when it goes out.
func (t *junoTurn) filesToSend(ids []string) ([]mmodels.Media, error) {
	if len(ids) > junoMaxFilesToSend {
		return nil, usageError("send up to %d files at a time", junoMaxFilesToSend)
	}
	files := make([]mmodels.Media, 0, len(ids))
	for _, id := range ids {
		media, err := t.fileFor(id)
		if err != nil {
			return nil, err
		}
		files = append(files, media)
	}
	return files, nil
}

func (t *junoTurn) prepareMessage(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		junoTarget
		Text    string   `json:"text"`
		Files   []string `json:"files"`
		ReplyTo int      `json:"reply_to"`
		Subject string   `json:"subject"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	in.Text = strings.TrimSpace(in.Text)
	if in.Text == "" && len(in.Files) == 0 {
		return nil, usageError("give text, files or both")
	}
	to, err := t.destination(in.junoTarget)
	if err != nil {
		return nil, err
	}
	files, err := t.filesToSend(in.Files)
	if err != nil {
		return nil, err
	}
	if to.inbox.Channel == whatsappChannel.ChannelWhatsApp {
		// Found out later, the text would have gone out alone.
		for _, f := range files {
			if err := whatsappChannel.RejectMedia(f.Filename, f.ContentType, f.Size); err != nil {
				return nil, usageError("nothing was sent: %s", err)
			}
		}
	}
	replyTo := ""
	if in.ReplyTo > 0 {
		ref, ok := t.seen[in.ReplyTo]
		if id, _ := to.conversation(); !ok || ref.conversation != id {
			return nil, usageError("message %d is not one you have read in that conversation", in.ReplyTo)
		}
		replyTo = ref.uuid
	}
	action := &junoAction{
		tool: "send_message", text: in.Text, recipients: []string{to.person},
		title:  t.app.i18n.Ts("juno.action.sendMessage.title", "name", to.name),
		done:   t.app.i18n.Ts("juno.action.sendMessage.done", "name", to.name),
		fields: append(t.whereItGoes(to), t.fileNames(files)...),
	}
	action.conversation, action.number = to.conversation()
	if in.Subject != "" {
		action.fields = append(action.fields, t.field("subject", in.Subject))
	}
	action.run = func(ctx context.Context, action *junoAction) (string, error) {
		text, started := in.Text, to.conv == nil
		if started {
			body := t.newConversation(to)
			switch to.inbox.Channel {
			case whatsappChannel.ChannelWhatsApp:
				if text == "" {
					return "", usageError("the first message to somebody needs text")
				}
				body["whatsapp_text"] = text
			case inbox.ChannelEmail:
				if to.contact.Email.String == "" {
					return "", usageError("the contact has no e-mail address")
				}
				body["contact_email"], body["reuse_contact"], body["initiator"] = to.contact.Email.String, true, umodels.UserTypeAgent
				body["subject"], body["content"] = in.Subject, stringutil.WhatsApp2HTML(text)
			default:
				return "", usageError("conversations of this inbox are started by the customer")
			}
			conv, err := t.startConversation(ctx, action, body)
			if err != nil {
				return "", err
			}
			to.conv, text = &conv, ""
			if len(files) == 0 {
				return fmt.Sprintf("Sent to %s, starting conversation #%s.", to.name, conv.ReferenceNumber), nil
			}
		}
		// WhatsApp takes one file per message: the text goes with the first.
		batches := [][]mmodels.Media{files}
		if to.inbox.Channel == whatsappChannel.ChannelWhatsApp && len(files) > 1 {
			batches = slices.Collect(slices.Chunk(files, 1))
		}
		var ids []string
		for i, batch := range batches {
			body := map[string]any{"sender_type": umodels.UserTypeAgent, "message": ""}
			if i == 0 {
				body["message"], body["reply_to"] = stringutil.WhatsApp2HTML(text), replyTo
			}
			if to.inbox.Channel == inbox.ChannelEmail {
				body["to"] = []string{to.conv.Contact.Email.String}
			}
			id, err := t.sendToConversation(ctx, to.conv.UUID, batch, body)
			if err != nil {
				switch {
				case i > 0:
					return "", usageError("only %d of %d files went out, and the text did too, in conversation #%s: %s", i, len(files), to.conv.ReferenceNumber, junoToolError(t.app, err))
				case started:
					return "", usageError("the text already went out, starting conversation #%s. Only the files are missing: %s", to.conv.ReferenceNumber, junoToolError(t.app, err))
				}
				return "", err
			}
			ids = append(ids, strconv.Itoa(id))
		}
		return fmt.Sprintf("Sent to %s in conversation #%s (message %s).", to.name, to.conv.ReferenceNumber, strings.Join(ids, ", ")), nil
	}
	return action, nil
}

// newConversation returns what every new conversation says about who it is with.
func (t *junoTurn) newConversation(to junoDestination) map[string]any {
	body := map[string]any{"inbox_id": to.inbox.ID, "agent_id": t.user.ID}
	if to.contact.ID > 0 {
		body["contact_id"], body["first_name"], body["last_name"] = to.contact.ID, to.contact.FirstName, to.contact.LastName
		return body
	}
	first, last, _ := strings.Cut(to.name, " ")
	if strings.HasPrefix(to.name, "+") {
		first, last = to.name, ""
	}
	body["phone_number"], body["phone_number_country_code"], body["first_name"], body["last_name"] = to.phone, to.country, first, strings.TrimSpace(last)
	return body
}

func (t *junoTurn) startConversation(ctx context.Context, action *junoAction, body map[string]any) (cmodels.Conversation, error) {
	var conv cmodels.Conversation
	data, err := t.call(ctx, panelRequest{method: "POST", path: "/conversations", body: body})
	if err != nil {
		return conv, err
	}
	var created struct {
		UUID string `json:"uuid"`
	}
	if err := json.Unmarshal(data, &created); err != nil {
		return conv, err
	}
	conv, err = t.app.conversation.GetConversation(0, created.UUID, "")
	action.conversation, action.number = created.UUID, conv.ReferenceNumber
	return conv, err
}

// sendToConversation sends a message of the agent's, with copies of the files, and returns its ID.
func (t *junoTurn) sendToConversation(ctx context.Context, conversationUUID string, files []mmodels.Media, body map[string]any) (int, error) {
	ids := make([]int, 0, len(files))
	for _, f := range files {
		copied, err := copyMediaForSend(t.app, f, t.user.ID)
		if err != nil {
			return 0, err
		}
		ids = append(ids, copied.ID)
	}
	body["attachments"] = ids
	data, err := t.call(ctx, panelRequest{method: "POST", path: "/conversations/" + conversationUUID + "/messages", body: body})
	if err != nil {
		return 0, err
	}
	var sent struct {
		ID   int    `json:"id"`
		UUID string `json:"uuid"`
	}
	if err := json.Unmarshal(data, &sent); err != nil {
		return 0, err
	}
	t.saw(sent.ID, sent.UUID, conversationUUID)
	return sent.ID, nil
}

// approvedTemplates returns the templates that can be sent from an inbox.
func (t *junoTurn) approvedTemplates(inboxID int) ([]wtmodels.Template, error) {
	if t.app.whatsappTemplate == nil {
		return nil, nil
	}
	all, err := t.app.whatsappTemplate.GetByInbox(inboxID)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(all, func(tmpl wtmodels.Template) bool {
		return !strings.EqualFold(tmpl.Status, wtmodels.StatusApproved) || !tmpl.SupportsContent() || strings.HasPrefix(tmpl.Name, wtmodels.CSATTemplateNamePrefix)
	}), nil
}

// templateVariables returns the names a template's variables have in a send.
func templateVariables(tmpl wtmodels.Template) []string {
	var keys []string
	for _, key := range whatsapp.OrderedPlaceholders(tmpl.BodyContent) {
		keys = append(keys, "body:"+key)
	}
	if strings.EqualFold(tmpl.HeaderType.String, "TEXT") {
		for _, key := range whatsapp.OrderedPlaceholders(tmpl.HeaderContent.String) {
			keys = append(keys, "header:"+key)
		}
	}
	var buttons []whatsapp.TemplateButton
	_ = json.Unmarshal(tmpl.Buttons, &buttons)
	for i, b := range buttons {
		if strings.EqualFold(b.Type, "URL") && len(whatsapp.OrderedPlaceholders(b.URL)) > 0 {
			keys = append(keys, "button_url_"+strconv.Itoa(i))
		}
	}
	return keys
}

func (t *junoTurn) prepareTemplate(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		junoTarget
		TemplateID int               `json:"template_id"`
		Params     map[string]string `json:"params"`
		File       string            `json:"file"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	if t.app.whatsappTemplate == nil {
		return nil, usageError("there are no WhatsApp templates here")
	}
	tmpl, err := t.app.whatsappTemplate.GetByID(in.TemplateID)
	if err != nil {
		return nil, usageError("there is no template %d: use list_templates", in.TemplateID)
	}
	if in.InboxID == 0 {
		in.InboxID = tmpl.InboxID
	}
	to, err := t.destination(in.junoTarget)
	if err != nil {
		return nil, err
	}
	approved, err := t.approvedTemplates(to.inbox.ID)
	if err != nil {
		return nil, err
	}
	if !slices.ContainsFunc(approved, func(a wtmodels.Template) bool { return a.ID == tmpl.ID }) {
		return nil, usageError("template %d is not approved for the inbox of this conversation: use list_templates", tmpl.ID)
	}
	var (
		params  = map[string]string{}
		text    = tmpl.BodyContent
		missing []string
	)
	for _, key := range templateVariables(tmpl) {
		name := key[strings.LastIndex(key, ":")+1:]
		value := strings.TrimSpace(cmp.Or(in.Params[key], in.Params[name]))
		if value == "" {
			missing = append(missing, key)
			continue
		}
		params[key] = value
		if strings.HasPrefix(key, "body:") {
			text = strings.ReplaceAll(text, "{{"+name+"}}", value)
		}
	}
	if len(missing) > 0 {
		return nil, usageError("the template also needs params: %s", strings.Join(missing, ", "))
	}
	var files []mmodels.Media
	if in.File != "" {
		if files, err = t.filesToSend([]string{in.File}); err != nil {
			return nil, err
		}
	}
	if tmpl.HasDocumentHeader() != (len(files) == 1) {
		return nil, usageError("give file only for a template that needs a PDF, and always for one that does")
	}
	action := &junoAction{
		tool: "send_template", text: text, recipients: []string{to.person},
		title:  t.app.i18n.Ts("juno.action.sendTemplate.title", "template", tmpl.Name, "name", to.name),
		done:   t.app.i18n.Ts("juno.action.sendTemplate.done", "template", tmpl.Name, "name", to.name),
		fields: append(t.whereItGoes(to), t.fileNames(files)...),
	}
	action.conversation, action.number = to.conversation()
	action.run = func(ctx context.Context, action *junoAction) (string, error) {
		if to.conv != nil {
			id, err := t.sendToConversation(ctx, to.conv.UUID, files, map[string]any{
				"sender_type": umodels.UserTypeAgent, "message": "", "whatsapp_template_id": tmpl.ID, "whatsapp_template_params": params,
			})
			if err != nil {
				return "", err
			}
			return fmt.Sprintf("Template sent to %s in conversation #%s (message %d).", to.name, to.conv.ReferenceNumber, id), nil
		}
		body := t.newConversation(to)
		body["whatsapp_template_id"], body["whatsapp_template_params"] = tmpl.ID, params
		if len(files) > 0 {
			copied, err := copyMediaForSend(t.app, files[0], t.user.ID)
			if err != nil {
				return "", err
			}
			body["attachments"] = []int{copied.ID}
		}
		conv, err := t.startConversation(ctx, action, body)
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("Template sent to %s, starting conversation #%s.", to.name, conv.ReferenceNumber), nil
	}
	return action, nil
}

func (t *junoTurn) prepareNote(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		Conversation string `json:"conversation"`
		Text         string `json:"text"`
		Mentions     []int  `json:"mentions"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	if in.Text = strings.TrimSpace(in.Text); in.Text == "" {
		return nil, usageError("give the text of the note")
	}
	conv, err := t.conversationByNumber(in.Conversation)
	if err != nil {
		return nil, err
	}
	mentions := make([]cmodels.MentionInput, len(in.Mentions))
	for i, id := range in.Mentions {
		mentions[i] = cmodels.MentionInput{Type: umodels.UserTypeAgent, ID: id}
	}
	name := contactLabel(conv)
	return &junoAction{
		tool: "write_note", text: in.Text, conversation: conv.UUID, number: conv.ReferenceNumber, internal: true,
		title: t.app.i18n.Ts("juno.action.writeNote.title", "name", name),
		done:  t.app.i18n.Ts("juno.action.writeNote.done", "name", name),
		run: func(ctx context.Context, _ *junoAction) (string, error) {
			id, err := t.sendToConversation(ctx, conv.UUID, nil, map[string]any{
				"sender_type": umodels.UserTypeAgent, "private": true, "message": stringutil.WhatsApp2HTML(in.Text), "mentions": mentions,
			})
			if err != nil {
				return "", err
			}
			return fmt.Sprintf("Note written in conversation #%s (message %d).", conv.ReferenceNumber, id), nil
		},
	}, nil
}

func (t *junoTurn) prepareUpdate(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		Conversations []string `json:"conversations"`
		Priority      string   `json:"priority"`
		Responsible   string   `json:"responsible"`
		Team          string   `json:"team"`
		AddTags       []string `json:"add_tags"`
		RemoveTags    []string `json:"remove_tags"`
		Pinned        *bool    `json:"pinned"`
		Unread        *bool    `json:"unread"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	if len(in.Conversations) == 0 || len(in.Conversations) > junoMaxConversations {
		return nil, usageError("give from 1 to %d conversations", junoMaxConversations)
	}
	convs := make([]cmodels.Conversation, 0, len(in.Conversations))
	for _, number := range in.Conversations {
		conv, err := t.conversationByNumber(number)
		if err != nil {
			return nil, err
		}
		convs = append(convs, conv)
	}

	// Each change is a request to the panel, the same for every conversation.
	var (
		changes []panelRequest
		fields  []jmodels.ApprovalField
	)
	change := func(method, path string, body any, field, value string) {
		changes = append(changes, panelRequest{method: method, path: path, body: body})
		fields = append(fields, t.field(field, value))
	}
	// The team goes first: setting it clears the person responsible.
	switch {
	case strings.EqualFold(in.Team, "none"):
		change("PUT", "/assignee/team/remove", nil, "team", t.app.i18n.T("juno.value.none"))
	case in.Team != "":
		teams, err := t.app.team.GetAll()
		if err != nil {
			return nil, err
		}
		names := make([]string, len(teams))
		for i, team := range teams {
			names[i] = team.Name
		}
		i, err := pickByName("team", names, in.Team)
		if err != nil {
			return nil, err
		}
		change("PUT", "/assignee/team", assigneeChangeReq{AssigneeID: teams[i].ID}, "team", names[i])
	}
	switch in.Responsible {
	case "":
	case "nobody":
		change("PUT", "/assignee/user/remove", nil, "responsible", t.app.i18n.T("juno.value.none"))
	default:
		id := t.user.ID
		if in.Responsible != "me" {
			var err error
			if id, err = strconv.Atoi(in.Responsible); err != nil {
				return nil, usageError(`responsible is "me", "nobody" or an agent's ID`)
			}
		}
		agent, err := t.app.user.GetAgentCachedOrLoad(id)
		if err != nil {
			return nil, usageError("there is no agent %d", id)
		}
		change("PUT", "/assignee/user", assigneeChangeReq{AssigneeID: id}, "responsible", agent.FullName())
	}
	if in.Priority != "" {
		priorities, err := t.app.priority.GetAll()
		if err != nil {
			return nil, err
		}
		names := make([]string, len(priorities))
		for i, p := range priorities {
			names[i] = p.Name
		}
		i, err := pickByName("priority", names, in.Priority)
		if err != nil {
			return nil, err
		}
		change("PUT", "/priority", priorityUpdateReq{Priority: names[i]}, "priority", names[i])
	}
	if len(in.AddTags)+len(in.RemoveTags) > 0 {
		tags, err := t.app.tag.GetAll("", 1, 0)
		if err != nil {
			return nil, err
		}
		names := make([]string, len(tags))
		for i, tag := range tags {
			names[i] = tag.Name
		}
		for _, set := range []struct {
			action, field string
			tags          []string
		}{{automodels.ActionAddTags, "add_tags", in.AddTags}, {automodels.ActionRemoveTags, "remove_tags", in.RemoveTags}} {
			var chosen []string
			for _, name := range set.tags {
				i, err := pickByName("tag", names, name)
				if err != nil {
					return nil, err
				}
				chosen = append(chosen, names[i])
			}
			if len(chosen) > 0 {
				change("POST", "/tags", tagsUpdateReq{Tags: chosen, Action: set.action}, set.field, strings.Join(chosen, ", "))
			}
		}
	}
	yesNo := map[bool]string{true: t.app.i18n.T("juno.value.yes"), false: t.app.i18n.T("juno.value.no")}
	if in.Pinned != nil {
		change("PUT", "/pin", pinConversationReq{Pinned: *in.Pinned}, "pinned", yesNo[*in.Pinned])
	}
	if in.Unread != nil {
		if !*in.Unread {
			change("PUT", "/last-seen", conversationReadReq{}, "unread", yesNo[false])
		} else {
			change("PUT", "/mark-unread", nil, "unread", yesNo[true])
		}
	}
	if len(changes) == 0 {
		return nil, usageError("give at least one change")
	}

	action := &junoAction{tool: "update_conversation", fields: fields, internal: true}
	if len(convs) == 1 {
		action.conversation, action.number = convs[0].UUID, convs[0].ReferenceNumber
		action.title = t.app.i18n.Ts("juno.action.updateConversation.title", "name", contactLabel(convs[0]))
		action.done = t.app.i18n.Ts("juno.action.updateConversation.done", "name", contactLabel(convs[0]))
	} else {
		action.title = t.app.i18n.Ts("juno.action.updateConversations.title", "count", strconv.Itoa(len(convs)))
		action.done = t.app.i18n.Ts("juno.action.updateConversations.done", "count", strconv.Itoa(len(convs)))
	}
	values := make([]string, len(fields))
	for i, f := range fields {
		values[i] = f.Label + ": " + f.Value
	}
	summary := strings.Join(values, " · ")
	action.run = func(ctx context.Context, action *junoAction) (string, error) {
		action.text = summary
		var failed []string
		for _, conv := range convs {
			for _, c := range changes {
				c.path = "/conversations/" + conv.UUID + c.path
				if _, err := t.call(ctx, c); err != nil {
					if errors.Is(err, errJunoInterrupted) {
						return "", err
					}
					failed = append(failed, "#"+conv.ReferenceNumber+": "+junoToolError(t.app, err))
				}
			}
		}
		if len(failed) == len(convs)*len(changes) {
			return "", panelError{message: failed[0][strings.Index(failed[0], ": ")+2:]}
		}
		if len(failed) > 0 {
			action.text += "\n" + strings.Join(failed, "\n")
			return "Changed, except for: " + strings.Join(failed, "; "), nil
		}
		return fmt.Sprintf("Changed %d conversations: %s.", len(convs), summary), nil
	}
	return action, nil
}

// pickByName finds a name whatever its case and accents, and tells Juno the valid ones when it is not there.
func pickByName(what string, names []string, name string) (int, error) {
	fold := func(s string) string { return strings.ToLower(stringutil.FoldAccents(strings.TrimSpace(s))) }
	if i := slices.IndexFunc(names, func(n string) bool { return fold(n) == fold(name) }); i >= 0 {
		return i, nil
	}
	listed := names
	if len(listed) > 60 {
		listed = listed[:60]
	}
	return 0, usageError("there is no %s %q. There are: %s", what, name, strings.Join(listed, ", "))
}

func (t *junoTurn) prepareMessageAction(_ context.Context, args json.RawMessage) (*junoAction, error) {
	var in struct {
		Message int      `json:"message"`
		Action  string   `json:"action"`
		Emoji   string   `json:"emoji"`
		To      []string `json:"to"`
	}
	if err := junoArgs(args, &in); err != nil {
		return nil, err
	}
	ref, ok := t.seen[in.Message]
	if !ok {
		return nil, usageError("message %d is not one you have read in this answer: read the conversation first", in.Message)
	}
	conv, err := enforceConversationAccess(t.app, ref.conversation, t.user)
	if err != nil {
		return nil, err
	}
	msg, err := t.app.conversation.GetMessage(ref.uuid)
	if err != nil {
		return nil, err
	}
	var (
		name   = contactLabel(*conv)
		path   = "/conversations/" + conv.UUID + "/messages/" + msg.UUID
		action = &junoAction{tool: "act_on_message", conversation: conv.UUID, number: conv.ReferenceNumber, text: stringutil.TruncateRunes(strings.TrimSpace(msg.TextContent), 500)}
		do     panelRequest
	)
	switch in.Action {
	case "react":
		if in.Emoji != "" && !isReactionEmoji(in.Emoji) {
			return nil, usageError("emoji takes one emoji")
		}
		action.internal = true
		action.title = t.app.i18n.Ts("juno.action.react.title", "emoji", in.Emoji, "name", name)
		action.done = t.app.i18n.Ts("juno.action.react.done", "emoji", in.Emoji, "name", name)
		if in.Emoji == "" {
			action.title = t.app.i18n.Ts("juno.action.unreact.title", "name", name)
			action.done = t.app.i18n.Ts("juno.action.unreact.done", "name", name)
		}
		do = panelRequest{method: "POST", path: path + "/reaction", body: reactionReq{Emoji: in.Emoji}}
	case "resend":
		action.internal = true
		action.title = t.app.i18n.Ts("juno.action.resend.title", "name", name)
		action.done = t.app.i18n.Ts("juno.action.resend.done", "name", name)
		do = panelRequest{method: "PUT", path: path + "/retry"}
	case "delete_note":
		if !msg.Private {
			return nil, usageError("only private notes can be deleted; a message stays with whoever received it")
		}
		action.deletes = true
		action.title = t.app.i18n.Ts("juno.action.deleteNote.title", "name", name)
		action.done = t.app.i18n.Ts("juno.action.deleteNote.done", "name", name)
		do = panelRequest{method: "DELETE", path: path}
	case "forward":
		if len(in.To) == 0 || len(in.To) > maxForwardConversations {
			return nil, usageError("give from 1 to %d conversations to forward to", maxForwardConversations)
		}
		var names []string
		body := forwardReq{}
		for _, number := range in.To {
			target, err := t.conversationByNumber(number)
			if err != nil {
				return nil, err
			}
			to, err := t.toConversation(target)
			if err != nil {
				return nil, err
			}
			names = append(names, to.name)
			action.fields = append(action.fields, jmodels.ApprovalField{Label: to.name, Value: joinNotEmpty(" · ", to.address, "#"+target.ReferenceNumber)})
			body.ConversationUUIDs = append(body.ConversationUUIDs, target.UUID)
			action.recipients = append(action.recipients, to.person)
		}
		// It takes what one customer wrote to others.
		action.conversation, action.number = "", ""
		action.title = t.app.i18n.Ts("juno.action.forward.title", "name", strings.Join(names, ", "))
		action.done = t.app.i18n.Ts("juno.action.forward.done", "name", strings.Join(names, ", "))
		do = panelRequest{method: "POST", path: path + "/forward", body: body}
	default:
		return nil, usageError("action is react, forward, resend or delete_note")
	}
	action.run = func(ctx context.Context, _ *junoAction) (string, error) {
		data, err := t.call(ctx, do)
		if err != nil {
			return "", err
		}
		if in.Action == "forward" {
			var results []forwardResult
			_ = json.Unmarshal(data, &results)
			var failed []string
			for i, r := range results {
				if !r.OK {
					failed = append(failed, "#"+strings.TrimPrefix(in.To[min(i, len(in.To)-1)], "#")+": "+r.Error)
				}
			}
			if len(failed) == len(results) && len(failed) > 0 {
				return "", panelError{message: strings.Join(failed, "; ")}
			}
			if len(failed) > 0 {
				return "Forwarded, except for: " + strings.Join(failed, "; "), nil
			}
		}
		return "Done.", nil
	}
	return action, nil
}

// panelCall is a call to an action of the catalogue.
type panelCall struct {
	action       panelAction
	request      panelRequest
	values       map[string]string
	conversation cmodels.Conversation
	summary      string
	body         any
}

func (t *junoTurn) panelCall(args json.RawMessage) (panelCall, error) {
	var in struct {
		Method  string          `json:"method"`
		Path    string          `json:"path"`
		Query   map[string]any  `json:"query"`
		Body    json.RawMessage `json:"body"`
		Summary string          `json:"summary"`
	}
	if err := junoArgs(args, &in); err != nil {
		return panelCall{}, err
	}
	// The path may come with its query.
	path, query, _ := strings.Cut(in.Path, "?")
	action, values, ok := matchPanelAction(in.Method, path)
	if !ok {
		return panelCall{}, usageError("%s %s is not an action of the panel: use find_panel_actions", in.Method, in.Path)
	}
	call := panelCall{action: action, values: values, summary: strings.TrimSpace(in.Summary)}
	target := action.path
	for name, value := range values {
		switch name {
		case "conversation":
			conv, err := t.conversationByNumber(value)
			if err != nil {
				return call, err
			}
			call.conversation, value = conv, conv.UUID
		case "message":
			id, _ := strconv.Atoi(value)
			ref, ok := t.seen[id]
			if !ok {
				return call, usageError("message %s is not one you have read in this answer", value)
			}
			value = ref.uuid
		}
		target = strings.ReplaceAll(target, "{"+name+"}", value)
	}
	call.request = panelRequest{method: action.method, path: target, query: url.Values{}}
	if extra, err := url.ParseQuery(query); err == nil {
		maps.Copy(call.request.query, extra)
	}
	for key, value := range in.Query {
		call.request.query.Set(key, strings.Trim(compactJSON(mustJSON(value)), `"`))
	}
	if action.method == http.MethodGet {
		return call, nil
	}
	if len(in.Body) > 0 && string(in.Body) != "null" {
		if err := json.Unmarshal(in.Body, &call.body); err != nil {
			return call, usageError("body is not valid JSON: %s", err)
		}
	}
	if action.body != nil && call.body == nil {
		return call, usageError("this action needs a body: %s", action.describe())
	}
	fields, _ := call.body.(map[string]any)
	for key, value := range fields {
		if strings.Contains(key, "password") && value != nil && value != "" && value != false {
			return call, usageError("passwords are typed by the person in the panel, never through you")
		}
	}
	if action.form != "" {
		if fields == nil {
			return call, usageError("body must be an object")
		}
		form, err := formFields(action.form, fields)
		if err != nil {
			return call, usageError("body: %s", err)
		}
		call.request.form = form
	} else {
		call.request.body = call.body
	}
	return call, nil
}

func mustJSON(v any) json.RawMessage {
	b, _ := json.Marshal(v)
	return b
}

func (t *junoTurn) preparePanelAction(ctx context.Context, args json.RawMessage) (*junoAction, error) {
	call, err := t.panelCall(args)
	if err != nil {
		return nil, err
	}
	if call.action.lookup() {
		return nil, nil
	}
	area := t.app.i18n.T("juno.area." + camelCase(call.action.area))
	verb := map[string]string{"POST": "panelCreate", "PUT": "panelChange", "DELETE": "panelDelete"}[call.action.method]
	if call.action.method == "POST" && strings.Count(call.action.path, "/") > 1 && call.action.body == nil || call.action.area == "viajud" && call.action.method == "POST" {
		verb = "panelRun"
	}
	action := &junoAction{
		tool: "run_panel_action", text: call.summary, conversation: call.conversation.UUID, number: call.conversation.ReferenceNumber,
		title:   t.app.i18n.Ts("juno.action."+verb+".title", "area", area),
		done:    t.app.i18n.Ts("juno.action."+verb+".done", "area", area),
		deletes: call.action.method == "DELETE",
		filing:  call.action.filing,
	}
	// What the card shows comes from the call itself, not only from Juno's own words about it.
	if name := t.targetName(ctx, call); name != "" {
		action.fields = append(action.fields, t.field("item", name))
	}
	action.fields = append(action.fields, jmodels.ApprovalField{Label: t.fieldLabel("request"), Value: call.action.method + " " + call.request.path})
	action.fields = append(action.fields, t.bodyFields(call.body)...)
	if id := call.values["id"]; id != "" {
		switch call.action.area {
		case "contacts":
			action.link = "/contacts/" + id
		case "viajud":
			if strings.HasPrefix(call.action.path, "/viajud/processos/{id}") {
				action.link = "/viajud/processos/" + id
			}
		}
	}
	action.run = func(ctx context.Context, action *junoAction) (string, error) {
		if call.action.path == "/contacts/{id}" && call.action.method == "PUT" {
			if err := t.keepContactFields(ctx, call); err != nil {
				return "", err
			}
		}
		data, err := t.call(ctx, call.request)
		if err != nil {
			return "", err
		}
		if action.deletes {
			action.link = ""
		}
		if call.action.outside {
			t.readOutsideText()
		}
		return "Done. The panel answered: " + panelAnswer(data), nil
	}
	return action, nil
}

// runPanelAction reads right away, and runs what was checked for everything else.
func (t *junoTurn) runPanelAction(ctx context.Context, args json.RawMessage) (string, error) {
	if t.planned[ai.ToolCallID(ctx)] != nil {
		return t.act(ctx, args)
	}
	call, err := t.panelCall(args)
	if err != nil {
		return "", err
	}
	if !call.action.lookup() {
		return "", usageError("this call was not checked and did not run")
	}
	return t.readPanel(ctx, call)
}

// keepContactFields completes a change of a contact with what it already has: the panel replaces every
// field, and drops the photo when it is not sent back.
func (t *junoTurn) keepContactFields(ctx context.Context, call panelCall) error {
	data, err := t.call(ctx, panelRequest{method: "GET", path: call.request.path})
	if err != nil {
		return err
	}
	var current map[string]any
	if err := json.Unmarshal(data, &current); err != nil {
		return err
	}
	for _, key := range []string{"first_name", "last_name", "email", "phone_number", "phone_number_country_code", "country", "avatar_url"} {
		if _, given := call.request.form[key]; given {
			continue
		}
		if value, ok := current[key].(string); ok {
			call.request.form[key] = value
		}
	}
	return nil
}

// targetName reads what an action is about, so the agent does not have to trust an ID.
func (t *junoTurn) targetName(ctx context.Context, call panelCall) string {
	path := call.request.path
	if id := call.values["id"]; id != "" && strings.HasPrefix(call.action.path, "/viajud/processos/{id}") {
		path = "/viajud/processos/" + id
	}
	if call.conversation.UUID != "" {
		return contactLabel(call.conversation) + " (#" + call.conversation.ReferenceNumber + ")"
	}
	if len(call.values) == 0 {
		return t.caseNames(ctx, call.body)
	}
	if _, _, ok := matchPanelAction("GET", path); !ok {
		if call.action.area != "tags" {
			return ""
		}
		return t.listedName(ctx, call)
	}
	data, err := t.call(ctx, panelRequest{method: "GET", path: path})
	if err != nil {
		return ""
	}
	return nameIn(data)
}

// caseNames returns the court cases listed in a body, by number.
func (t *junoTurn) caseNames(ctx context.Context, body any) string {
	fields, _ := body.(map[string]any)
	var ids []string
	add := func(v any) {
		if n, ok := v.(float64); ok && n > 0 {
			ids = append(ids, strconv.Itoa(int(n)))
		}
	}
	if items, ok := fields["itens"].([]any); ok {
		for _, item := range items {
			if m, ok := item.(map[string]any); ok {
				add(m["id"])
			}
		}
	} else if list, ok := fields["ids"].([]any); ok {
		for _, id := range list {
			add(id)
		}
	} else if _, ok := fields["chave"]; ok {
		add(fields["id"])
	}
	var names []string
	for _, id := range ids[:min(len(ids), 10)] {
		if data, err := t.call(ctx, panelRequest{method: "GET", path: "/viajud/processos/" + id}); err == nil {
			names = append(names, cmp.Or(nameIn(data), id))
		}
	}
	if len(ids) > 10 {
		names = append(names, "+"+strconv.Itoa(len(ids)-10))
	}
	return strings.Join(names, ", ")
}

// listedName finds the name of something the panel only returns in a list.
func (t *junoTurn) listedName(ctx context.Context, call panelCall) string {
	data, err := t.call(ctx, panelRequest{method: "GET", path: call.request.path[:strings.LastIndex(call.request.path, "/")]})
	if err != nil {
		return ""
	}
	var list []struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	}
	_ = json.Unmarshal(data, &list)
	for _, item := range list {
		if strconv.Itoa(item.ID) == call.values["id"] {
			return item.Name
		}
	}
	return ""
}

func nameIn(data json.RawMessage) string {
	var fields map[string]any
	if json.Unmarshal(data, &fields) != nil {
		return ""
	}
	text := func(key string) string {
		s, _ := fields[key].(string)
		return strings.TrimSpace(s)
	}
	person := strings.TrimSpace(text("first_name") + " " + text("last_name"))
	return stringutil.TruncateRunes(cmp.Or(text("name"), text("title"), person, text("numero"), text("subject"), text("question")), 200)
}

// bodyFields lists what a call sends, for the agent to read.
func (t *junoTurn) bodyFields(body any) []jmodels.ApprovalField {
	fields, ok := body.(map[string]any)
	if !ok {
		if body == nil {
			return nil
		}
		return []jmodels.ApprovalField{{Label: t.fieldLabel("content"), Value: stringutil.TruncateRunes(compactJSON(mustJSON(body)), 1000)}}
	}
	var out []jmodels.ApprovalField
	for _, key := range slices.Sorted(maps.Keys(fields)) {
		if slices.Contains(generatedFields, key) {
			continue
		}
		value := ""
		switch v := fields[key].(type) {
		case nil:
			continue
		case string:
			value = v
			if strings.HasPrefix(strings.TrimSpace(v), "<") {
				value = stringutil.HTML2Text(v)
			}
		case bool:
			value = t.app.i18n.T(map[bool]string{true: "juno.value.yes", false: "juno.value.no"}[v])
		default:
			value = compactJSON(mustJSON(v))
		}
		if value = strings.TrimSpace(value); value != "" {
			out = append(out, jmodels.ApprovalField{Label: t.fieldLabel(key), Value: stringutil.TruncateRunes(value, 1000)})
		}
	}
	return out
}
