import { create } from 'zustand'

import { api } from '@/api/client'
import { isApiError } from '@/api/errors'
import type { LastMessage, Message } from '@/api/types/atendimento'
import { useSession, type SessionState } from '@/session/store'
import type { RowItem } from './listData'

// How far the last message of each conversation got and what kind of file it has. The lists do not bring it: it is
// asked for after each page and at each new message, and the server's events keep it up to date.

/** The server tells about no more than these at once. */
const MAX_ASKED = 50

interface LastMessages {
  /** The server said that it does not have the route, or that the person may not use it: nothing else is asked. */
  refused: boolean
  known: Record<string, LastMessage | undefined>
}

const NOTHING: LastMessages = { refused: false, known: {} }

const useLastMessages = create<LastMessages>(() => NOTHING)

const isOffered = ({ appInfo, agent }: SessionState) =>
  appInfo?.last_messages === true && agent?.permissions.includes('messages:read') === true

/** useLastMessage gives what is known of the message a row shows, and whether more can be known of it than its text. */
export function useLastMessage({ uuid, last_message_at: at }: RowItem) {
  const offered = useSession(isOffered)
  const refused = useLastMessages((state) => state.refused)
  const message = useLastMessages((state) => state.known[uuid])
  const isIt = message && at && Date.parse(message.created_at) === Date.parse(at)
  return { last: isIt ? message : undefined, supported: offered && !refused }
}

// ---------------------------------------------------------------- asking

const waiting = new Set<string>()
let asking: AbortController | null = null
/** What the events said while the server was being asked: it is newer than the answer. */
let news: MessageChange[] = []

/** askLastMessages reads the last message of these conversations, one request at a time. */
export function askLastMessages(uuids: string[]) {
  uuids.forEach((uuid) => waiting.add(uuid))
  if (!asking) void ask()
}

async function ask() {
  const current = (asking = new AbortController())
  // What is asked for at the same moment goes in one request.
  await Promise.resolve()
  const mayAsk = () => isOffered(useSession.getState()) && !useLastMessages.getState().refused
  while (asking === current && waiting.size && mayAsk()) {
    const uuids = [...waiting].slice(0, MAX_ASKED)
    uuids.forEach((uuid) => waiting.delete(uuid))
    news = []
    try {
      const messages = await api.get<LastMessage[]>('/api/v1/app/last-messages', {
        query: { uuids: uuids.join() },
        signal: current.signal
      })
      if (asking !== current) return
      const read = messages.map((message) => [
        message.conversation_uuid,
        news.reduce(changed, message)
      ])
      useLastMessages.setState(({ known }) => ({
        known: { ...known, ...Object.fromEntries(read) }
      }))
    } catch (error) {
      if (asking !== current) return
      // The next reading of the list asks again.
      waiting.clear()
      if (isApiError(error) && (error.kind === 'notFound' || error.kind === 'forbidden'))
        useLastMessages.setState({ refused: true })
    }
  }
  if (asking === current) asking = null
}

/**
 * watchLastMessages asks for what was waiting once the server says that it has the route, which may be after the first
 * list. It gives back how to stop, leaving nothing for the next person.
 */
export function watchLastMessages() {
  const stop = useSession.subscribe((state, before) => {
    if (waiting.size && isOffered(state) && !isOffered(before)) askLastMessages([])
  })
  return () => {
    stop()
    asking?.abort()
    asking = null
    waiting.clear()
    useLastMessages.setState(NOTHING)
  }
}

// ---------------------------------------------------------------- what changes

/** What the server says about a message that changed: only what is new. */
export type MessageChange = Pick<Message, 'conversation_uuid' | 'uuid'> &
  Partial<Pick<Message, 'status' | 'meta'>>

const changed = (message: LastMessage, { uuid, status, meta }: MessageChange): LastMessage =>
  message.uuid === uuid
    ? {
        ...message,
        status: status ?? message.status,
        provider_status: meta?.provider_status ?? message.provider_status
      }
    : message

function change(conversation: string, update: (message: LastMessage) => LastMessage) {
  const message = useLastMessages.getState().known[conversation]
  if (!message) return
  useLastMessages.setState(({ known }) => ({
    known: { ...known, [conversation]: update(message) }
  }))
}

/** updateLastMessage follows a message on its way: sent, delivered, read or refused. */
export function updateLastMessage(update: MessageChange) {
  if (asking) news.push(update)
  change(update.conversation_uuid, (message) => changed(message, update))
}

/** contactSaw says that who writes from the office's site has read up to this moment. */
export const contactSaw = (conversation: string, at: string) =>
  change(conversation, (message) => ({ ...message, contact_last_seen_at: at }))
