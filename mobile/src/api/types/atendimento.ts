// Conversations, messages and what surrounds them, as the server sends them. Every type follows the JSON of a
// Go struct; a date is an RFC 3339 text. `null` is really sent, never left out, unless the field has a `?`.

export type Channel = 'email' | 'whatsapp' | 'livechat'

export type UUID = string
export type ISODate = string

export interface Message {
  id: number // absent (undefined) on local pending bubbles
  uuid: UUID
  created_at: ISODate
  updated_at: ISODate
  type: 'incoming' | 'outgoing' | 'activity'
  status: 'pending' | 'sent' | 'failed' | 'received' // incoming = received; note = sent; reply starts pending
  conversation_id: number
  conversation_uuid: UUID
  content: string // HTML or plain text
  text_content: string // plain text of the content (previews, copy, search)
  content_type: 'text' | 'html'
  private: boolean // private note (or activity)
  sender_id: number
  sender_type: 'agent' | 'contact'
  meta: MessageMeta // always an object, may be {}
  attachments: Attachment[] // [] when none
  author: MessageAuthor
  wa_linked?: true // the message has a WhatsApp ID: can be quoted and reacted to
}

export interface MessageAuthor {
  id: number
  first_name: string
  last_name: string
  email: string | null
  avatar_url: string | null // mostly the relative path "/uploads/<uuid>"
  availability_status: string
  type: 'agent' | 'contact' | 'visitor' | 'ai_assistant'
  last_active_at: ISODate | null
}

export interface Attachment {
  name: string
  size: number // bytes
  content: null // never filled in the API
  content_id: string // cid of inline images
  content_type: string // may carry parameters: "audio/ogg; codecs=opus"
  disposition: 'attachment' | 'inline' | ''
  uuid: UUID
  url: string // absolute, signed, expires; its host is the storage's or app.root_url
  thumbnail_url: string // only for image/*; '' otherwise
}

export interface MessageMeta {
  // ---- local correlation
  echo_id?: string // what the client sent; only on replies
  // ---- quote
  reply_to?: ReplyRef // chat replies and notes that quote
  // ---- WhatsApp context
  forwarded?: true
  frequently_forwarded?: true // comes together with forwarded
  wa_unsupported?: true // polls, animated stickers…: WhatsApp did not deliver the content
  wa_media_missing?: MissingMedia
  sent_at?: ISODate // only when it took minutes to get here: when WhatsApp says that it was sent
  wa_business_app?: true // sent from (or synced with) the WhatsApp Business app on a phone
  wa_business_app_source?: string // 'echo' | 'history'
  reactions?: Reaction[]
  // ---- WhatsApp delivery (outgoing)
  provider_status?: 'sent' | 'delivered' | 'read' | 'failed'
  provider_status_updated_at?: ISODate
  provider_sent_at?: ISODate
  provider_delivered_at?: ISODate
  provider_read_at?: ISODate
  provider_failed_at?: ISODate
  provider_failure_reason?: string // in the app language; the messages before 12/2026 keep what Meta wrote
  whatsapp_template_id?: number
  whatsapp_template_params?: Record<string, string>
  whatsapp?: {
    // built by the server when the message leaves
    to_phone: string
    reply_to_wa_message_id?: string
    template_name?: string
    template_language?: string
    template_params?: Record<string, string>
    template_header_type?: string
    template_header_content?: string
    template_body_content?: string
    template_buttons?: TemplateButton[]
    via_linked_device?: true // left through the linked WhatsApp Business device
  }
  // ---- voice messages
  transcript?: string
  transcript_status?: 'pending' | 'done' | 'empty' | 'failed' | 'unsupported'
  // ---- e-mail
  from?: string[]
  to?: string[]
  cc?: string[]
  bcc?: string[]
  subject?: string // incoming e-mail
  inbox_address?: string // incoming: our address that received it
  send_from?: string // outgoing: our address used
  continuity_emailed?: boolean // live chat reply that was also sent by e-mail
  continuity_email?: boolean // copy of the e-mail itself; the server never returns these messages
  // ---- satisfaction survey
  is_csat?: true
  csat_submitted?: boolean
  submitted_rating?: number /*1..5*/
  submitted_feedback?: string
  is_automated?: true // sent by a rule, the survey…
  proactive_sender?: string // live chat campaign
  // ---- changed after it was sent
  deleted_at?: ISODate // a note, or a WhatsApp message its sender deleted; content says so
  edited_at?: ISODate // a WhatsApp message whose sender changed its text
  // ---- private notes
  ai_suggestion?: AISuggestion // note of an AI assistant that asks for a decision
  // ---- AI
  ai_assistant_id?: number // written by an AI assistant
  ai_article_ids?: number[] // help-centre citations already turned into links in content
  ai_thread?: true
  // ---- activity
  activity_type?: string // e.g. participant_added, csat_not_sent (not used by the UI)
}

