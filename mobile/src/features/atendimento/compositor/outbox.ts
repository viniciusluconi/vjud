import { create } from 'zustand'

import { api } from '@/api/client'
import { errorMessage, isUncertain } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import type { Message, Page, ReplyRef, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { events } from '@/realtime/events'
import { onSignOut } from '@/session'
import { useSession } from '@/session/store'
import { toast } from '@/ui/toast'
import { knownMessages, mergeMessage } from '../conversa/messages'
import { fromHtml } from './text'

// What is on its way from this phone to the server. Each message is asked once. When the connection drops after
// it left, the thread is read again to know whether it arrived; only the person sends it another time.

/** A message that left the composer and is not in the thread yet. */
export interface OutgoingMessage {
  /** Sent as `echo_id`, and what the server's message brings back in `meta.echo_id`. */
  echoId: string
  conversation: string
  /** A private note. */
  private: boolean
  /** What is drawn meanwhile. */
  html: string
  text: string
  /** A file that was in a draft made elsewhere has the server's address in `uri`. */
  files: (UploadFile & { width?: number; height?: number })[]
  replyTo?: ReplyRef
  createdAt: string
  /** `uncertain`: the connection dropped after it left. It is never sent again by itself. */
  state: 'sending' | 'failed' | 'uncertain'
  /** Why it was refused, in the server's words. */
  error?: string
}

/** The body of POST /conversations/{uuid}/messages. */
export interface MessageBody {
  sender_type: 'agent'
  private: boolean
  /** HTML. */
  message: string
  attachments: number[]
  echo_id?: string
  reply_to?: UUID
  mentions?: { id: number; type: 'agent' | 'team' }[]
  to?: string[]
  cc?: string[]
  bcc?: string[]
  send_from?: string
}

export interface Parcel {
  message: Omit<OutgoingMessage, 'state'>
  body: MessageBody
  /** Called once, when it no longer waits: the server has it, or it was given up. */
  onEnd: (accepted: boolean) => void
}

interface Outbox {
  messages: OutgoingMessage[]
}

export const useOutbox = create<Outbox>(() => ({ messages: [] }))

interface Sent extends Parcel {
  /** The connection dropped after it left. */
  doubtful?: boolean
  /** What the thread already had when it left first: none of it is this message. */
  before?: ReadonlySet<string>
}

const parcels = new Map<string, Sent>()
/** The end of the line in each conversation: what is written first arrives first. */
const lines = new Map<UUID, Promise<unknown>>()

const find = (echoId: string) =>
  useOutbox.getState().messages.find((message) => message.echoId === echoId)

const mark = (echoId: string, change: Partial<OutgoingMessage>) =>
  useOutbox.setState(({ messages }) => ({
    messages: messages.map((message) =>
      message.echoId === echoId ? { ...message, ...change } : message
    )
  }))

const messagesPath = (conversation: UUID) => `/api/v1/conversations/${conversation}/messages`

/**
 * deliver sends the parts of a message, one at a time and after what the conversation already had on its way. It
 * ends with the error of the first one that did not go, and the parts from it on are left as not sent.
 */
export function deliver(
  conversation: UUID,
  sent: Parcel[]
): Promise<{ from: number; error?: unknown }> {
  sent.forEach((parcel) => parcels.set(parcel.message.echoId, parcel))
  useOutbox.setState(({ messages }) => ({
    messages: [
      ...messages,
      ...sent.map(({ message }) => ({ ...message, state: 'sending' as const }))
    ]
  }))
  return inLine(conversation, async () => {
    for (const [index, { message }] of sent.entries()) {
      try {
        await post(message.echoId)
      } catch (error) {
        const doubtful = isUncertain(error)
        sent.slice(doubtful ? index + 1 : index).forEach(({ message: { echoId } }) =>
          mark(echoId, {
            state: 'failed',
            error: doubtful ? t('app.composer.waitingPrevious') : errorMessage(error)
          })
        )
        return { from: index, error }
      }
    }
    return { from: sent.length }
  })
}

function inLine<T>(conversation: UUID, work: () => Promise<T>): Promise<T> {
  const turn = (lines.get(conversation) ?? Promise.resolve()).then(work, work)
  lines.set(conversation, turn)
  return turn
}

async function post(echoId: string) {
  const parcel = parcels.get(echoId)
  if (!parcel) return
  mark(echoId, { state: 'sending', error: undefined })
  parcel.before ??= knownMessages(parcel.message.conversation)
  try {
    accept(echoId, await api.post<Message>(messagesPath(parcel.message.conversation), parcel.body))
  } catch (error) {
    if (isUncertain(error)) {
      parcel.doubtful = true
      mark(echoId, { state: 'uncertain' })
      void check(echoId)
    }
    throw error
  }
}

/** accept hands the server's message to the thread, in the place of the one that was going. */
function accept(echoId: string, message: Message) {
  const parcel = parcels.get(echoId)
  if (!parcel) return
  parcels.delete(echoId)
  mergeMessage(parcel.message.conversation, message)
  // Right after the thread has it, so the bubble does not blink.
  setTimeout(() => discardOutgoing(echoId))
  parcel.onEnd(true)
}

const CHECK_AFTER = 1500

/** check reads the thread to know whether a message arrived. Without an answer it stays uncertain. */
async function check(echoId: string, wait = CHECK_AFTER) {
  // The server may still be writing it.
  await new Promise((resolve) => setTimeout(resolve, wait))
  try {
    // Meanwhile the person may have asked for it again.
    if (!(await isThere(echoId)) && find(echoId)?.state === 'uncertain') {
      mark(echoId, { state: 'failed', error: t('app.composer.lost') })
    }
  } catch {
    // Asked again when the connection comes back, or when the person tries to send it.
  }
}

/** isThere looks for a message in the thread, and settles it when it is there. */
async function isThere(echoId: string) {
  const message = find(echoId)
  if (!message) return true
  const { results } = await api.get<Page<Message>>(messagesPath(message.conversation), {
    query: { page: 1, page_size: 30 }
  })
  const before = parcels.get(echoId)?.before
  const found = results.find(
    (item) =>
      item.meta?.echo_id === echoId || (!before?.has(item.uuid) && isSameNote(item, message))
  )
  if (found) accept(echoId, found)
  return Boolean(found)
}

const NOTE_MARGIN = 60_000

/** The server keeps no `echo_id` of a note: the same text, by the same person, at the same time. */
const isSameNote = (item: Message, note: OutgoingMessage) =>
  note.private &&
  item.private &&
  item.sender_id === useSession.getState().agent?.id &&
  Date.parse(item.created_at) > Date.parse(note.createdAt) - NOTE_MARGIN &&
  item.attachments.length === note.files.length &&
  fromHtml(item.content, { rich: true }).text === fromHtml(note.html, { rich: true }).text

/** retryOutgoing sends again what did not go, when the person asks. What may have arrived is looked for first. */
export async function retryOutgoing(echoId: string) {
  const message = find(echoId)
  if (!message || message.state === 'sending') return
  mark(echoId, { state: 'sending' })
  await inLine(message.conversation, async () => {
    const parcel = parcels.get(echoId)
    try {
      if (parcel?.doubtful && (await isThere(echoId))) return
    } catch (error) {
      mark(echoId, { state: 'uncertain' })
      toast.error(error)
      return
    }
    try {
      await post(echoId)
    } catch (error) {
      if (!isUncertain(error)) mark(echoId, { state: 'failed', error: errorMessage(error) })
      toast.error(error)
    }
  })
}

/** discardOutgoing forgets a message that was not sent. */
export function discardOutgoing(echoId: string) {
  parcels.get(echoId)?.onEnd(false)
  parcels.delete(echoId)
  useOutbox.setState(({ messages }) => ({
    messages: messages.filter((message) => message.echoId !== echoId)
  }))
}

// A slow server may have written it after it was looked for: the live connection tells, or what is read when it comes
// back.
function checkDoubtful(messages: OutgoingMessage[]) {
  for (const { echoId, state } of messages) {
    if (state !== 'sending' && parcels.get(echoId)?.doubtful) void check(echoId, 0)
  }
}
events.on('reconnected', () => checkDoubtful(useOutbox.getState().messages))
events.on('new_message', ({ echo_id: echoId }) =>
  checkDoubtful(useOutbox.getState().messages.filter((message) => message.echoId === echoId))
)

onSignOut(() => {
  parcels.clear()
  lines.clear()
  useOutbox.setState({ messages: [] })
})
