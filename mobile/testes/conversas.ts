import type { ConversationListItem, Page } from '@/api/types/atendimento'

/** conversationRow makes up a conversation of a list: read, with nobody taking care of it. */
export const conversationRow = (
  uuid: string,
  change: Partial<ConversationListItem> = {}
): ConversationListItem => ({
  id: 1,
  uuid,
  created_at: '2026-12-01T12:00:00Z',
  updated_at: '2026-12-01T12:00:00Z',
  reference_number: '100',
  waiting_since: null,
  contact: {
    created_at: '2026-12-01T12:00:00Z',
    updated_at: '2026-12-01T12:00:00Z',
    first_name: 'Contato',
    last_name: uuid,
    email: null,
    avatar_url: null
  },
  inbox_channel: 'whatsapp',
  inbox_name: 'WhatsApp do escritório',
  sla_policy_id: null,
  first_reply_at: null,
  last_reply_at: null,
  resolved_at: null,
  last_resolved_at: null,
  subject: null,
  last_message: `Mensagem de ${uuid}`,
  last_message_at: '2026-12-22T12:00:00Z',
  last_message_sender: 'contact',
  last_interaction: null,
  last_interaction_at: null,
  last_interaction_sender: null,
  next_sla_deadline_at: null,
  priority_id: null,
  assigned_user_id: null,
  assigned_team_id: null,
  assignee: null,
  unread_message_count: 0,
  status: 'Open',
  priority: null,
  first_response_deadline_at: null,
  resolution_deadline_at: null,
  applied_sla_id: null,
  next_response_deadline_at: null,
  next_response_met_at: null,
  mentioned_message_uuid: null,
  tags: [],
  pinned: false,
  ...change
})

/** conversationPage is an answer of the server with some of the conversations of a list. */
export const conversationPage = (
  results: ConversationListItem[],
  total = results.length,
  page = 1
): Page<ConversationListItem> => ({
  results,
  total,
  page,
  per_page: 25,
  total_pages: Math.ceil(total / 25)
})
