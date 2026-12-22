import type { Conversation, Message } from '@/api/types/atendimento'

// Fictitious messages for the tests of the thread.

export const CONVERSATION = 'c0000000-0000-4000-8000-000000000001'
export const ME = {
  id: 7,
  first_name: 'Helena',
  last_name: 'Duarte',
  email: 'helena@exemplo.invalid',
  avatar_url: null,
  availability_status: 'online' as const,
  roles: ['Agent'],
  teams: [],
  permissions: ['messages:read', 'messages:write', 'messages:write_private']
}

let sequence = 0

/** message makes a message of the contact; what is given takes the place of its fields. */
export function message(fields: Partial<Message> = {}): Message {
  const id = fields.id ?? ++sequence
  const at = new Date(Date.UTC(2026, 11, 22, 12, id)).toISOString()
  return {
    id,
    uuid: `m${id}`,
    created_at: at,
    updated_at: fields.created_at ?? at,
    type: 'incoming',
    status: 'received',
    conversation_id: 1,
    conversation_uuid: CONVERSATION,
    content: `Mensagem ${id}`,
    text_content: `Mensagem ${id}`,
    content_type: 'text',
    private: false,
    sender_id: 50,
    sender_type: 'contact',
    meta: {},
    attachments: [],
    author: {
      id: 50,
      first_name: 'Marcos',
      last_name: 'Antunes',
      email: null,
      avatar_url: null,
      availability_status: '',
      type: 'contact',
      last_active_at: null
    },
    wa_linked: true,
    ...fields
  }
}

/** answer makes a message of the office, of the signed-in person unless told otherwise. */
export const answer = (fields: Partial<Message> = {}): Message =>
  message({
    type: 'outgoing',
    status: 'sent',
    sender_type: 'agent',
    content_type: 'html',
    sender_id: ME.id,
    author: {
      id: ME.id,
      first_name: ME.first_name,
      last_name: ME.last_name,
      email: ME.email,
      avatar_url: null,
      availability_status: 'online',
      type: 'agent',
      last_active_at: null
    },
    ...fields
  })

export const attachment = (fields: Partial<Message['attachments'][number]> = {}) => ({
  name: 'foto.jpg',
  size: 1000,
  content: null,
  content_id: '',
  content_type: 'image/jpeg',
  disposition: 'attachment' as const,
  uuid: 'a0000000-0000-4000-8000-000000000001',
  url: 'https://vjud.exemplo.invalid/uploads/a?sig=1',
  thumbnail_url: '',
  ...fields
})

export const conversation = (fields: Partial<Conversation> = {}) =>
  ({
    id: 1,
    uuid: CONVERSATION,
    inbox_channel: 'whatsapp',
    reference_number: '105',
    contact_id: 50,
    contact: {
      id: 50,
      first_name: 'Marcos',
      last_name: 'Antunes',
      email: 'marcos@exemplo.invalid',
      phone_number: '11900000101',
      phone_number_country_code: 'BR',
      avatar_url: null
    },
    assigned_user_id: 7,
    contact_last_inbound_at: new Date().toISOString(),
    contact_last_seen_at: null,
    ...fields
  }) as Conversation
