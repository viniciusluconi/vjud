package main

import (
	"strings"

	agentmodels "github.com/abhinavxd/libredesk/internal/aiagent/models"
	automodels "github.com/abhinavxd/libredesk/internal/automation/models"
	bhmodels "github.com/abhinavxd/libredesk/internal/business_hours/models"
	clmodels "github.com/abhinavxd/libredesk/internal/context_link/models"
	camodels "github.com/abhinavxd/libredesk/internal/custom_attribute/models"
	"github.com/abhinavxd/libredesk/internal/helpcenter"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	macromodels "github.com/abhinavxd/libredesk/internal/macro/models"
	rmodels "github.com/abhinavxd/libredesk/internal/role/models"
	setmodels "github.com/abhinavxd/libredesk/internal/setting/models"
	slamodels "github.com/abhinavxd/libredesk/internal/sla/models"
	"github.com/abhinavxd/libredesk/internal/tag"
	teammodels "github.com/abhinavxd/libredesk/internal/team/models"
	tmplmodels "github.com/abhinavxd/libredesk/internal/template/models"
	vmodels "github.com/abhinavxd/libredesk/internal/view/models"
	wmodels "github.com/abhinavxd/libredesk/internal/webhook/models"
)

// Notes that repeat in the catalogue.
const (
	replacesAll  = "Replaces every field: read it first and send all of them back with the change."
	copyExisting = "Read an existing one first and follow its shape."
	paged        = "page, page_size (up to 100)"
	flips        = "Switches it on or off: read its current state first."
)

// tagLook tells how the color and the icon of a tag are written.
var tagLook = "color is #rrggbb and icon is one of " + strings.Join(tag.Icons, ", ") + "; empty for the app's own."

// The bodies the handlers read into a struct of their own, or into a form.
type (
	junoContactForm struct {
		FirstName   string `json:"first_name"`
		LastName    string `json:"last_name"`
		Email       string `json:"email"`
		Phone       string `json:"phone_number"`
		PhoneOf     string `json:"phone_number_country_code"`
		CountryCode string `json:"country"`
	}
	junoStatusBody struct {
		Status string `json:"status"`
	}
	junoCollectionBody struct {
		CollectionID int `json:"collection_id"`
	}
	junoTextBody struct {
		Text string `json:"texto"`
	}
	junoIDsBody struct {
		IDs []int64 `json:"ids"`
	}
	junoSystemsBody struct {
		Systems []string `json:"sistemas"`
		All     bool     `json:"todas"`
	}
	junoProcessBody struct {
		IDs      []int64 `json:"ids"`
		Mode     string  `json:"modo"`
		Guidance string  `json:"orientacao"`
	}
	junoCaseBody struct {
		Number string `json:"numero"`
		System string `json:"sistema"`
	}
	junoAdjustBody struct {
		Adjustment string `json:"adendo"`
		Recollect  bool   `json:"recoletar"`
		SaveRule   bool   `json:"salvar_regra"`
	}
	junoRuleBody struct {
		Text   string `json:"texto"`
		Active bool   `json:"ativo"`
	}
)

