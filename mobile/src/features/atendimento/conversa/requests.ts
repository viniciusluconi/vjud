import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { AISuggestion, Message, MessageMeta, Reaction } from '@/api/types/atendimento'
import type { CurrentAgent } from '@/api/types/account'
import { fullName } from '@/lib/text'
import { toast } from '@/ui/toast'
import { ownReaction, withOwnReaction } from './messageActions'
import { findMessage, patchMessage, refreshThread } from './messages'

// What the person asks the server to do with a message. Each is asked once; when it is refused the message goes
// back to what it was, and when no answer comes the thread is read again to see what happened.

const path = (message: Message) =>
  `/api/v1/conversations/${message.conversation_uuid}/messages/${message.uuid}`

/** ask makes a request about a message and says why it failed. True when it was done. */
async function ask(message: Message, request: () => Promise<void>, undo?: () => void) {
  try {
    await request()
    return true
  } catch (error) {
    if (isUncertain(error)) void refreshThread(message.conversation_uuid)
    else undo?.()
    toast.error(error)
    return false
  }
}

const patch = (message: Message, fields: Partial<Message>) =>
  patchMessage(message.conversation_uuid, message.uuid, fields)

const metaNow = (message: Message) =>
  findMessage(message.conversation_uuid, message.uuid)?.meta ?? message.meta

/** react shows the reaction at once, or takes it back with an empty one. */
export function react(message: Message, emoji: string, me: CurrentAgent) {
  const show = (own: Reaction | undefined) => {
    const meta = metaNow(message)
    patch(message, { meta: { ...meta, reactions: withOwnReaction(meta.reactions, own) } })
  }
  const before = ownReaction(message)
  const own = { emoji, from: 'agent' as const, user_id: me.id, name: fullName(me) }
  show(emoji ? { ...own, at: new Date().toISOString() } : undefined)
  return ask(
    message,
    () => api.post(`${path(message)}/reaction`, { emoji }),
    () => show(before)
  )
}

/** retry sends again one of the person's messages that did not go. */
export function retry(message: Message) {
  patch(message, { status: 'pending' })
  return ask(
    message,
    () => api.put(`${path(message)}/retry`),
    () => patch(message, { status: 'failed' })
  )
}

/** deleteNote leaves only a line saying that there was a note. */
export const deleteNote = (message: Message) =>
  ask(message, async () => {
    const { content } = await api.delete<{ content: string }>(path(message))
    const meta = { ...metaNow(message), deleted_at: new Date().toISOString() }
    patch(message, { content, text_content: content, meta })
  })

/** decideSuggestion accepts or refuses what an AI assistant proposed in a note. */
export const decideSuggestion = (message: Message, accept: boolean) =>
  ask(message, async () => {
    const { meta } = await api.post<{ meta: MessageMeta }>(`${path(message)}/ai-suggestion`, {
      accept
    })
    // The connection may have told what the AI did next before this answer.
    const isPending = (suggestion: AISuggestion | undefined) => suggestion?.status === 'pending'
    if (isPending(metaNow(message).ai_suggestion)) patch(message, { meta })
  })

/** transcribe asks for the words of a recording. They come later, by the live connection. */
export const transcribe = (message: Message) =>
  ask(message, async () => {
    const before = metaNow(message).transcript_status
    const answer = await api.post<Partial<MessageMeta>>(`${path(message)}/transcribe`)
    const meta = metaNow(message)
    if (meta.transcript_status === before) patch(message, { meta: { ...meta, ...answer } })
  })