/** A WhatsApp file that is not saved here, and why. */
export interface MissingMedia {
  type: NonNullable<ReplyRef['media']>
  filename?: string
  size?: number // bytes
  reason: 'too_large' | 'unavailable' | 'pending' // pending: it is asked for again
  notice?: boolean // it came without a caption: the content is the app's own words
  since?: ISODate
}

export interface ReplyRef {
  uuid?: UUID
  source_id?: string
  from?: 'contact' | 'agent' // agent = the business (any agent, the AI or the Business app)
  user_id?: number // agent who wrote it
  author?: string
  text?: string // up to 300 characters
  media?: 'image' | 'video' | 'audio' | 'sticker' | 'document'
  file_name?: string
  missing?: boolean // the quoted message is not in the system
  deleted?: boolean
}
export interface Reaction {
  emoji: string
  from: 'contact' | 'agent'
  user_id?: number
  name?: string
  at: ISODate
}

export interface AISuggestion {
  status: 'pending' | 'accepted' | 'rejected'
  kind?: 'registro' | 'execucao' | 'decisao' | 'urgente' | 'nao_receber_mensagens' | string
  items: { texto: string; detalhes?: string[] }[]
  decided_by?: string
  decided_by_id?: number
  decided_at?: ISODate
  applied_at?: ISODate
  result?: 'sent' | 'silent' | 'failed' | 'window_closed' | 'superseded'
}

