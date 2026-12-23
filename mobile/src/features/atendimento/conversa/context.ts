import { createContext, useContext, type ReactNode } from 'react'

import type { Conversation, ConversationListItem, Message } from '@/api/types/atendimento'
import type { OutgoingMessage } from '../compositor/outbox'
import type { FileLike } from './attachments'

/** What the thread needs to know of its conversation. The list already knows most of it. */
export type OpenConversation = Pick<Conversation, 'uuid' | 'inbox_channel'> & {
  contact: Pick<Conversation['contact'], 'first_name' | 'last_name' | 'avatar_url'>
} & Partial<
    Pick<Conversation, 'contact_id'> & {
      contact_last_seen_at: string | null
      contact_last_inbound_at: string | null
    }
  >

/** openConversation takes what is known, from the conversation itself or from its row in the list. */
export function openConversation(known: Conversation | ConversationListItem): OpenConversation {
  const { uuid, inbox_channel, contact } = known
  if (!('contact_id' in known)) return { uuid, inbox_channel, contact }
  const { contact_id, contact_last_seen_at, contact_last_inbound_at } = known
  return {
    uuid,
    inbox_channel,
    contact,
    contact_id,
    contact_last_seen_at,
    contact_last_inbound_at
  }
}

/** Where a bubble is on the screen. */
export interface Frame {
  x: number
  y: number
  width: number
  height: number
}

/** What comes forward with the menu of a message. */
export interface Lifted {
  uuid: string
  measure: () => Promise<Frame>
  /** The bubble drawn again, which goes where there is room. Without it the one of the thread stays in its place. */
  copy: ReactNode | null
}

/** What a bubble asks of the thread around it. */
export interface ThreadActions {
  /** Goes to a quoted message, however far back it is. */
  showQuoted: (uuid: string) => void
  openFile: (message: Message, file: FileLike) => void
  /** The menu of a message, beside its bubble. */
  openMenu: (message: Message, lifted: Lifted) => void
  openReactions: (message: Message) => void
  /** Chooses who else gets it. */
  forward: (message: Message) => void
  /** What to do about a message that was not sent. */
  openFailure: (message: Message, outgoing?: OutgoingMessage) => void
  reply: (message: Message) => void
}

interface ThreadContextValue {
  conversation: OpenConversation
  actions: ThreadActions
}

export const ThreadContext = createContext<ThreadContextValue | null>(null)

interface RowContextValue {
  /** It was already on the screen: what is large is only brought then. */
  seen: boolean
  /** Called when the person opens more of the message, so that what is over it stays where it is. */
  unfold: () => void
}

/** RowContext is what a message knows of its place in the thread. */
export const RowContext = createContext<RowContextValue>({ seen: true, unfold: () => undefined })

export function useThread() {
  const value = useContext(ThreadContext)
  if (!value) throw new Error('useThread outside a thread')
  return value
}
