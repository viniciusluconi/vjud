import type { JunoMessage } from '@/api/types/juno'

// The conversation with Juno, for the tests: what it answers and what the person asks.

export const answer = (id: number, change: Partial<JunoMessage> = {}): JunoMessage => ({
  id,
  uuid: `m${id}`,
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:00:00Z',
  role: 'assistant',
  status: 'done',
  content: `Resposta ${id}`,
  html: `<p>Resposta ${id}</p>`,
  error: '',
  steps: null,
  approval: null,
  reaction: '',
  feedback: '',
  starred: false,
  reply_to: null,
  attachments: null,
  ...change
})

export const question = (id: number, change: Partial<JunoMessage> = {}): JunoMessage =>
  answer(id, { role: 'user', html: '', content: `Pergunta ${id}`, ...change })
