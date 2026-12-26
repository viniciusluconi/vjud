import mitt from 'mitt'

import type { ConversationMarks } from '@/api/types/atendimento'
import type { JunoMessage } from '@/api/types/juno'

// What the server says by itself, from the WebSocket to the screens. The names are the server's
// (internal/ws/models), and so are the bodies.
export type ServerEvents = {
  new_message: Record<string, unknown>
  message_update: Record<string, unknown>
  new_conversation: Record<string, unknown>
  conversation_update: Record<string, unknown>
  conversation_read: Record<string, unknown>
  conversation_pin: Record<string, unknown>
  conversation_marks: ConversationMarks
  conversation_deleted: { uuid: string }
  contact_update: Record<string, unknown>
  typing: { conversation_uuid: string; is_typing: boolean }
  new_notification: Record<string, unknown>
  agent_availability_update: { agent_id: number; availability_status: string }
  ai_thread_message: Record<string, unknown>
  ai_thread_message_update: Record<string, unknown>
  juno_message: JunoMessage
  juno_text: { uuid: string; html: string }
  juno_deleted: { ids: number[] }
  viajud_processos: { ids: number[] }
  viajud_listas: { sistemas: string[] }
  viajud_novas: { sistema: string; nome: string; quantidade: number }
}

/** What the connection itself does: `reconnected` asks the open screens for what they missed. */
export type ConnectionEvents = { reconnected: undefined }

export const events = mitt<ServerEvents & ConnectionEvents>()
