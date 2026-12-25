import type { ISODate, UUID } from './atendimento'

// The person's own conversation with Juno, as the server gives it (internal/juno/models).

/** In line, being written, waiting for a yes, or ended in one of three ways. */
export type JunoStatus = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped'

export interface JunoFile {
  uuid: UUID
  name: string
  content_type: string
  size: number // bytes
  url: string // signed, expires
  thumbnail_url: string
  created_at: ISODate
  message_uuid?: UUID // only in the list of files
}

/** Something Juno looked up or did for an answer, already in words. */
export interface JunoStep {
  id: string
  tool?: string // absent when Juno only thought aloud
  label: string
  detail?: string
  status: 'running' | 'done' | 'failed' | 'declined'
  action: boolean // it changed or sent something
  conversation_uuid?: UUID
  conversation_number?: string
  url?: string // a page of the panel
  at: ISODate
}

/** What Juno only does once the person says yes. */
export interface JunoApproval {
  id: string
  reason: 'delete' | 'filing' | 'many' | 'outside'
  items: {
    title: string
    text?: string // what goes out, as it will be
    fields?: { label: string; value: string }[]
  }[]
}

export interface JunoQuote {
  uuid: UUID
  role: 'user' | 'assistant'
  text: string
}

export interface JunoMessage {
  id: number
  created_at: ISODate
  updated_at: ISODate
  uuid: UUID
  role: 'user' | 'assistant'
  status: JunoStatus
  content: string // what the person typed, or the answer in Markdown
  html: string // the answer, ready to be drawn
  error: string // why an answer failed
  steps: JunoStep[] | null
  approval: JunoApproval | null
  reaction: string
  feedback: '' | 'good' | 'bad'
  starred: boolean
  reply_to: JunoQuote | null
  attachments: JunoFile[] | null
}

export interface JunoPage {
  messages: JunoMessage[] | null // oldest first
  has_more: boolean
}