// panelActions is what Juno can do in the panel besides its own tools. Passwords, keys, certificates and the
// sign-in settings stay out: they are for the agent's own hands.
var panelActions = []panelAction{
	{area: "conversations", method: "GET", path: "/conversations/{conversation}", does: "everything about one conversation: contact, custom attributes, SLA deadlines, CSAT.", outside: true},
	{area: "conversations", method: "GET", path: "/conversations/{conversation}/participants", does: "the agents who took part."},
	{area: "conversations", method: "GET", path: "/conversations/{conversation}/page-visits", does: "the pages the visitor of the site chat opened.", outside: true},
	{area: "conversations", method: "GET", path: "/conversations/all", does: "the conversations the agent may read, newest first, with how many messages of each are unread.", query: paged + ", unread (true: only those with something unread)", outside: true},
	{area: "conversations", method: "GET", path: "/conversations/sidebar-counts", does: "how many conversations are in each list of the agent."},
	{area: "conversations", method: "DELETE", path: "/conversations/{conversation}", does: "deletes a conversation with its messages, for everyone."},
	{area: "conversations", method: "PUT", path: "/conversations/{conversation}/custom-attributes", does: "sets the conversation's custom attributes, by key.", body: map[string]any{}, note: "Send only the ones that change; null clears one."},
	{area: "conversations", method: "POST", path: "/conversations/{conversation}/draft", does: "leaves a draft in the reply box for the agent to review.", body: draftReq{}, note: "type: reply or private_note. content is HTML. meta is {}."},
	{area: "conversations", method: "POST", path: "/conversations/{conversation}/macros/{id}/apply", does: "runs the actions of a macro. Its message is not sent: use send_message.", body: []automodels.RuleAction{}, note: "Send the macro's own actions, from GET /macros/{id}."},
	{area: "conversations", method: "GET", path: "/priorities", does: "the priorities a conversation can have."},

	{area: "contacts", method: "GET", path: "/contacts", does: "every contact.", query: paged + ", order_by, order"},
	{area: "contacts", method: "GET", path: "/contacts/{id}", does: "one contact, with custom attributes."},
	{area: "contacts", method: "POST", path: "/contacts", does: "creates a contact.", body: junoContactForm{}, form: "fields", note: "first_name and an e-mail or a phone are required. phone_number has no country code: phone_number_country_code is the country in two letters, such as BR."},
	{area: "contacts", method: "PUT", path: "/contacts/{id}", does: "changes a contact.", body: junoContactForm{}, form: "fields", note: "Send only what changes; an empty string clears a field."},
	{area: "contacts", method: "PUT", path: "/conversations/{conversation}/contacts/custom-attributes", does: "sets custom attributes of the contact of a conversation, by key.", body: map[string]any{}},
	{area: "contacts", method: "PUT", path: "/contacts/{id}/block", does: "blocks (enabled false) or unblocks (enabled true) a contact.", body: blockContactReq{}},
	{area: "contacts", method: "DELETE", path: "/contacts/{id}", does: "deletes a contact, with the conversations and messages."},
	{area: "contacts", method: "GET", path: "/contacts/{id}/notes", does: "the team's notes about a contact."},
	{area: "contacts", method: "POST", path: "/contacts/{id}/notes", does: "adds a note about a contact.", body: createContactNoteReq{}, note: "note is HTML."},
	{area: "contacts", method: "DELETE", path: "/contacts/{id}/notes/{note_id}", does: "deletes a note about a contact."},

	{area: "tags", method: "GET", path: "/tags", does: "the tags.", query: "q, " + paged},
	{area: "tags", method: "POST", path: "/tags", does: "creates a tag. " + tagLook, body: tagReq{}},
	{area: "tags", method: "PUT", path: "/tags/{id}", does: "changes the name, color or icon of a tag; the name is always sent. " + tagLook, body: tagReq{}},
	{area: "tags", method: "DELETE", path: "/tags/{id}", does: "deletes a tag and takes it off every conversation."},

	{area: "macros", method: "GET", path: "/macros", does: "the macros: ready messages with actions."},
	{area: "macros", method: "GET", path: "/macros/{id}", does: "one macro."},
	{area: "macros", method: "POST", path: "/macros", does: "creates a macro.", body: macromodels.Macro{}, note: "message_content is HTML. actions is a list of {type, value: [string]}, with the action types of the automations. visibility: all, team (with team_id) or user (with user_id). visible_when: replying, starting_conversation, adding_private_note."},
	{area: "macros", method: "PUT", path: "/macros/{id}", does: "changes a macro.", body: macromodels.Macro{}, note: replacesAll},
	{area: "macros", method: "DELETE", path: "/macros/{id}", does: "deletes a macro."},

	{area: "views", method: "GET", path: "/views/me", does: "the agent's saved lists of conversations."},
	{area: "views", method: "POST", path: "/views/me", does: "creates a list of the agent's.", body: vmodels.View{}, note: "visibility is user. " + copyExisting + ` filters example: [{"model":"conversations","field":"priority_id","operator":"equals","value":"1"}].`},
	{area: "views", method: "PUT", path: "/views/me/{id}", does: "changes a list of the agent's.", body: vmodels.View{}, note: replacesAll},
	{area: "views", method: "DELETE", path: "/views/me/{id}", does: "deletes a list of the agent's."},
	{area: "views", method: "GET", path: "/shared-views", does: "the lists shared with the team."},
	{area: "views", method: "GET", path: "/shared-views/{id}", does: "one shared list."},
	{area: "views", method: "POST", path: "/shared-views", does: "creates a shared list.", body: vmodels.View{}, note: "visibility: all, or team with team_id. " + copyExisting},
	{area: "views", method: "PUT", path: "/shared-views/{id}", does: "changes a shared list.", body: vmodels.View{}, note: replacesAll},
	{area: "views", method: "DELETE", path: "/shared-views/{id}", does: "deletes a shared list."},

	{area: "agents", method: "GET", path: "/agents", does: "the team's agents."},
	{area: "agents", method: "GET", path: "/agents/{id}", does: "one agent, with teams, roles and permissions."},
	{area: "agents", method: "GET", path: "/agents/me", does: "the agent you are helping."},
	{area: "agents", method: "PUT", path: "/agents/me/availability", does: "sets the availability of the agent you are helping.", body: availabilityRequest{}, note: "status: online or away_manual."},
	{area: "agents", method: "POST", path: "/agents", does: "creates an agent, who sets the password from the welcome e-mail.", body: agentReq{}, note: "teams and roles are names. Never set new_password."},
	{area: "agents", method: "PUT", path: "/agents/{id}", does: "changes an agent, or disables one with enabled false.", body: agentReq{}, note: replacesAll + " teams and roles are names. Never set new_password."},
	{area: "agents", method: "DELETE", path: "/agents/{id}", does: "deletes an agent."},

	{area: "teams", method: "GET", path: "/teams", does: "the teams."},
	{area: "teams", method: "GET", path: "/teams/{id}", does: "one team."},
	{area: "teams", method: "POST", path: "/teams", does: "creates a team.", body: teammodels.Team{}, note: "conversation_assignment_type: Manual or Round robin. timezone such as America/Sao_Paulo. emoji is required."},
	{area: "teams", method: "PUT", path: "/teams/{id}", does: "changes a team.", body: teammodels.Team{}, note: replacesAll},
	{area: "teams", method: "DELETE", path: "/teams/{id}", does: "deletes a team."},

	{area: "roles", method: "GET", path: "/roles", does: "the roles, with their permissions."},
	{area: "roles", method: "GET", path: "/roles/{id}", does: "one role."},
	{area: "roles", method: "POST", path: "/roles", does: "creates a role.", body: rmodels.Role{}, note: "Permission names come from the existing roles."},
	{area: "roles", method: "PUT", path: "/roles/{id}", does: "changes a role.", body: rmodels.Role{}, note: replacesAll},
	{area: "roles", method: "DELETE", path: "/roles/{id}", does: "deletes a role."},

	{area: "inboxes", method: "GET", path: "/inboxes", does: "the inboxes. New ones are added by the agent under “Administração”, since they need passwords or a QR code."},
	{area: "inboxes", method: "GET", path: "/inboxes/{id}", does: "one inbox. Its passwords come masked."},
	{area: "inboxes", method: "PUT", path: "/inboxes/{id}", does: "changes an inbox.", body: imodels.Inbox{}, note: replacesAll + " Masked passwords go back as they came."},
	{area: "inboxes", method: "PUT", path: "/inboxes/{id}/toggle", does: "enables or disables an inbox.", note: flips},
	{area: "inboxes", method: "DELETE", path: "/inboxes/{id}", does: "deletes an inbox."},
	{area: "inboxes", method: "GET", path: "/inboxes/{id}/campaign-stats", does: "results of the messages the site chat starts.", query: "from, to"},
	{area: "inboxes", method: "GET", path: "/inboxes/{id}/whatsapp-linked-device", does: "state of the phone linked by QR code."},

	{area: "whatsapp_templates", method: "GET", path: "/whatsapp/templates", does: "the message templates of a WhatsApp inbox, in every state.", query: "inbox_id (required)"},
	{area: "whatsapp_templates", method: "GET", path: "/whatsapp/templates/{id}", does: "one template."},
	{area: "whatsapp_templates", method: "POST", path: "/whatsapp/templates", does: "creates a template and sends it to Meta for review.", body: whatsAppTemplateReq{}, note: `name: lowercase letters, digits and underscores. category: UTILITY or MARKETING. language such as pt_BR. Variables are {{1}}, {{2}}…, and sample_values needs an example of each. ` + copyExisting},
	{area: "whatsapp_templates", method: "PUT", path: "/whatsapp/templates/{id}", does: "changes a template, which goes back to Meta for review.", body: whatsAppTemplateReq{}, note: replacesAll},
	{area: "whatsapp_templates", method: "DELETE", path: "/whatsapp/templates/{id}", does: "deletes a template, here and at Meta."},
	{area: "whatsapp_templates", method: "POST", path: "/whatsapp/templates/sync", does: "brings the templates and their review state from Meta.", query: "inbox_id (required)", slow: true},

	{area: "automations", method: "GET", path: "/automations/rules", does: "the automation rules of a kind.", query: "type (required): new_conversation, conversation_update or time_trigger"},
	{area: "automations", method: "GET", path: "/automations/rules/{id}", does: "one rule."},
	{area: "automations", method: "POST", path: "/automations/rules", does: "creates a rule.", body: automodels.RuleRecord{}, note: copyExisting + ` rules is [{"group_operator":"OR","groups":[{"logical_op":"AND","rules":[{"field":"subject","field_type":"conversation","operator":"contains","value":"text","case_sensitive_match":false}]},{"logical_op":"AND","rules":[]}],"actions":[{"type":"assign_team","value":["1"]}]}]. Fields: subject, content, priority, assigned_user, assigned_team, inbox, hours_since_created, hours_since_first_reply, hours_since_last_reply, contact_email. Operators: contains, not contains, equals, not equals, set, not set, greater than, less than, starts with. Actions: assign_team, assign_user, set_priority, send_private_note, send_reply, set_sla, add_tags, set_tags, remove_tags, send_csat, notify, trigger_webhook. Events, for conversation_update: conversation.user.assigned, conversation.team.assigned, conversation.priority.change, conversation.message.outgoing, conversation.message.incoming.`},
	{area: "automations", method: "PUT", path: "/automations/rules/{id}", does: "changes a rule.", body: automodels.RuleRecord{}, note: replacesAll},
	{area: "automations", method: "PUT", path: "/automations/rules/{id}/toggle", does: "enables or disables a rule.", note: flips},
	{area: "automations", method: "PUT", path: "/automations/rules/weights", does: "sets the order rules run in.", body: map[string]int{}, note: "From rule ID to position."},
	{area: "automations", method: "PUT", path: "/automations/rules/execution-mode", does: "sets whether every matching rule of a new conversation runs, or only the first.", body: updateAutomationRuleExecutionModeReq{}, note: "mode: all or first_match."},
	{area: "automations", method: "DELETE", path: "/automations/rules/{id}", does: "deletes a rule."},

	{area: "sla", method: "GET", path: "/sla", does: "the service deadlines."},
	{area: "sla", method: "GET", path: "/sla/{id}", does: "one of them."},
	{area: "sla", method: "POST", path: "/sla", does: "creates one.", body: slamodels.SLAPolicy{}, note: "Times are durations such as 30m or 4h."},
	{area: "sla", method: "PUT", path: "/sla/{id}", does: "changes one.", body: slamodels.SLAPolicy{}, note: replacesAll},
	{area: "sla", method: "DELETE", path: "/sla/{id}", does: "deletes one."},

	{area: "business_hours", method: "GET", path: "/business-hours", does: "the business hours."},
	{area: "business_hours", method: "GET", path: "/business-hours/{id}", does: "one of them."},
	{area: "business_hours", method: "POST", path: "/business-hours", does: "creates business hours.", body: bhmodels.BusinessHours{}, note: `hours is {"Monday":{"open":"09:00","close":"18:00"}, …}; holidays is [{"name":"","date":"2026-12-25"}].`},
	{area: "business_hours", method: "PUT", path: "/business-hours/{id}", does: "changes business hours.", body: bhmodels.BusinessHours{}, note: replacesAll},
	{area: "business_hours", method: "DELETE", path: "/business-hours/{id}", does: "deletes business hours."},

	{area: "email_templates", method: "GET", path: "/templates", does: "the e-mail templates.", query: "type (required): email_outgoing or email_notification"},
	{area: "email_templates", method: "GET", path: "/templates/{id}", does: "one e-mail template."},
	{area: "email_templates", method: "POST", path: "/templates", does: "creates an e-mail template.", body: tmplmodels.Template{}, note: copyExisting},
	{area: "email_templates", method: "PUT", path: "/templates/{id}", does: "changes an e-mail template.", body: tmplmodels.Template{}, note: replacesAll},
	{area: "email_templates", method: "DELETE", path: "/templates/{id}", does: "deletes an e-mail template."},

	{area: "custom_attributes", method: "GET", path: "/custom-attributes", does: "the custom fields of contacts or conversations.", query: "applies_to: contact or conversation"},
	{area: "custom_attributes", method: "POST", path: "/custom-attributes", does: "creates a custom field.", body: camodels.CustomAttribute{}, note: "applies_to: contact or conversation. data_type: text, number, checkbox, date, link or list (with values)."},
	{area: "custom_attributes", method: "PUT", path: "/custom-attributes/{id}", does: "changes a custom field.", body: camodels.CustomAttribute{}, note: replacesAll},
	{area: "custom_attributes", method: "DELETE", path: "/custom-attributes/{id}", does: "deletes a custom field."},

	{area: "reports", method: "GET", path: "/reports/overview/counts", does: "conversations and agents right now: open, waiting, unassigned, online."},
	{area: "reports", method: "GET", path: "/reports/overview/charts", does: "conversations created per day and by agent.", query: "days"},
	{area: "reports", method: "GET", path: "/reports/overview/sla", does: "deadlines met and missed, and response times.", query: "days"},
	{area: "reports", method: "GET", path: "/reports/overview/csat", does: "customer satisfaction.", query: "days"},
	{area: "reports", method: "GET", path: "/reports/overview/messages", does: "messages received and sent per day.", query: "days"},
	{area: "reports", method: "GET", path: "/reports/overview/tags", does: "conversations by tag.", query: "days"},
	{area: "reports", method: "GET", path: "/activity-logs", does: "who did what in the panel.", query: paged},

	{area: "help_center", method: "GET", path: "/help-centers", does: "the help centers."},
	{area: "help_center", method: "GET", path: "/help-centers/{id}", does: "one help center."},
	{area: "help_center", method: "GET", path: "/help-centers/{id}/tree", does: "its collections and articles.", query: "locale"},
	{area: "help_center", method: "GET", path: "/help-centers/{id}/insights", does: "what people search and read in it.", outside: true},
	{area: "help_center", method: "POST", path: "/help-centers", does: "creates a help center.", body: helpcenter.HelpCenterRequest{}, note: copyExisting},
	{area: "help_center", method: "PUT", path: "/help-centers/{id}", does: "changes a help center.", body: helpcenter.HelpCenterRequest{}, note: replacesAll},
	{area: "help_center", method: "PUT", path: "/help-centers/{id}/toggle", does: "puts a help center on or off the air.", note: flips},
	{area: "help_center", method: "DELETE", path: "/help-centers/{id}", does: "deletes a help center with its articles."},
	{area: "help_center", method: "GET", path: "/help-centers/{hc_id}/collections", does: "the collections of a help center."},
	{area: "help_center", method: "POST", path: "/help-centers/{hc_id}/collections", does: "creates a collection.", body: helpcenter.CollectionRequest{}},
	{area: "help_center", method: "PUT", path: "/help-centers/{hc_id}/collections/{id}", does: "changes a collection.", body: helpcenter.CollectionRequest{}, note: replacesAll},
	{area: "help_center", method: "PUT", path: "/collections/{id}/toggle", does: "publishes or hides a collection.", note: flips},
	{area: "help_center", method: "DELETE", path: "/help-centers/{hc_id}/collections/{id}", does: "deletes a collection with its articles."},
	{area: "help_center", method: "GET", path: "/collections/{col_id}/articles/{id}", does: "one article."},
	{area: "help_center", method: "POST", path: "/collections/{col_id}/articles", does: "creates an article.", body: helpcenter.ArticleRequest{}, note: "content is HTML. status: draft or published. ai_enabled lets the assistants answer from it."},
	{area: "help_center", method: "PUT", path: "/articles/{id}", does: "changes an article.", body: helpcenter.ArticleRequest{}, note: replacesAll},
	{area: "help_center", method: "PUT", path: "/articles/{id}/status", does: "publishes an article or makes it a draft.", body: junoStatusBody{}, note: "status: draft or published."},
	{area: "help_center", method: "PUT", path: "/articles/{id}/collection", does: "moves an article to another collection.", body: junoCollectionBody{}},
	{area: "help_center", method: "DELETE", path: "/collections/{col_id}/articles/{id}", does: "deletes an article."},

	{area: "ai", method: "GET", path: "/ai/assistants", does: "the assistants that answer customers by themselves."},
	{area: "ai", method: "GET", path: "/ai/assistants/{id}", does: "one assistant, with its instructions."},
	{area: "ai", method: "GET", path: "/ai/assistants/{id}/stats", does: "how an assistant has been doing.", query: "range"},
	{area: "ai", method: "POST", path: "/ai/assistants", does: "creates an assistant.", body: agentmodels.Assistant{}, form: "data", note: copyExisting},
	{area: "ai", method: "PUT", path: "/ai/assistants/{id}", does: "changes an assistant, or switches it off with enabled false.", body: agentmodels.Assistant{}, form: "data", note: replacesAll},
	{area: "ai", method: "DELETE", path: "/ai/assistants/{id}", does: "deletes an assistant."},
	{area: "ai", method: "GET", path: "/ai/snippets", does: "the texts the assistants answer from."},
	{area: "ai", method: "POST", path: "/ai/snippets", does: "adds a text for the assistants to answer from.", body: snippetReq{}},
	{area: "ai", method: "PUT", path: "/ai/snippets/{id}", does: "changes one of those texts.", body: snippetReq{}, note: replacesAll},
	{area: "ai", method: "DELETE", path: "/ai/snippets/{id}", does: "deletes one of those texts."},
	{area: "ai", method: "GET", path: "/ai/faq-suggestions", does: "questions and answers learned from conversations, waiting for approval.", query: "status", outside: true},
	{area: "ai", method: "POST", path: "/ai/faq-suggestions/{id}/approve", does: "approves one, as written or corrected.", body: faqApproveReq{}},
	{area: "ai", method: "POST", path: "/ai/faq-suggestions/{id}/reject", does: "rejects one."},
	{area: "ai", method: "GET", path: "/ai/faq-learning", does: "whether the assistants learn from conversations."},
	{area: "ai", method: "PUT", path: "/ai/faq-learning", does: "switches that learning.", body: faqLearningReq{}},
	{area: "ai", method: "GET", path: "/ai/prompts", does: "the writing commands of the reply box."},
	{area: "ai", method: "POST", path: "/ai/prompts", does: "creates a writing command.", body: promptReq{}},
	{area: "ai", method: "PUT", path: "/ai/prompts/{id}", does: "changes a writing command.", body: promptReq{}, note: replacesAll},
	{area: "ai", method: "DELETE", path: "/ai/prompts/{id}", does: "deletes a writing command."},
	{area: "ai", method: "GET", path: "/ai/tools", does: "the outside tools the assistants can use. The agent adds them under “Administração”, since they take keys."},
	{area: "ai", method: "DELETE", path: "/ai/tools/{id}", does: "deletes an outside tool."},

	{area: "integrations", method: "GET", path: "/webhooks", does: "the webhooks."},
	{area: "integrations", method: "GET", path: "/webhooks/{id}", does: "one webhook. Its secret comes masked."},
	{area: "integrations", method: "POST", path: "/webhooks", does: "creates a webhook.", body: wmodels.Webhook{}, note: "events: conversation.created, conversation.tags_changed, conversation.assigned, conversation.unassigned, message.created, message.updated."},
	{area: "integrations", method: "PUT", path: "/webhooks/{id}", does: "changes a webhook.", body: wmodels.Webhook{}, note: replacesAll + " A masked secret goes back as it came."},
	{area: "integrations", method: "PUT", path: "/webhooks/{id}/toggle", does: "enables or disables a webhook.", note: flips},
	{area: "integrations", method: "POST", path: "/webhooks/{id}/test", does: "sends a test event to a webhook."},
	{area: "integrations", method: "DELETE", path: "/webhooks/{id}", does: "deletes a webhook."},
	{area: "integrations", method: "GET", path: "/context-links", does: "the links to other systems shown beside a conversation."},
	{area: "integrations", method: "GET", path: "/context-links/{id}", does: "one of those links. Its secret comes masked."},
	{area: "integrations", method: "POST", path: "/context-links", does: "creates one.", body: clmodels.ContextLink{}, note: copyExisting},
	{area: "integrations", method: "PUT", path: "/context-links/{id}", does: "changes one.", body: clmodels.ContextLink{}, note: replacesAll + " A masked secret goes back as it came."},
	{area: "integrations", method: "PUT", path: "/context-links/{id}/toggle", does: "enables or disables one.", note: flips},
	{area: "integrations", method: "DELETE", path: "/context-links/{id}", does: "deletes one."},

	{area: "settings", method: "GET", path: "/settings/general", does: "the panel's general settings."},
	{area: "settings", method: "PUT", path: "/settings/general", does: "changes the general settings.", body: setmodels.General{}, note: replacesAll},

	{area: "notifications", method: "GET", path: "/notifications", does: "the agent's notifications.", query: "limit, offset", outside: true},
	{area: "notifications", method: "PUT", path: "/notifications/read-all", does: "marks them all as read."},
	{area: "notifications", method: "DELETE", path: "/notifications", does: "deletes them all."},

	// ViaJud: the court cases. Bodies and answers are in Portuguese; see docs/viajud.md.
	{area: "viajud", method: "GET", path: "/viajud/estado", does: "the court systems and whether the robot is working."},
	{area: "viajud", method: "GET", path: "/viajud/inicio", does: "summary: new notices, deadlines, what is being processed.", outside: true},
	{area: "viajud", method: "GET", path: "/viajud/fila", does: "the court notices waiting, with deadlines.", query: "sistema", outside: true},
	{area: "viajud", method: "GET", path: "/viajud/processos", does: "finds cases by number, party or client.", query: "q, filtro, pagina"},
	{area: "viajud", method: "GET", path: "/viajud/processos/{id}", does: "one case: parties, deadlines, analysis, documents, drafted filing. Read a document with open_file. Its page is /viajud/processos/{id}.", outside: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/cadastrar", does: "adds a case by its number.", body: junoCaseBody{}},
	{area: "viajud", method: "POST", path: "/viajud/listas/atualizar", does: "has the robot read the notices again at the courts.", body: junoSystemsBody{}},
	{area: "viajud", method: "POST", path: "/viajud/processar", does: "has cases collected, analysed or a filing drafted.", body: junoProcessBody{}, note: "modo: gerar (draft the filing), coletar (collect the documents) or analisar (only the analysis)."},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/orientacao", does: "sets the guidance for the filing of a case.", body: junoTextBody{}},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/ajustar", does: "has a drafted filing changed.", body: junoAdjustBody{}, note: "adendo is what to change. salvar_regra keeps it for the next cases."},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/assumir", does: "makes the agent responsible for a case.", body: map[string]any{}},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/liberar", does: "leaves a case without anyone responsible.", body: map[string]any{}},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/cancelar", does: "stops what is being processed for a case."},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/regra", does: "keeps a drafting rule learned from a case.", body: junoTextBody{}},
	{area: "viajud", method: "GET", path: "/viajud/regras", does: "the drafting rules."},
	{area: "viajud", method: "POST", path: "/viajud/regras", does: "adds drafting rules.", body: junoTextBody{}},
	{area: "viajud", method: "PUT", path: "/viajud/regras/{id}", does: "changes a drafting rule, or switches it off with ativo false.", body: junoRuleBody{}},
	{area: "viajud", method: "DELETE", path: "/viajud/regras/{id}", does: "deletes a drafting rule."},
	{area: "viajud", method: "GET", path: "/viajud/calculo/opcoes", does: "what the legal calculator can calculate, and the fields it takes."},
	{area: "viajud", method: "POST", path: "/viajud/calculo", does: "calculates, without saving anything.", body: map[string]any{}, note: "The fields come from GET /viajud/calculo/opcoes.", reads: true},
	{area: "viajud", method: "GET", path: "/viajud/indices", does: "the monthly values of an index.", query: "serie"},
	{area: "viajud", method: "POST", path: "/viajud/indices/atualizar", does: "brings the indexes up to date.", slow: true},
	{area: "viajud", method: "POST", path: "/viajud/protocolos/projudi/previa", does: "checks what a Projudi filing needs. Files nothing.", body: junoIDsBody{}, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/protocolos/projudi/catalogo", does: "the document kinds Projudi takes for a case, with the token, signature and version the filing needs. Files nothing.", body: map[string]int{}, note: `Body: {"id": case ID}.`, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/protocolos/projudi", does: "FILES at Projudi.", body: map[string]any{}, note: `Body: {"itens":[{"id","versao","assinatura","tipo","catalogo_token","urgente":false,"anexos":[]}],"digital":true}, with the values of catalogo and previa.`, filing: true, slow: true},
	{area: "viajud", method: "POST", path: "/viajud/protocolos/eproc/previa", does: "checks what an eproc filing needs. Files nothing.", body: junoIDsBody{}, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/eproc/opcoes", does: "the events, deadlines and document kinds eproc takes for a case. Files nothing.", body: map[string]any{}, note: `Body: {"versao","assinatura","evento"}, from the previa.`, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/eproc/protocolar", does: "FILES at eproc.", body: map[string]any{}, form: "pedido", note: "The fields come from the previa and opcoes.", filing: true, slow: true},
	{area: "viajud", method: "POST", path: "/viajud/renuncias/projudi/previa", does: "checks a waiver of deadline at Projudi. Waives nothing.", body: map[string]any{}, note: `Body: {"id","chave"}.`, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/renuncias/projudi", does: "WAIVES a deadline at Projudi.", body: map[string]any{}, note: `Body: {"id","chave","versao","assinatura","confirmar":true,"confirmar_pendencia_cliente"}, from the previa.`, filing: true, slow: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/eproc/renuncia/previa", does: "checks a waiver of deadline at eproc. Waives nothing.", body: map[string]any{}, slow: true, reads: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/eproc/renunciar", does: "WAIVES a deadline at eproc.", body: map[string]any{}, note: `Body: {"versao","assinatura","confirmar":true,"confirmar_pendencia_cliente","retirar"}, from the previa.`, filing: true, slow: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/protocolos/{registro}/conferir", does: "records what happened to a filing left in doubt.", body: map[string]any{}, note: `Body: {"confirmacao": text} or {"sem_movimento": true}.`, filing: true},
	{area: "viajud", method: "POST", path: "/viajud/processos/{id}/renuncias/{registro}/conferir", does: "records what happened to a waiver left in doubt.", body: map[string]any{}, note: `Body: {"confirmacao": text} or {"sem_movimento": true}.`, filing: true},
	{area: "viajud", method: "GET", path: "/viajud/config", does: "the options of the court robot."},
	{area: "viajud", method: "PUT", path: "/viajud/config", does: "changes them.", body: map[string]any{}, note: copyExisting},
	{area: "viajud", method: "GET", path: "/viajud/ia/uso", does: "how much AI the cases used.", query: "dias"},
}
