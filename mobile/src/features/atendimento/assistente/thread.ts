import { isSameDay } from 'date-fns'

import type { AIThreadMessage, ISODate } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'
import {
  formatWhen,
  kindLabelKey,
  kindTone,
  quoteText,
  threadMeta,
  threadOutcome,
  type ThreadAction,
  type ThreadQuote
} from '@/shared/atendimento'
import type { TextColor } from '@/theme'

// The conversation between an AI assistant and the team: its texts and how it is laid out. What each message is, its
// buttons and what became of it are the web's rules.

export const isMine = (message: AIThreadMessage, me: number | undefined) =>
  message.author === 'agent' && message.author_id === me

/** The buttons that move things forward; cancelling and forgetting stay quiet. */
export const isMainAction = (action: ThreadAction) =>
  action === 'accept' || action === 'send' || action === 'resolve'

// ---------------------------------------------------------------- texts

/** kindLabel names an assistant's message; empty when it only talks. */
export function kindLabel(message: AIThreadMessage): string {
  const key = kindLabelKey(message)
  return key && t(key)
}

const KIND_COLORS = {
  destructive: 'destructive',
  success: 'successText',
  primary: 'primaryText'
} as const
/** kindColor is what the kind of a message is written in. */
export const kindColor = (message: AIThreadMessage): TextColor => KIND_COLORS[kindTone(message)]

/** whenText is "hoje às 14:05", "amanhã às 10:00" or "qui., 24/12 às 10:00"; empty without a date. */
export const whenText = (value: ISODate | null | undefined, today: Date) =>
  formatWhen(value, { now: today, locale: 'pt-BR', t: tAny })

/** outcomeOf gives the lines under a message that say what became of it. */
export const outcomeOf = (message: AIThreadMessage, today: Date) =>
  threadOutcome(message)
    .map((line) => ({
      tone: line.tone,
      text: line.key
        ? t(line.key, { ...line.params, at: whenText(line.params?.at, today) }).replace(
            /\s·\s*$/,
            ''
          )
        : line.text
    }))
    // The assistant may not have said why.
    .filter(({ text }) => text)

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
  const { contact } = threadMeta(message)
  if (message.author !== 'ai') return ''
  return [contact?.name, contact?.phone].filter(Boolean).join(' · ')
}

// The assistant explains, in the server's words, how to answer it with a mouse.
export const forTouch = (text: string) =>
  text.replace(/clique com o botão direito (?:no|neste) balão/gi, 'toque e segure o balão')

// ---------------------------------------------------------------- the thread

/** What a list has to know of each message. */
export type Listed = Pick<AIThreadMessage, 'uuid' | 'created_at'>

export interface ThreadRow<M extends Listed = AIThreadMessage> {
  key: string
  message: M
  /** It is the first of its day. */
  day: boolean
  /** It is the first the person had not read when the thread was opened. */
  unread: boolean
  /** The first of a run by the same author, and the last, which gets the bubble's tail. */
  first: boolean
  last: boolean
}

/** layOut says where the days and the runs of each author begin, of messages that come oldest first. */
export function layOut<M extends Listed>(
  messages: M[],
  isSameAuthor: (one: M, other: M) => boolean,
  unreadFrom = -1
): ThreadRow<M>[] {
  const rows = messages.map((message, index) => {
    const before = messages[index - 1]
    const day = !before || !isSameDay(new Date(before.created_at), new Date(message.created_at))
    const unread = index === unreadFrom
    const first = day || unread || !isSameAuthor(before, message)
    return { key: message.uuid, message, day, unread, first }
  })
  return rows.map((row, index) => ({ ...row, last: rows[index + 1]?.first ?? true }))
}

/** rowsOf lays the messages out, oldest first. */
export const rowsOf = (messages: AIThreadMessage[], unreadFrom: number | null) =>
  layOut(
    messages,
    (one, other) => one.author === other.author && (one.author_id ?? 0) === (other.author_id ?? 0),
    unreadFrom === null ? -1 : messages.findIndex(({ id }) => id >= unreadFrom)
  )
