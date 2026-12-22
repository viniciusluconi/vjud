import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type RefObject } from 'react'

import { isApiError } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import type {
  AgentRunResult,
  Conversation,
  MacroCompact,
  Message,
  UUID
} from '@/api/types/atendimento'
import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { confirm } from '@/ui/menus'
import { present } from '@/ui/overlay'
import { toast } from '@/ui/toast'
import { quoteOf } from '../conversa/messageActions'
import { threadQuery } from '../conversa/messages'
import { draftsQuery } from '../queries'
import { answerTool, generateReply, rewrite } from './ai'
import {
  contentFromHtml,
  edit,
  htmlOf,
  openDrafts,
  slotOf,
  startingKind,
  switchKind,
  useContent,
  useDrafts,
  type Content,
  type Kind,
  type StagedMacro
} from './drafts'
import { insert, type Edit, type Selection } from './editing'
import { chooseFiles, filesArrive, stageFiles, stageVoice, type FileSource } from './files'
import { macroTextQuery } from './macros'
import type { FieldHandle } from './MessageField'
import { recipientsOf, type Recipients } from './recipients'
import { sendContent } from './send'
import type { Token } from './text'
import { ToolApprovalBox } from './ToolApprovalBox'
import { startTyping, stopTyping } from './typing'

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

  const [selection, setSelection] = useState<Selection>({ start: 0, end: 0 })
  // The field only takes a cursor for a text it already has.
  const [cursor, setCursor] = useState<Selection>()
  useEffect(() => {
    if (cursor) field.current?.select(cursor)
  }, [field, cursor])

  const change = (text: string, more?: Partial<Content>) =>
    edit(slot, { text, ...(text ? {} : { tokens: [], source: undefined }), ...more })

  /** Puts a changed text in the field, with the cursor where the change left it. */
  const apply = ({ text, selection: next }: Edit, more?: Partial<Content>) => {
    change(text, more)
    setSelection(next)
    setCursor(next)
  }

  // Whoever answers a message goes on to write.
  const quotedUuid = quoted?.uuid
  const lastQuoted = useRef(quotedUuid)
  useEffect(() => {
    if (quotedUuid && quotedUuid !== lastQuoted.current) field.current?.focus()
    lastQuoted.current = quotedUuid
  }, [field, quotedUuid])

  const recipients = useRecipients(conversation, kind === 'reply' && channel === 'email')

  // ---------------------------------------------------------------- the AI

  const [generating, setGenerating] = useState(false)
  const work = useRef<AbortController>(null)
  // What it was writing for this conversation is of no use in another one.
  useEffect(() => () => work.current?.abort(), [])

  const withAI = async (ask: (signal: AbortSignal) => Promise<string | undefined>) => {
    if (generating) return
    const controller = new AbortController()
    work.current = controller
    setGenerating(true)
    try {
      const html = await ask(controller.signal)
      if (html !== undefined && !controller.signal.aborted) {
        edit(slot, contentFromHtml(html, slot.rich))
      }
    } catch (error) {
      toast.error(error)
    } finally {
      setGenerating(false)
    }
  }

  // ---------------------------------------------------------------- sending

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

  // ---------------------------------------------------------------- files

  const [choosing, setChoosing] = useState(false)
  const isWhatsAppReply = kind === 'reply' && channel === 'whatsapp'

  /** Opens the camera, the photos or the files. It gives the first file that can go. */
  const choose = async (source: FileSource) => {
    setChoosing(true)
    try {
      return await stageFiles(slot, await chooseFiles(source, isWhatsAppReply), isWhatsAppReply)
    } catch (error) {
      toast.error(error)
      return undefined
    } finally {
      setChoosing(false)
    }
  }

  return {
    conversation,
    kind,
    slot,
    content,
    quote,
    original: quoted ?? undefined,
    canReply,
    canNote,
    isWhatsAppReply,

    selection,
    onSelect: setSelection,
    onChangeText: (text: string) => {
      change(text)
      if (kind === 'reply' && channel === 'livechat') startTyping(uuid)
    },
    onBlur: stopTyping,
    apply,
    insert: (piece: string, token?: Token, range: Selection = selection) =>
      apply(insert(content.text, range, piece), token && { tokens: [...content.tokens, token] }),
    cancelQuote: () => {
      if (content.replyTo) edit(slot, { replyTo: undefined })
      onQuoteEnd()
    },
    switchTo: (next: Kind) => {
      if (!generating) switchKind(uuid, next)
    },

    recipients,

    generating,
    /** Writes an answer, from what is in the field when there is something there. */
    generate: () =>
      withAI(async (signal) => {
        let result: AgentRunResult = await generateReply(uuid, content.text, signal)
        while (result.status === 'approval_required' && result.approval) {
          const { approval } = result
          const approved = await present<boolean>((overlay) => (
            <ToolApprovalBox {...overlay} approval={approval} />
          ))
          try {
            result = await answerTool(approval, approved === true, signal)
          } catch (error) {
            // While the tool can still be answered, it is asked again: the server waits for it.
            if (signal.aborted || isGone(error)) throw error
            toast.error(error)
          }
        }
        return result.content ?? ''
      }),
    rewrite: (prompt: string) =>
      withAI((signal) => rewrite(prompt, htmlOf(content, slot.rich), signal)),

    /**
     * Uses a macro: its message takes the place of a range of the text, or of all of it, and its actions wait
     * for the message.
     */
    pickMacro: async (macro: MacroCompact, range?: Selection) => {
      try {
        const html = macro.has_message_content
          ? await queryClient.fetchQuery(macroTextQuery(macro.id))
          : ''
        if (html && !range && isTyped(content) && !(await confirmReplacing())) return
        const staged = stagedMacro(content.macro, macro, range !== undefined)
        if (!html) edit(slot, { macro: staged })
        else if (range && content.text.trim() !== content.text.slice(range.start, range.end)) {
          const { text, tokens } = contentFromHtml(html, slot.rich)
          apply(insert(content.text, range, text), {
            tokens: [...content.tokens, ...tokens],
            macro: staged
          })
        } else {
          const written = contentFromHtml(html, slot.rich)
          const end = written.text.length
          apply(
            { text: written.text, selection: { start: end, end } },
            { ...written, macro: staged }
          )
        }
      } catch (error) {
        toast.error(error)
      }
    },
    removeAction: (type: string) => {
      const { id = 0, actions = [] } = content.macro ?? {}
      edit(slot, { macro: { id, actions: actions.filter((action) => action.type !== type) } })
    },

    choose,
    choosing,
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

/** A quick reply without actions does not take the place of a macro already in use. */
const stagedMacro = (
  current: StagedMacro | undefined,
  { id, actions }: MacroCompact,
  quick: boolean
): StagedMacro => (quick && current?.id && !actions.length ? current : { id, actions })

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

/** isTyped tells whether the person wrote something, and not only brought it from a macro or from the AI. */
const isTyped = ({ text, source }: Content) => text.trim() !== '' && source?.text !== text

const confirmReplacing = () =>
  confirm({
    title: t('app.composer.replaceTitle'),
    description: t('app.composer.replaceDescription'),
    action: t('app.composer.replace')
  })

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
    value: { ...recipientsOf(conversation, messages), ...change } as Recipients,
    set: (next: Partial<Recipients>) => setTyped({ answer, change: { ...change, ...next } })
  }
}

/** The server answers with one of these when the tool can no longer be answered. */
const isGone = (error: unknown) => isApiError(error) && [403, 404, 409].includes(error.status ?? 0)
