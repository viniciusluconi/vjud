import type { CurrentAgent } from '@/api/types/account'
import type { Attachment, Conversation, Message, Reaction, ReplyRef } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { fullName } from '@/lib/text'
import { isAudio, isPicture, isVideo, isWhatsAppWindowOpen } from '@/shared/atendimento'
import { htmlToText } from '@/ui/RichText'
import { listedFiles } from './attachments'
import { hasText, isNotice } from './messageContent'

// What can be done to a message, and what those actions keep in its `meta`: the message it answers, as it
// looked, and one reaction per side. The rules are the web's (message/messageActions.js) with the permissions
// the server asks for, which the web only shows after refusing.

type Me = Pick<CurrentAgent, 'id' | 'permissions' | 'roles'>
type Channel = Pick<Conversation, 'inbox_channel'> & { contact_last_inbound_at?: string | null }

/** The quick reactions WhatsApp offers over a message, in its order. */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

export const isDeleted = (message: Message) => Boolean(message.meta.deleted_at)

/** isEdited tells whether whoever sent it changed the text afterwards. */
export const isEdited = (message: Message) => Boolean(message.meta.edited_at) && !isDeleted(message)

const isChat = (message: Message) =>
  !message.private && message.type !== 'activity' && !isDeleted(message) && message.id > 0

// What is kept of a WhatsApp file that did not arrive.
const PLACEHOLDER =
  /^\[(image|video|audio|document|sticker|whatsapp message|unsupported message: [^\]]*)\]$/

/** messageText is what the contact reads in WhatsApp, with its marks. */
export function messageText(message: Message) {
  if (isNotice(message)) return ''
  if (message.content_type === 'text') return message.content
  return message.content ? htmlToText(message.content) : message.text_content
}

const canCopy = (message: Message) => !isDeleted(message) && messageText(message).trim() !== ''

function hasContent(message: Message) {
  const text = messageText(message).trim()
  return (text !== '' && !PLACEHOLDER.test(text)) || listedFiles(message.attachments).length > 0
}

/** canReply also tells whether the message takes a reaction: WhatsApp asks the same of both. */
export const canReply = (message: Message, conversation: Channel, me: Me) =>
  me.permissions.includes('messages:write') &&
  isChat(message) &&
  conversation.inbox_channel === 'whatsapp' &&
  Boolean(message.wa_linked) &&
  isWhatsAppWindowOpen(conversation)

/** canForward tells whether the message can go to other conversations, whatever its channel is. */
export const canForward = (message: Message, me: Me) =>
  me.permissions.includes('messages:write') && isChat(message) && hasContent(message)

export interface Capabilities {
  /** Shown on every WhatsApp message; when they are off, `blocked` says why. */
  replyAndReact: 'on' | 'off' | 'hidden'
  blocked: TextKey | null
  forward: boolean
  copy: boolean
  deleteNote: boolean
}

export function capabilities(message: Message, conversation: Channel, me: Me): Capabilities {
  const writes = me.permissions.includes('messages:write')
  const onWhatsApp = writes && isChat(message) && conversation.inbox_channel === 'whatsapp'
  const on = canReply(message, conversation, me)
  return {
    replyAndReact: on ? 'on' : onWhatsApp ? 'off' : 'hidden',
    blocked: on || !onWhatsApp ? null : blockedReason(message),
    forward: canForward(message, me),
    copy: canCopy(message),
    deleteNote: canDelete(message, me)
  }
}

/** hasMenu tells whether there is anything to do to a message, without reading its whole text. */
export const hasMenu = (message: Message, me: Me) =>
  !isDeleted(message) &&
  (hasText(message) ||
    (isChat(message) && me.permissions.includes('messages:write')) ||
    canDelete(message, me))

const canDelete = (message: Message, me: Me) =>
  message.private &&
  message.type === 'outgoing' &&
  !isDeleted(message) &&
  me.permissions.includes('messages:write_private') &&
  (message.sender_id === me.id || me.roles.includes('Admin'))

function blockedReason(message: Message): TextKey {
  if (message.wa_linked) return 'conversation.forward.windowClosed'
  const onItsWay =
    message.type === 'outgoing' && message.status !== 'failed' && !message.meta.wa_business_app
  return onItsWay ? 'conversation.message.notLinkedYet' : 'conversation.message.notLinked'
}

// ---------------------------------------------------------------- quotes

type QuotedMedia = NonNullable<ReplyRef['media']>

function mediaOf(file: Pick<Attachment, 'content_type'>, hasText: boolean): QuotedMedia {
  const type = file.content_type.toLowerCase()
  if (type === 'image/webp' && !hasText) return 'sticker'
  if (isPicture(file) || type.startsWith('image/')) return 'image'
  if (isVideo(file)) return 'video'
  return isAudio(file) ? 'audio' : 'document'
}

const QUOTE_LENGTH = 300

/** quoteOf keeps a message as it looks now, as the server does when the answer is sent. */
export function quoteOf(message: Message): ReplyRef {
  const typed = messageText(message).trim()
  const text = PLACEHOLDER.test(typed) ? '' : typed
  const [file] = listedFiles(message.attachments)
  const missing = message.meta.wa_media_missing
  const media = file ? mediaOf(file, text !== '') : missing?.type
  const incoming = message.type === 'incoming'
  return {
    uuid: message.uuid,
    from: incoming ? 'contact' : 'agent',
    author: fullName(message.author),
    ...(incoming ? {} : { user_id: message.sender_id }),
    text: text.length > QUOTE_LENGTH ? `${text.slice(0, QUOTE_LENGTH).trim()}…` : text,
    ...(media ? { media } : {}),
    ...(media === 'document' ? { file_name: file?.name ?? missing?.filename } : {})
  }
}

// ---------------------------------------------------------------- reactions

interface ReactionGroup {
  emoji: string
  count: number
}

/** groupReactions lists each emoji once, in the order they came. */
export function groupReactions(reactions: Reaction[]): ReactionGroup[] {
  const groups = new Map<string, number>()
  for (const { emoji } of reactions) groups.set(emoji, (groups.get(emoji) ?? 0) + 1)
  return [...groups].map(([emoji, count]) => ({ emoji, count }))
}

/** reactionsOf lists what is on a message. One that was deleted keeps none. */
export const reactionsOf = (message: Message) =>
  isDeleted(message) ? [] : (message.meta.reactions ?? []).filter((reaction) => reaction.emoji)

/** ownReaction is the office's: everyone who answers shares one. */
export const ownReaction = (message: Message) =>
  message.meta.reactions?.find((reaction) => reaction.from === 'agent')

/** withOwnReaction puts another reaction in the place of the office's, or none. */
export const withOwnReaction = (
  reactions: Reaction[] | undefined,
  own: Reaction | undefined
): Reaction[] => [
  ...(reactions ?? []).filter((reaction) => reaction.from !== 'agent'),
  ...(own ? [own] : [])
]

// ---------------------------------------------------------------- who wrote

// What was sent from the WhatsApp app on the phone is written by the system's own user.
const SYSTEM = 'System'

/** officeName names who answered: "Você", a colleague, or the WhatsApp app of the office's phone. */
export function officeName(author: { id?: number; name?: string }, me: number | undefined) {
  if (author.id && author.id === me) return t('globals.terms.you')
  if (!author.name || author.name === SYSTEM) return t('conversation.reactions.business')
  return author.name
}

/** authorName is the name inside a bubble. */
export function authorName({ author, meta }: Message) {
  if (author.email !== SYSTEM) return fullName(author)
  return meta.wa_business_app ? t('conversation.reactions.business') : t('globals.terms.system')
}
