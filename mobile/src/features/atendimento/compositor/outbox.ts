import { create } from 'zustand'

import type { UploadFile } from '@/api/multipart'
import type { ReplyRef } from '@/api/types/atendimento'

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
  files: (UploadFile & { width?: number; height?: number })[]
  replyTo?: ReplyRef
  createdAt: string
  /** `uncertain`: the connection dropped after it left. It is never sent again by itself. */
  state: 'sending' | 'failed' | 'uncertain'
  /** Why it was refused, in the server's words. */
  error?: string
}

interface Outbox {
  messages: OutgoingMessage[]
}

export const useOutbox = create<Outbox>(() => ({ messages: [] }))

/** retryOutgoing sends again a message the server refused, when the person asks. */
export async function retryOutgoing(_echoId: string) {
  // To be written.
}

/** discardOutgoing forgets a message that was not sent. */
export const discardOutgoing = (echoId: string) =>
  useOutbox.setState(({ messages }) => ({
    messages: messages.filter((message) => message.echoId !== echoId)
  }))
