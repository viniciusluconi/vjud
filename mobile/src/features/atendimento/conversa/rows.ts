import { isSameDay } from 'date-fns'

import type { CurrentAgent } from '@/api/types/account'
import type { Message } from '@/api/types/atendimento'
import type { OutgoingMessage } from '../compositor/outbox'

// The thread as a list of rows. The list is inverted, so the first row is the last message, at the bottom of the
// screen.

export type Row =
  | {
      key: string
      kind: 'message'
      message: Message
      /** The first of a run, which names its author, and the last, which has the tail. */
      first: boolean
      last: boolean
      outgoing?: OutgoingMessage
    }
  | { key: string; kind: 'activity'; message: Message }
  | { key: string; kind: 'day'; date: string }
  | { key: string; kind: 'unread'; unread: Unread }

/** What was not read when the conversation was opened. */
export interface Unread {
  /** The first message of them. */
  uuid: string
  count: number
  /** The server stopped counting: there may be more. */
  many: boolean
}

type Author = Pick<CurrentAgent, 'id' | 'first_name' | 'last_name' | 'email' | 'avatar_url'>

/** outgoingAsMessage draws what is on its way out as the message it will be. */
function outgoingAsMessage(outgoing: OutgoingMessage, me: Author): Message {
  const { echoId, createdAt, replyTo } = outgoing
  return {
    id: 0,
    uuid: echoId,
    created_at: createdAt,
    updated_at: createdAt,
    type: 'outgoing',
    status: outgoing.state === 'sending' ? 'pending' : 'failed',
    conversation_id: 0,
    conversation_uuid: outgoing.conversation,
    content: outgoing.html,
    text_content: outgoing.text,
    content_type: 'html',
    private: outgoing.private,
    sender_id: me.id,
    sender_type: 'agent',
    meta: { echo_id: echoId, ...(replyTo ? { reply_to: replyTo } : {}) },
    attachments: outgoing.files.map((file) => ({
      name: file.name,
      size: file.size ?? 0,
      content: null,
      content_id: '',
      content_type: file.type,
      disposition: 'attachment',
      uuid: '',
      url: file.uri,
      thumbnail_url: ''
    })),
    author: {
      id: me.id,
      first_name: me.first_name,
      last_name: me.last_name,
      email: me.email,
      avatar_url: me.avatar_url,
      availability_status: '',
      type: 'agent',
      last_active_at: null
    }
  }
}

const sameDay = (a: Message, b: Message) =>
  isSameDay(new Date(a.created_at), new Date(b.created_at))

/** follows: whether a bubble goes on with the run of the one before it. */
function follows(before: Message | undefined, message: Message) {
  return (
    before !== undefined &&
    before.type !== 'activity' &&
    message.type !== 'activity' &&
    before.type === message.type &&
    before.private === message.private &&
    before.status !== 'failed' &&
    message.status !== 'failed' &&
    before.sender_id === message.sender_id &&
    sameDay(before, message)
  )
}

/** buildRows puts days, runs and what was not read among the messages, the newest first. */
export function buildRows(
  messages: Message[],
  outgoing: OutgoingMessage[],
  { me, unread }: { me: Author; unread: Unread | null }
): Row[] {
  const arrived = new Set(messages.map((message) => message.meta.echo_id).filter(Boolean))
  const waiting = outgoing
    .filter((item) => !arrived.has(item.echoId))
    .map((item) => ({ item, message: outgoingAsMessage(item, me) }))
    .reverse()
  const outgoingOf = new Map(waiting.map(({ item, message }) => [message.uuid, item]))
  // A private message that is not of the office is never drawn.
  const drawn = messages.filter((message) => !(message.private && message.type === 'incoming'))
  // What is being sent is the last thing said. What was not sent stays where it was said.
  const time = ({ uuid, created_at: at }: Message) =>
    outgoingOf.get(uuid)?.state === 'sending' ? Number.MAX_VALUE : Date.parse(at)
  const all = [...waiting.map(({ message }) => message), ...drawn].sort((a, b) => time(b) - time(a))
  const days = new Set<string>()
  // The line over what was not read parts a run too.
  const starts = all.map(
    (message, index) => message.uuid === unread?.uuid || !follows(all[index + 1], message)
  )

  return all.flatMap((message, index) => {
    const before = all[index + 1]
    const rows: Row[] =
      message.type === 'activity'
        ? [{ key: message.uuid, kind: 'activity', message }]
        : [
            {
              // The bubble stays the same when what was on its way becomes the server's message.
              key: message.meta.echo_id || message.uuid,
              kind: 'message',
              message,
              first: starts[index]!,
              last: starts[index - 1] ?? true,
              outgoing: outgoingOf.get(message.uuid)
            }
          ]
    if (unread?.uuid === message.uuid) rows.push({ key: 'unread', kind: 'unread', unread })
    if (!before || !sameDay(before, message)) {
      const day = new Date(message.created_at).toDateString()
      // On a phone with the wrong time, what is being sent may bring a day that is there already.
      const key = days.has(day) ? `${day} ${message.uuid}` : day
      days.add(day)
      rows.push({ key, kind: 'day', date: message.created_at })
    }
    return rows
  })
}

const COUNT_LIMIT = 100

/**
 * unreadOf finds where the reading stopped. `count` is the list's: how many messages of the contact came after the
 * person's last visit. With more of them than were brought the first one is not known yet, which is undefined, unless
 * `whole` says that there is nothing older.
 */
export function unreadOf(
  messages: Message[],
  count: number,
  whole: boolean
): Unread | null | undefined {
  const received = messages.filter(({ type }) => type === 'incoming').slice(0, count)
  if (received.length < count && !whole) return undefined
  // One that is not of the office's to read is counted, and never drawn.
  const drawn = received.filter((message) => !message.private)
  const first = drawn.at(-1)
  return first ? { uuid: first.uuid, count: drawn.length, many: count >= COUNT_LIMIT } : null
}
