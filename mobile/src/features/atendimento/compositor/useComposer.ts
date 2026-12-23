import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type RefObject } from 'react'

import type { UploadFile } from '@/api/multipart'
import type { Conversation, Message, UUID } from '@/api/types/atendimento'
import { useCan } from '@/session/store'
import { quoteOf } from '../conversa/messageActions'
import { threadQuery } from '../conversa/messages'
import { draftsQuery } from '../queries'
import {
  edit,
  openDrafts,
  slotOf,
  startingKind,
  switchKind,
  useContent,
  useDrafts,
  type Kind
} from './drafts'
import { filesArrive, stageVoice } from './files'
import type { FieldHandle } from './MessageField'
import { recipientsOf, type Recipients } from './recipients'
import { sendContent } from './send'
import { startTyping, stopTyping } from './typing'
import { useWriting } from './useWriting'

export interface ComposerProps {
  conversation: Conversation
  /** The message being answered, shown above the field. */
  quoted: Message | null
  onQuoteEnd: () => void
}

export type Composer = ReturnType<typeof useComposer>

/**
 * useComposer is what is being written in a conversation and everything that can be done with it. `field` is
 * where it is being written, and `onLeft` is told when a message leaves.
 */
export function useComposer(
  { conversation, quoted, onQuoteEnd }: ComposerProps,
  { field, onLeft }: { field: RefObject<FieldHandle | null>; onLeft: () => void }
) {
  const { uuid, inbox_channel: channel } = conversation
  const canReply = useCan('messages:write')
  const canNote = useCan('messages:write_private')

  const kind = useKind(conversation)
  const slot = slotOf(conversation, kind)
  const content = useContent(slot)
  const quote = quoted ? quoteOf(quoted) : content.replyTo
  const writing = useWriting(slot, content, field)

  // Whoever answers a message goes on to write.
  const quotedUuid = quoted?.uuid
  const lastQuoted = useRef(quotedUuid)
  useEffect(() => {
    if (quotedUuid && quotedUuid !== lastQuoted.current) field.current?.focus()
    lastQuoted.current = quotedUuid
  }, [field, quotedUuid])

  const recipients = useRecipients(conversation, kind === 'reply' && channel === 'email')

  const [sending, setSending] = useState(false)
  const send = async () => {
    setSending(true)
    try {
      const left =
        (await filesArrive(slot)) &&
        (await sendContent({ conversation, kind, quote, recipients: recipients?.value }))
      if (!left) return
      stopTyping()
      onQuoteEnd()
      onLeft()
    } finally {
      setSending(false)
    }
  }

  return {
    ...writing,
    conversation,
    kind,
    quote,
    original: quoted ?? undefined,
    canReply,
    canNote,
    isWhatsAppReply: kind === 'reply' && channel === 'whatsapp',

    onChangeText: (text: string) => {
      writing.change(text)
      if (kind === 'reply' && channel === 'livechat') startTyping(uuid)
    },
    onBlur: stopTyping,
    cancelQuote: () => {
      if (content.replyTo) edit(slot, { replyTo: undefined })
      onQuoteEnd()
    },
    switchTo: (next: Kind) => {
      if (!writing.generating) switchKind(uuid, next)
    },
    generate: () => writing.generate(uuid),

    recipients,

    /**
     * Sends a voice message alone, by the same checks as any other. What stops it leaves the file waiting in the
     * bar. It rejects while the server does not have the file.
     */
    sendVoice: async (file: UploadFile) => {
      await stageVoice(slot, file)
      await send()
    },
    sending,
    send
  }
}

/** useKind is what is being written: the answer or a private note. Only the person changes it. */
function useKind(conversation: Conversation): Kind {
  const { uuid } = conversation
  const [first] = useState(() => startingKind(conversation))
  const open = useDrafts((state) => state.open[uuid])
  useEffect(() => openDrafts(uuid, first), [uuid, first])

  // Opened before the drafts were known, it may have to show another kind, unless something was already touched.
  const { isFetched: known } = useQuery(draftsQuery)
  const [early] = useState(!known)
  useEffect(() => {
    if (!early || !known) return
    const { contents, last } = useDrafts.getState()
    const touched = last[uuid] || Object.keys(contents).some((key) => key.startsWith(uuid))
    if (!touched) openDrafts(uuid, startingKind(conversation))
    // Only when the drafts arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [early, known])
  return open ?? first
}

/** useRecipients fills who gets an e-mail from the conversation, until the person changes it. */
function useRecipients(conversation: Conversation, used: boolean) {
  const { data } = useQuery({ ...threadQuery(conversation.uuid), enabled: used })
  const messages = data?.messages ?? []
  // What was changed counts for one answer: after it, they come from the conversation again.
  const answer = messages.find((message) => message.type === 'outgoing' && !message.private)?.uuid
  const [typed, setTyped] = useState<{ answer?: UUID; change: Partial<Recipients> }>({ change: {} })
  if (!used) return undefined
  const change = typed.answer === answer ? typed.change : {}
  return {
    value: { ...recipientsOf(conversation, messages), ...change },
    set: (next: Partial<Recipients>) => setTyped({ answer, change: { ...change, ...next } })
  }
}