export interface Conversation {
  id: number
  uuid: UUID
  created_at: ISODate
  updated_at: ISODate
  contact_id: number
  inbox_id: number
  reference_number: string
  subject: string | null
  inbox_name: string
  inbox_channel: 'whatsapp' | 'email' | 'livechat'
  inbox_mail: string // "Nome <mail@dominio>" for e-mail inboxes
  inbox_reply_to: string
  inbox_aliases: {
    email: string
    verification_status: 'not_verified' | 'pending' | 'verified' | 'failed'
    verified_at?: ISODate
  }[]
  priority: 'Low' | 'Medium' | 'High' | string | null
  priority_id: number | null
  status: string | null
  status_id: number | null
  status_category: string | null // always "Open" in practice
  assigned_user_id: number | null
  assigned_team_id: number | null
  assignee: Assignee | null // the assigned agent or AI assistant
  tags: string[] | null // names
  custom_attributes: Record<string, unknown>
  meta: Record<string, unknown>
  contact: ConversationContact
  // times
  first_reply_at: ISODate | null
  last_reply_at: ISODate | null
  resolved_at: ISODate | null
  last_resolved_at: ISODate | null
  closed_at: ISODate | null
  waiting_since: ISODate | null
  snoozed_until: ISODate | null
  last_message: string | null
  last_message_at: ISODate | null
  last_message_sender: string | null
  last_interaction: string | null
  last_interaction_at: ISODate | null
  last_interaction_sender: string | null
  contact_last_seen_at: ISODate | null // live chat: read ticks
  last_inbound_at: ISODate | null
  contact_last_inbound_at: ISODate | null // newest message of this contact in this inbox: WhatsApp 24h window
  // SLA
  sla_policy_id: number | null
  sla_policy_name: string | null
  applied_sla_id: number | null
  first_response_deadline_at: ISODate | null
  resolution_deadline_at: ISODate | null
  next_response_deadline_at: ISODate | null
  next_response_met_at: ISODate | null
  next_sla_deadline_at: ISODate | null
  // survey
  csat_rating: number | null
  csat_feedback: string | null
  csat_responded_at: ISODate | null
  previous_conversations: PreviousConversation[] // up to 10, newest first, includes this one
}
export interface Assignee {
  id: number
  type: 'agent' | 'ai_assistant'
  first_name: string
  last_name: string
  avatar_url: string | null
  availability_status: string
}
export interface ConversationContact {
  id: number
  created_at: ISODate
  updated_at: ISODate
  first_name: string
  last_name: string
  email: string | null
  type: 'contact' | 'visitor'
  availability_status: string
  avatar_url: string | null
  phone_number: string | null
  phone_number_country_code: string | null // ISO-2, e.g. "BR"
  country: string | null // ISO-2
  custom_attributes: Record<string, unknown>
  enabled: boolean // false = blocked
  last_active_at: ISODate | null
  last_login_at: ISODate | null
  external_user_id: string | null
  channel_identities?: { channel: string; identifier: string }[]
}
export interface PreviousConversation {
  id: number
  uuid: UUID
  created_at: ISODate
  updated_at: ISODate
  subject: string
  contact: { first_name: string; last_name: string; avatar_url: string | null }
  last_message: string | null
  last_message_at: ISODate | null
}
export interface Media {
  // answer of POST /media (internal/media/models)
  id: number
  uuid: UUID
  created_at: ISODate
  updated_at: ISODate
  store: string
  filename: string
  content_type: string
  content_id: string
  model_id: number | null
  model_type: string | null
  disposition: 'attachment' | 'inline' | null
  size: number
  meta: { width?: number; height?: number }
  private: boolean
  url: string
}
export interface Draft {
  id: number
  conversation_id: number
  conversation_uuid: UUID
  user_id: number
  type: 'reply' | 'private_note'
  content: string // HTML
  created_at: ISODate
  updated_at: ISODate
  meta: DraftMeta | null
}
export interface DraftMeta {
  // written by the clients, max 32 KB
  macro_id?: number
  macro_actions?: RuleAction[]
  attachments?: {
    id: number
    uuid: UUID
    url: string
    size: number
    filename: string
    content_type: string
    disposition?: string
  }[]
}
export interface RuleAction {
  type:
    | 'assign_team'
    | 'assign_user'
    | 'set_status'
    | 'set_priority'
    | 'add_tags'
    | 'set_tags'
    | 'remove_tags'
    | string
  value: string[] // ids as text (team, agent, status, priority) or tag names
  display_value: string[] // name of the id; [] for tags
  subject?: string
  message?: string
  recipients?: string[]
}
export interface MacroCompact {
  id: number
  created_at: ISODate
  updated_at: ISODate
  name: string
  actions: RuleAction[]
  visibility: 'all' | 'team' | 'user'
  visible_when: ('replying' | 'starting_conversation' | 'adding_private_note')[]
  has_message_content: boolean
  user_id: string | null
  team_id: string | null // numbers sent as strings
  usage_count: number
}
export type Macro = Omit<MacroCompact, 'has_message_content'> & { message_content: string } // HTML, may hold {{ .Contact.FirstName }}

export interface SharedMedia {
  files: SharedFile[]
  links: SharedLink[]
} // newest first; server caps: 1000 files, links of the last 500 messages with links
export interface SharedFile {
  message_uuid: UUID
  created_at: ISODate
  type: 'incoming' | 'outgoing'
  sender_id: number
  sender_name: string
  attachment: Attachment
}
/** A file or a link of any conversation the person reads: GET /shared-files. */
export type SharedItem = {
  message_uuid: UUID
  conversation_uuid: UUID
  contact_name: string
  created_at: ISODate
  type: 'incoming' | 'outgoing'
  sender_id: number
  sender_name: string
  sender_avatar_url: string
  /** What was written with the file, or the message around the link. */
  text: string
  /** WhatsApp would take an answer that quotes the message now. */
  can_reply: boolean
  reactions?: Reaction[]
} & ({ attachment: Attachment; url?: undefined } | { attachment?: undefined; url: string })
export interface SharedLink {
  message_uuid: UUID
  created_at: ISODate
  type: 'incoming' | 'outgoing'
  sender_id: number
  sender_name: string
  url: string
  text: string
}

