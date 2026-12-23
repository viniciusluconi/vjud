import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { Conversation, ReplyRef } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { can } from '@/session/store'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { inboxesQuery } from '../queries'
import { htmlOf, isBlank, type Content, type StagedFile } from './content'
import { contentOf, giveBack, hold, slotOf, take, type Kind } from './drafts'
import { isUploading, kindOfFile, refusalOf } from './files'
import { applyMacro } from './macros'
import { deliver, discardOutgoing, type MessageBody, type Parcel } from './outbox'
import { invalidRecipients, split, type Recipients } from './recipients'
import { mentionsIn } from './text'
import { linkedBlock, linkedQuery, windowLeft } from './whatsapp'

// From the field to the server: what the web checks before sending, in its order, and what each kind of message
// takes.

interface Outgoing {
  conversation: Conversation
  kind: Kind
  quote?: ReplyRef
  /** Only of an answer to an e-mail. */
  recipients?: Recipients
}

/** WhatsApp's limits, in characters. */
const TEXT_LIMIT = 4096
const CAPTION_LIMIT = 1024

/** sendContent sends what is in the field. False when a check, or the person, stopped it. */
export async function sendContent(outgoing: Outgoing): Promise<boolean> {
  const { conversation, kind, quote, recipients } = outgoing
  const slot = slotOf(conversation, kind)
  const written = contentOf(slot)
  if (isBlank(written) || isUploading(written)) return false
  if (!can(kind === 'reply' ? 'messages:write' : 'messages:write_private')) return false
  if (kind === 'reply' && !(await passes(conversation, written, recipients))) return false

  const content = take(slot)
  haptics.light()
  void dispatch({ conversation, kind, quote: quote ?? content.replyTo, recipients }, content)
  return true
}

async function passes(conversation: Conversation, content: Content, recipients?: Recipients) {
  if (await isMissingTags(conversation)) {
    const goOn = await confirm({
      title: t('replyBox.missingTagsTitle'),
      description: t('replyBox.missingTagsDescription'),
      action: t('replyBox.sendAnyway')
    })
    if (!goOn) return false
  }
  if (conversation.inbox_channel === 'whatsapp') return passesWhatsApp(conversation, content)
  if (conversation.inbox_channel === 'email' && recipients) {
    return passesEmail(conversation, recipients)
  }
  return true
}

async function isMissingTags({ inbox_id: id, tags }: Conversation) {
  if (tags?.length) return false
  const inboxes = await queryClient.fetchQuery(inboxesQuery).catch(() => [])
  return Boolean(inboxes.find((inbox) => inbox.id === id)?.prompt_tags_on_reply)
}

async function passesWhatsApp(conversation: Conversation, { text, files }: Content) {
  if (!windowLeft(conversation)) {
    // Without an answer about the linked phone, there is none.
    const status = await queryClient
      .fetchQuery(linkedQuery(conversation.inbox_id))
      .catch(() => undefined)
    if (!status?.ready) {
      const why = linkedBlock(status).join(' ')
      toast.error(why || t('conversation.whatsapp.error.windowClosed'))
      return false
    }
  }
  // A file that came in a draft was not checked on this phone.
  const refusal = files
    .map((file) => refusalOf({ ...file, uri: file.uri ?? '' }, { whatsApp: true }))
    .find(Boolean)
  if (refusal) {
    toast.error(refusal)
    return false
  }
  const [first] = files
  const limit = first && kindOfFile(first.type) !== 'audio' ? CAPTION_LIMIT : TEXT_LIMIT
  // The variables of a quick reply change its length on the server, which then has the last word.
  if ([...text.trim()].length > limit && !text.includes('{{')) {
    toast.error(t('conversation.whatsapp.error.tooLong', { limit }))
    return false
  }
  return true
}

async function passesEmail({ contact }: Conversation, recipients: Recipients) {
  if (Object.keys(invalidRecipients(recipients)).length) {
    toast.error(t('globals.messages.correctEmailErrors'))
    return false
  }
  const { to, cc, bcc } = recipients
  if (!to.trim()) {
    toast.error(t('replyBox.toRequired'))
    return false
  }
  const everyone = split([to, cc, bcc].join(',')).map((address) => address.toLowerCase())
  if (!contact.email || everyone.includes(contact.email.toLowerCase())) return true
  return confirm({
    title: t('replyBox.contactEmailMissing'),
    description: t('replyBox.contactEmailMissingDescription', { email: contact.email }),
    action: t('replyBox.sendAnyway')
  })
}

