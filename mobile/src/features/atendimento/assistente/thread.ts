import { differenceInCalendarDays, isSameDay } from 'date-fns'

import type { AIThreadMessage, ISODate, UUID } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { clockTime, formatDay } from '@/lib/dates'
import type { ColorName } from '@/theme'

// The conversation between an AI assistant and the team: what each message is, the buttons under it and the
// lines saying what became of it. The rules are the web's (features/aiThread/aiThread.js).

export interface ThreadQuote {
  uuid: UUID
  from: 'ai' | 'agent'
  author?: string
  user_id?: number | null
  text: string
}

/** What the server keeps about a message, by its kind. */
export interface ThreadMeta {
  preview?: string
  /** registro, execucao, decisao, urgente or nao_receber_mensagens. */
  note_kind?: string
  contact?: { name?: string; phone?: string }
  lines?: { label: string; text: string }[]
  quote?: string
  text?: string
  todo?: string[]
  suggestion?: { texto: string; detalhes?: string[] }[]
  subject?: string
  draft?: string
  parts?: string[]
  reason?: string
  guidance?: { by?: string; text: string }[]
  window_note?: 'closed' | 'linked'
  reply_to?: ThreadQuote
  decided_by?: string
  decided_at?: ISODate
  applied_at?: ISODate
  result?: string
  result_text?: string
}

export const metaOf = (message: AIThreadMessage) => (message.meta ?? {}) as ThreadMeta

export const isMine = (message: AIThreadMessage, me: number | undefined) =>
  message.author === 'agent' && message.author_id === me

/** isAwaiting tells what waits for the team now: a request to decide or a message to confirm. */
export const isAwaiting = (message: AIThreadMessage) =>
  message.author === 'ai' &&
  message.status === 'pending' &&
  (message.kind === 'request' || message.kind === 'confirm')

// ---------------------------------------------------------------- the label over a message

const NOTE_KINDS: Record<string, TextKey> = {
  registro: 'aiThread.kind.record',
  execucao: 'aiThread.kind.execute',
  decisao: 'aiThread.kind.decide',
  urgente: 'aiThread.kind.urgent',
  nao_receber_mensagens: 'aiThread.kind.optOut'
}

const KINDS: Partial<Record<AIThreadMessage['kind'], TextKey>> = {
  confirm: 'aiThread.kind.confirm',
  schedule: 'aiThread.kind.schedule',
  lesson: 'aiThread.kind.lesson'
}

/** kindLabel names an assistant's message; empty when it only talks. */
export function kindLabel(message: AIThreadMessage): string {
  if (message.author !== 'ai') return ''
  const key = KINDS[message.kind] ?? NOTE_KINDS[metaOf(message).note_kind ?? '']
  return key ? t(key) : ''
}

export function kindColor(message: AIThreadMessage): ColorName {
  if (metaOf(message).note_kind === 'urgente') return 'destructive'
  return message.kind === 'lesson' ? 'success' : 'primary'
}

// ---------------------------------------------------------------- buttons

export type ThreadAction =
  'accept' | 'reject' | 'resolve' | 'send' | 'skip' | 'cancel' | 'forget' | 'restore'

/** The buttons that move things forward; cancelling and forgetting stay quiet. */
export const isMainAction = (action: ThreadAction) =>
  action === 'accept' || action === 'send' || action === 'resolve'

/** actionsOf gives the buttons under a message, the main one first. */
export function actionsOf(message: AIThreadMessage): ThreadAction[] {
  if (message.author !== 'ai') return []
  const { kind, status } = message
  if (kind === 'request' && status === 'pending')
    return metaOf(message).suggestion?.length ? ['accept', 'reject'] : ['resolve']
  if (kind === 'confirm' && status === 'pending') return ['send', 'skip']
  if (kind === 'schedule' && (status === 'scheduled' || status === 'preparing')) return ['cancel']
  if (kind === 'lesson' && status === 'active') return ['forget']
  if (kind === 'lesson' && status === 'forgotten') return ['restore']
  return []
}

// ---------------------------------------------------------------- what became of it

export interface OutcomeLine {
  text: string
  tone: 'done' | 'waiting' | 'muted' | 'warning'
}