export interface ContactFull extends ConversationContact {
  meta: unknown
  roles: string[] | null
  permissions: string[] | null
  teams: unknown
} // GET /contacts/{id} (a "User")
export interface ContactNote {
  id: number
  created_at: ISODate
  updated_at: ISODate
  contact_id: number
  note: string /*HTML*/
  user_id: number
  first_name: string
  last_name: string
  avatar_url: string | null
}
export interface ContactSearchResult {
  id: number
  created_at: ISODate
  first_name: string
  last_name: string
  email: string | null
  phone_number: string | null
  phone_number_country_code: string | null
  external_user_id: string | null
}

export interface AgentCompact {
  id: number
  type: 'agent' | 'ai_assistant'
  first_name: string
  last_name: string
  email: string | null
  enabled: boolean
  avatar_url: string | null
  external_user_id: string | null
  availability_status: 'online' | 'away' | 'away_manual' | 'away_and_reassigning' | 'offline'
  created_at: ISODate
  updated_at: ISODate
}
export interface TeamCompact {
  id: number
  name: string
  emoji: string | null
}
export interface Tag {
  id: number
  name: string
  color?: string // #rrggbb; '' or missing for the app's own
  icon?: string // one of tagLook.ts; '' or missing for the label
  created_at: ISODate
  updated_at: ISODate
}
export interface Priority {
  id: number
  name: string
  created_at: ISODate
} // Low | Medium | High
export interface CustomAttribute {
  id: number
  name: string
  description: string
  applies_to: 'contact' | 'conversation'
  key: string
  data_type: 'text' | 'number' | 'checkbox' | 'date' | 'link' | 'list'
  values: string[]
  regex: string
  regex_hint: string
  created_at: ISODate
  updated_at: ISODate
}
export interface ContextLink {
  id: number
  name: string
  url_template: string
  is_active: boolean
  token_expiry_seconds: number
  created_at: ISODate
  updated_at: ISODate
  secret?: string
}
export interface Inbox {
  id: number
  uuid: UUID
  name: string
  channel: 'email' | 'whatsapp' | 'livechat'
  enabled: boolean
  csat_enabled: boolean
  prompt_tags_on_reply: boolean
  from: string
  aliases: Conversation['inbox_aliases'] /* plus fields not used here */
}

export interface TemplateButton {
  type: string
  text?: string
  url?: string
  phone_number?: string
  example?: string[]
}
export interface WhatsAppTemplate {
  id: number
  created_at: ISODate
  updated_at: ISODate
  inbox_id: number
  meta_template_id: string | null
  name: string
  language: string
  category: string
  status: string // use only APPROVED
  header_type: string | null
  header_content: string | null
  body_content: string
  footer_content: string | null
  buttons: TemplateButton[]
  sample_values: unknown
  rejection_reason: string | null
  component_types: string[]
}
export interface LinkedReady {
  ready: boolean
  allowed: boolean
  code?:
    | 'temporary_ban'
    | 'account_banned'
    | 'reachout_timelock'
    | 'spam_flagged'
    | 'policy_blocked'
    | 'account_locked'
    | 'account_restricted'
    | 'quality_flagged'
    | 'quality_downgraded'
    | 'rate_limited'
    | 'failure_rate'
    | 'undelivered'
    | 'unlinked'
    | 'not_connected'
    | 'awaiting_confirmation'
    | 'hourly_limit'
    | 'daily_limit'
    | 'check_failed'
  kind?: string
  detail?: string
  until?: ISODate
  auto_resume: boolean
}
export interface ForwardTarget {
  uuid: UUID
  last_message: string | null
  last_message_at: ISODate | null
  contact_last_inbound_at: ISODate | null
  inbox_channel: 'whatsapp'
  contact: {
    id: number
    first_name: string
    last_name: string
    avatar_url: string | null
    phone_number: string | null
  }
}
export interface ForwardResult {
  conversation_uuid: UUID
  ok: boolean
  error?: string
}