// ---------------------------------------------------------------- what goes

export interface Part {
  html: string
  text: string
  files: StagedFile[]
}

/** partsOf splits an answer by WhatsApp, which takes one file per message: the text goes with the first one. */
export function partsOf({ text, files }: Content, html: string, whatsApp: boolean): Part[] {
  if (!whatsApp || !files.length) return [{ html, text, files }]
  const parts = files.map((file) => ({ html: '', text: '', files: [file] }))
  if (!text.trim()) return parts
  // An audio takes no caption: the text goes before it.
  if (kindOfFile(files[0]!.type) === 'audio') return [{ html, text, files: [] }, ...parts]
  return parts.map((part, index) => (index ? part : { ...part, html, text }))
}

let sequence = 0
const nextEcho = () => `pending-${Date.now()}-${++sequence}`

function parcelOf(
  { conversation, kind, recipients }: Outgoing,
  { html, text, files }: Part,
  { quote, mentions }: { quote?: ReplyRef; mentions: MessageBody['mentions'] }
): Pick<Parcel, 'message' | 'body'> {
  const echoId = nextEcho()
  const isNote = kind === 'private_note'
  return {
    message: {
      echoId,
      conversation: conversation.uuid,
      private: isNote,
      html,
      text,
      files: files.map(({ name, type, size, uri, media, width, height }) => ({
        uri: uri ?? media?.url ?? '',
        name,
        type,
        size,
        width,
        height
      })),
      replyTo: quote,
      createdAt: new Date().toISOString()
    },
    body: {
      sender_type: 'agent',
      private: isNote,
      message: html,
      attachments: files.flatMap(({ media }) => (media ? [media.id] : [])),
      ...(isNote ? { mentions } : { echo_id: echoId }),
      ...(quote?.uuid ? { reply_to: quote.uuid } : {}),
      ...(recipients && !isNote
        ? {
            to: split(recipients.to),
            cc: split(recipients.cc),
            bcc: split(recipients.bcc),
            send_from: recipients.from
          }
        : {})
    }
  }
}

async function dispatch(outgoing: Outgoing, content: Content) {
  const { conversation, kind, quote } = outgoing
  const slot = slotOf(conversation, kind)
  const { macro, text, files } = content
  // It is applied once the server has the whole message.
  const finish = macro?.id ? () => applyMacro(conversation.uuid, macro) : undefined

  if (!text.trim() && !files.length) {
    const release = hold(slot, { html: '', files, macro })
    if (await finish?.()) toast.success(t('macro.applied'))
    release()
    return
  }

  const html = text.trim() ? htmlOf(content, slot.rich) : ''
  const whatsApp = kind === 'reply' && conversation.inbox_channel === 'whatsapp'
  const parcels = partsOf(content, html, whatsApp).map((part, index, parts): Parcel => {
    const isLast = index === parts.length - 1
    const release = hold(slot, { ...part, macro: isLast ? macro : undefined })
    return {
      ...parcelOf(outgoing, part, {
        quote: index ? undefined : quote,
        mentions: mentionsIn(text, content.tokens)
      }),
      onEnd: (accepted) => {
        release()
        if (accepted && isLast) void finish?.()
      }
    }
  })

  const { from, error } = await deliver(conversation.uuid, parcels)
  if (!error) return
  toast.error(error)
  if (isUncertain(error)) return
  // What was refused goes back to the field, to be corrected. Without room there, it waits in the thread.
  const rest = parcels.slice(from)
  const back = giveBack(slot, {
    ...content,
    ...(from ? { text: '', tokens: [], source: undefined } : {}),
    files: files.slice(files.length - rest.flatMap(({ message }) => message.files).length),
    replyTo: from ? undefined : quote
  })
  if (back) rest.forEach(({ message }) => discardOutgoing(message.echoId))
}