const RESULTS: Record<string, TextKey> = {
  sent: 'conversation.aiSuggestion.resultSent',
  silent: 'conversation.aiSuggestion.resultSilent',
  failed: 'conversation.aiSuggestion.resultFailed',
  window_closed: 'conversation.aiSuggestion.resultWindowClosed',
  superseded: 'conversation.aiSuggestion.resultSuperseded',
  not_with_ai: 'aiThread.result.notWithAI'
}

// When there was nothing to send, the reason repeats what the line before it already says.
const NOT_NEEDED_LEAD = /^(não precisa mais enviar|não foi preciso enviar):\s*/i

/** sentence turns the server's fragment ("a conversa mudou") into a sentence. */
export function sentence(text: string | undefined): string {
  const trimmed = (text ?? '').trim()
  if (!trimmed) return ''
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  return /[.!?…]$/.test(capital) ? capital : `${capital}.`
}

/** outcomeOf gives the lines under a message that say what became of it. */
export function outcomeOf(message: AIThreadMessage): OutcomeLine[] {
  if (message.author !== 'ai') return []
  const meta = metaOf(message)
  const line = (key: TextKey, tone: OutcomeLine['tone'], at?: ISODate | null): OutcomeLine => ({
    text: t(key, {
      name: meta.decided_by || '—',
      at: whenText(at === undefined ? meta.decided_at : at)
    }).replace(/\s·\s*$/, ''),
    tone
  })
  const extra = (text = meta.result_text): OutcomeLine[] =>
    text ? [{ text: sentence(text), tone: 'muted' }] : []
  const notNeeded = () => [
    line('aiThread.outcome.notNeeded', 'muted'),
    ...extra(meta.result_text?.replace(NOT_NEEDED_LEAD, ''))
  ]

  switch (`${message.kind}/${message.status}`) {
    case 'request/accepted':
      return [line('aiThread.outcome.accepted', 'done'), ...applied(message, meta)]
    case 'request/answered':
      return [line('aiThread.outcome.answered', 'done'), ...applied(message, meta)]
    case 'request/rejected':
      return [line('aiThread.outcome.rejected', 'muted')]
    case 'request/handled':
      return [line('aiThread.outcome.handled', 'done')]
    case 'request/expired':
      return [line('aiThread.outcome.expired', 'muted'), ...extra()]

    case 'confirm/pending':
      if (meta.window_note === 'closed') return [line('aiThread.outcome.windowClosed', 'warning')]
      if (meta.window_note === 'linked') return [line('aiThread.outcome.viaLinkedDevice', 'muted')]
      return []
    case 'confirm/revising':
      return [line('aiThread.outcome.revising', 'waiting'), ...extra()]
    case 'confirm/revised':
      return meta.result === 'not_needed'
        ? notNeeded()
        : [line('aiThread.outcome.revised', 'muted')]
    case 'confirm/sending':
      return [line('aiThread.outcome.sending', 'waiting')]
    case 'confirm/sent':
      return [line('aiThread.outcome.sent', 'done'), ...extra()]
    case 'confirm/skipped':
      return [line('aiThread.outcome.skipped', 'muted')]
    case 'confirm/failed':
      return [line('aiThread.outcome.failed', 'warning'), ...extra()]
    case 'confirm/expired':
      return [line('aiThread.outcome.notSent', 'muted'), ...extra()]

    case 'schedule/scheduled':
      return [line('aiThread.outcome.scheduled', 'waiting', message.due_at)]
    case 'schedule/preparing':
      return [line('aiThread.outcome.preparing', 'waiting')]
    case 'schedule/asked':
      return [line('aiThread.outcome.asked', 'waiting')]
    case 'schedule/done':
      return meta.result === 'not_needed'
        ? notNeeded()
        : [
            line('aiThread.outcome.scheduleDone', meta.result === 'sent' ? 'done' : 'muted'),
            ...extra()
          ]
    case 'schedule/cancelled':
      return [line('aiThread.outcome.cancelled', 'muted')]
    case 'schedule/failed':
      return [line('aiThread.outcome.scheduleFailed', 'warning'), ...extra()]

    case 'lesson/forgotten':
      return meta.decided_by
        ? [line('aiThread.outcome.forgotten', 'muted')]
        : [line('aiThread.outcome.replaced', 'muted'), ...extra()]
  }
  return []
}

