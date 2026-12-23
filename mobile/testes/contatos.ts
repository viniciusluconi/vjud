import type { ContactFull, Conversation } from '@/api/types/atendimento'
import { conversationRow } from './conversas'

export const CONTACT_ID = 6

/** contactRecord makes up a contact with every field filled, as the server gives it. */
export const contactRecord = (change: Partial<ContactFull> = {}): ContactFull => ({
  id: CONTACT_ID,
  created_at: '2026-12-10T12:00:00Z',
  updated_at: '2026-12-10T12:00:00Z',
  type: 'contact',
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: 'marcos@example.com',
  phone_number: '11900000101',
  phone_number_country_code: 'BR',
  country: 'BR',
  avatar_url: '/uploads/foto-de-agora',
  availability_status: 'offline',
  custom_attributes: {},
  enabled: true,
  last_active_at: null,
  last_login_at: null,
  external_user_id: null,
  channel_identities: [{ channel: 'whatsapp', identifier: '5511900000101' }],
  meta: null,
  roles: null,
  permissions: null,
  teams: null,
  ...change
})

/** conversationOf makes up an open conversation of that contact. */
export function conversationOf(uuid: string, change: Partial<Conversation> = {}): Conversation {
  const {
    unread_message_count: _,
    mentioned_message_uuid: __,
    pinned: ___,
    ...row
  } = conversationRow(uuid)
  return {
    ...row,
    contact_id: CONTACT_ID,
    inbox_id: 1,
    inbox_mail: '',
    inbox_reply_to: '',
    inbox_aliases: [],
    status_id: 1,
    status_category: 'Open',
    custom_attributes: {},
    meta: {},
    contact: contactRecord(),
    closed_at: null,
    snoozed_until: null,
    contact_last_seen_at: null,
    last_inbound_at: null,
    contact_last_inbound_at: null,
    sla_policy_name: null,
    csat_rating: null,
    csat_feedback: null,
    csat_responded_at: null,
    previous_conversations: [],
    ...change
  }
}

/** fieldsOf reads a form as the server does: the text of each field, or the name of its file. */
export const fieldsOf = (form: string | undefined): Record<string, string> =>
  Object.fromEntries(
    [
      ...(form ?? '').matchAll(
        /name="([^"]+)"(?:; filename="([^"]+)"\r\nContent-Type: [^\r]+)?\r\n\r\n([\s\S]*?)\r\n--/g
      )
    ].map(([, name, file, value]) => [name, file ?? value])
  )