export interface AIPrompt {
  id: number
  created_at: ISODate
  updated_at: ISODate
  title: string
  key: string
  content?: string
}
export interface ToolApproval {
  run_id: string
  tool_name: string
  tool_display_name: string
  arguments: string /* JSON text */
}
export interface AgentRunResult {
  status: 'completed' | 'approval_required'
  content?: string /* HTML */
  approval?: ToolApproval
}
export interface CopilotMessage {
  role: 'user' | 'assistant' | 'approval'
  content: string
  approval?: ToolApproval
}

// ---------------------------------------------------------------- lists, views, search

export interface Page<T> {
  results: T[]
  total: number
  per_page: number
  total_pages: number
  page: number
}

export interface CursorPage<T> {
  results: T[]
  per_page: number
  has_more: boolean
  next_cursor: string /* '' at the end */
}

export interface ConversationListItem {
  id: number
  created_at: ISODate
  updated_at: ISODate
  uuid: string
  reference_number: string
  waiting_since: ISODate | null
  contact: {
    created_at: ISODate
    updated_at: ISODate
    /** An older server does not say these two. */
    id?: number
    enabled?: boolean
    first_name: string
    last_name: string
    email: string | null
    avatar_url: string | null
  }
  inbox_channel: Channel
  inbox_name: string
  sla_policy_id: number | null
  first_reply_at: ISODate | null
  last_reply_at: ISODate | null
  resolved_at: ISODate | null
  last_resolved_at: ISODate | null
  subject: string | null
  last_message: string | null
  last_message_at: ISODate | null
  last_message_sender: 'agent' | 'contact' | null
  last_interaction: string | null // last public message (no activity, no note)
  last_interaction_at: ISODate | null
  last_interaction_sender: 'agent' | 'contact' | null
  next_sla_deadline_at: ISODate | null
  priority_id: number | null
  assigned_user_id: number | null
  assigned_team_id: number | null
  assignee: Assignee | null // null also when the agent was deleted
  unread_message_count: number // 0..100, only what the contact wrote
  status: string | null // 'Open'
  priority: string | null // 'Low' | 'Medium' | 'High' or a custom name
  first_response_deadline_at: ISODate | null
  resolution_deadline_at: ISODate | null
  applied_sla_id: number | null
  next_response_deadline_at: ISODate | null
  next_response_met_at: ISODate | null
  mentioned_message_uuid: string | null // only from /conversations/mentioned
  tags: string[] // names, sorted
  pinned: boolean // my pin
}

/** What the list shows of a conversation's last message besides its text. Only from /app/last-messages. */
export interface LastMessage {
  conversation_uuid: UUID
  uuid: UUID
  type: Message['type']
  private: boolean
  status: Message['status']
  provider_status:
    NonNullable<MessageMeta['provider_status']> | '' /* how far WhatsApp says it got */
  sender_id: number
  sender_type: Message['sender_type']
  content_type: string /* of its first file; '' without any */
  file_name: string
  files: number
  created_at: ISODate
  contact_last_seen_at: ISODate | null // live chat
}

export type PushedConversation = Omit<
  ConversationListItem,
  'unread_message_count' | 'mentioned_message_uuid' | 'pinned'
>

export interface ConversationReadState {
  conversation_uuid: string
  last_seen_at: ISODate
  read_version: number
  is_unread?: true
}

/** What I marked on a conversation. */
export interface ConversationMarks {
  conversation_uuid: string
  favorite: boolean
  archived: boolean
  muted_until: ISODate | null // the year 9999 for always
}