/** What the assistant did after the team decided on a request. */
function applied(message: AIThreadMessage, meta: ThreadMeta): OutcomeLine[] {
  if (!meta.applied_at) return [{ text: t('conversation.aiSuggestion.working'), tone: 'waiting' }]
  // After an answer the assistant followed the team's words, not its own suggestion.
  const key =
    message.status === 'answered' && meta.result === 'sent'
      ? 'aiThread.result.sentAnswer'
      : RESULTS[meta.result ?? '']
  return key ? [{ text: t(key), tone: meta.result === 'sent' ? 'done' : 'muted' }] : []
}

// ---------------------------------------------------------------- texts

/** whenText is "hoje às 14:05", "amanhã às 10:00" or "qui., 24/12 às 10:00"; empty without a date. */
export function whenText(value: ISODate | null | undefined, now = new Date()): string {
  if (!value) return ''
  const time = clockTime(value)
  const days = differenceInCalendarDays(new Date(value), now)
  if (days === 0) return t('aiThread.when.today', { time })
  if (days === 1) return t('aiThread.when.tomorrow', { time })
  if (days === -1) return t('aiThread.when.yesterday', { time })
  // "qui., 24/12": the short names of date-fns are not that short.
  const date = `${formatDay(value, 'EEEE').slice(0, 3)}., ${formatDay(value, 'dd/MM')}`
  return t('aiThread.when.other', { date, time })
}

/** quoteText is a message on one line: in the list of conversations, in a quote and in what is pending. */
export const quoteText = (message: AIThreadMessage | null | undefined) =>
  metaOf(message ?? ({} as AIThreadMessage)).preview ||
  (message?.content ?? '').replace(/\s+/g, ' ').trim()

/** quoteOf is what a reply to a message shows of it. */
export const quoteOf = (message: AIThreadMessage, assistant: string): ThreadQuote => ({
  uuid: message.uuid,
  from: message.author,
  author: message.author === 'ai' ? assistant : message.author_name,
  user_id: message.author_id,
  text: quoteText(message)
})

/** contactText names the client a message is about. */
export function contactText(message: AIThreadMessage): string {
  const { contact } = metaOf(message)
  if (message.author !== 'ai') return ''
  return [contact?.name, contact?.phone].filter(Boolean).join(' · ')
}

// The assistant explains, in the server's words, how to answer it with a mouse.
export const forTouch = (text: string) =>
  text.replace(/clique com o botão direito (?:no|neste) balão/gi, 'toque e segure o balão')

// ---------------------------------------------------------------- the thread

/** mergeThread joins messages in order, without repeating one and without going back to an older copy. */
export function mergeThread(known: AIThreadMessage[], news: AIThreadMessage[]): AIThreadMessage[] {
  const byUuid = new Map(known.map((message) => [message.uuid, message]))
  for (const message of news) {
    const before = byUuid.get(message.uuid)
    if (before && Date.parse(before.updated_at) > Date.parse(message.updated_at)) continue
    byUuid.set(message.uuid, message)
  }
  return [...byUuid.values()].sort((a, b) => a.id - b.id)
}

export interface ThreadRow {
  message: AIThreadMessage
  /** It is the first of its day. */
  day: boolean
  /** It is the first the person had not read when the thread was opened. */
  unread: boolean
  /** It is the first of a run by the same author, which gets the bubble's tail. */
  first: boolean
}

/** rowsOf lays the messages out, oldest first. */
export function rowsOf(messages: AIThreadMessage[], unreadFrom: number | null): ThreadRow[] {
  let shown = false
  return messages.map((message, index) => {
    const before = messages[index - 1]
    const day = !before || !isSameDay(new Date(before.created_at), new Date(message.created_at))
    const unread = !shown && unreadFrom !== null && message.id >= unreadFrom
    if (unread) shown = true
    const sameAuthor =
      before?.author === message.author && (before?.author_id ?? 0) === (message.author_id ?? 0)
    return { message, day, unread, first: day || unread || !sameAuthor }
  })
}