export interface ConversationPinState {
  conversation_uuid: string
  pinned: boolean
}

export interface Status {
  id: number
  created_at: ISODate
  name: string
  category: 'open' | 'waiting' | 'resolved'
}

export interface SLAPolicy {
  id: number
  created_at: ISODate
  updated_at: ISODate
  name: string
  description: string
  first_response_time: string | null
  next_response_time: string | null
  resolution_time: string | null
  notifications: unknown[]
}

export interface View {
  id: number
  created_at: ISODate
  updated_at: ISODate
  name: string
  filters: Filters // object or legacy array, never a string
  visibility: 'user' | 'all' | 'team'
  user_id?: number
  team_id?: number
}

export type FilterOperator =
  | 'equals'
  | 'not equals'
  | 'set'
  | 'not set'
  | 'contains'
  | 'ilike'
  | 'not contains'
  | 'greater than'
  | 'less than'
  | 'between'
  | 'in'

export interface FilterLeaf {
  model: 'conversations' | 'conversation_statuses' | 'users' | 'inboxes'
  field: string
  operator: FilterOperator
  value?: string
}

export interface FilterGroup {
  logic: 'AND' | 'OR'
  rules: (FilterGroup | FilterLeaf)[]
}

export type Filters = FilterLeaf[] | FilterGroup

export type SearchSort = 'newest' | 'oldest' | 'started_first' | 'started_last' // messages: only the first two

export interface SearchPerson {
  first_name: string | null
  last_name: string | null
  avatar_url: string | null
}

export interface SearchContact {
  first_name: string
  last_name: string | null
  email: string | null
  avatar_url: string | null
}

export interface ConversationResult {
  created_at: ISODate
  uuid: string
  reference_number: string
  subject: string | null
  last_message: string | null
  last_message_at: ISODate | null
  assigned_user_id: number | null
  assigned_team_id: number | null
  assignee: SearchPerson /* all null when there is none */
  team_name: string | null
  status: string | null
  priority: string | null
  inbox_name: string | null
  inbox_channel: Channel | null
  contact: SearchContact
  tags: string[]
}

export interface MessageResult {
  uuid: string
  created_at: ISODate
  type: 'incoming' | 'outgoing'
  private: boolean
  status: Message['status']
  provider_status: LastMessage['provider_status']
  contact_last_seen_at: ISODate | null
  text_content: string
  snippet: string | null
  sender: { first_name: string | null; last_name: string | null }
  conversation_created_at: ISODate
  conversation_uuid: string
  conversation_reference_number: string
  conversation_subject: string | null
  conversation_status: string | null
  assigned_user_id: number | null
  assigned_team_id: number | null
  assignee: SearchPerson
  team_name: string | null
  priority: string | null
  inbox_name: string | null
  inbox_channel: Channel | null
  contact: SearchContact
}

/** Somebody a WhatsApp conversation can begin with. The number is international, unless it has a country. */
export interface WhatsAppContact {
  id: number
  first_name: string
  last_name: string
  avatar_url: string | null
  phone_number: string | null
  phone_number_country_code: string | null
}

/** What WhatsApp says of a number: how it is registered there, without "+", and who has it in the office. */
export interface WhatsAppLookup {
  phone_number: string
  contact: WhatsAppContact | null
}

export interface WhatsAppOpenConversation {
  exists: boolean
  uuid: string /* '' = none or no access */
}

export interface AIThread {
  assistant_id: number
  name: string
  avatar_url: string | null
  unread: number
  pending: number
  last_read_id: number
  last: AIThreadMessage | null
}

export interface AIThreadMessage {
  id: number
  uuid: string
  created_at: ISODate
  updated_at: ISODate
  assistant_id: number
  author: 'ai' | 'agent'
  author_id: number | null
  author_name: string
  conversation_id: number | null
  conversation_uuid: string | null
  kind: 'note' | 'request' | 'confirm' | 'schedule' | 'lesson' | 'message'
  status: string
  due_at: ISODate | null
  content: string
  meta: { preview?: string; [k: string]: unknown }
}
