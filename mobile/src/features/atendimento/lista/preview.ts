import { DomUtils, parseDocument } from 'htmlparser2'

import type { Channel, Draft, LastMessage, Message, MessageResult } from '@/api/types/atendimento'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { oneLine } from '@/lib/text'
import {
  getMessageDeliveryStatus,
  isAudio,
  isPicture,
  isStickerMessage,
  isVideo,
  isVoiceMessage,
  plainWhatsAppText,
  type DeliveryStatus
} from '@/shared/atendimento'
import type { ColorName } from '@/theme'
import type { RowItem } from './listData'

// What fits in the two lines of a row is far less than this.
const LONGEST = 200

/** rowText is a text for the lines of a row, where a line break would end them. */
export const rowText = (text: string | null | undefined) => oneLine(text?.slice(0, LONGEST))

// ---------------------------------------------------------------- the last message

/** A small drawing before the text of a row. */
export interface Sign {
  icon: IconName
  /** Without one it is quiet, as the text. */
  color?: ColorName
  /** What it says to who does not see the screen, when nothing else says it. */
  label?: string
}

interface LastLine {
  text: string
  signs: Sign[]
  /** Said aloud before the text: who wrote it, or that it is a note. */
  from?: string
}

const TICKS: Record<DeliveryStatus, Sign> = {
  sent: { icon: 'tick-sent-rounded', label: t('globals.terms.sent') },
  delivered: { icon: 'tick-twice-rounded', label: t('globals.terms.delivered') },
  read: { icon: 'tick-twice-rounded', color: 'chatTickRead', label: t('globals.terms.read') }
}

/**
 * lastLine says what a row shows of its last message. `last` is what else is known of it, while it is; a server that
 * tells nothing more (`supported`) leaves an arrow in what the office answered.
 */
export function lastLine(
  row: RowItem,
  last: LastMessage | undefined,
  supported: boolean
): LastLine {
  const text = rowText(row.last_message)
  const agent = t('globals.terms.agent')
  if (!last) {
    // A note, or something that happened to the conversation, is newer than what was said to the contact.
    const isPublic = row.last_message_at === row.last_interaction_at
    if (row.last_message_sender !== 'agent' || !isPublic) return { text, signs: [] }
    return { text, from: agent, signs: supported ? [] : [{ icon: 'reply-rounded' }] }
  }
  if (last.type === 'activity') return { text, signs: [] }
  const file = fileOf(last, text, row.inbox_channel)
  const line: LastLine = { text: file?.text ?? text, signs: file ? [file.sign] : [] }
  if (last.private)
    return {
      ...line,
      from: t('globals.terms.privateNote'),
      signs: [{ icon: 'lock-rounded' }, ...line.signs]
    }
  if (last.type === 'incoming') return line
  return { ...line, from: agent, signs: [...progressOf(last, row.inbox_channel), ...line.signs] }
}

/** foundLine is the same for a message the search found, whose passage has the term. */
export function foundLine(message: MessageResult): Pick<LastLine, 'text' | 'signs'> {
  const { type, inbox_channel: channel } = message
  const passage = message.snippet || message.text_content
  return {
    text: channel === 'whatsapp' ? plainWhatsAppText(passage) : oneLine(passage),
    signs: message.private
      ? [{ icon: 'lock-rounded', label: t('globals.terms.privateNote') }]
      : type === 'outgoing'
        ? progressOf(message, channel)
        : []
  }
}

type Progress = Pick<
  LastMessage,
  'type' | 'status' | 'provider_status' | 'created_at' | 'contact_last_seen_at'
>

function progressOf(last: Progress, channel: Channel | null): Sign[] {
  if (last.status === 'failed')
    return [
      { icon: 'error-rounded', color: 'destructive', label: t('conversation.message.notSent') }
    ]
  if (last.status === 'pending')
    return [{ icon: 'tick-wait-rounded', label: t('globals.messages.sending') }]
  const { type, status, created_at, contact_last_seen_at } = last
  const meta = { provider_status: last.provider_status || undefined }
  const message = { status, created_at, private: false, meta } as Message
  const far = getMessageDeliveryStatus(message, type, {
    // Of an inbox that was deleted, only that it was sent.
    inbox_channel: channel ?? 'email',
    contact_last_seen_at
  })
  return far ? [TICKS[far]] : []
}

/** fileOf draws the kind of its first file, and names what the server only calls a file or a picture. */
function fileOf(
  { content_type, file_name }: LastMessage,
  text: string,
  channel: Channel | null
): { sign: Sign; text?: string } | undefined {
  if (!content_type) return undefined
  const file = { content_type }
  const hasText = text !== '' && text !== fileText(content_type)
  // An e-mail has its text and, with it, any files.
  if (channel === 'email' && hasText) return { sign: { icon: 'attach-file-rounded' } }
  if (isStickerMessage([file], hasText))
    return { sign: { icon: 'sticker-outline-rounded' }, text: t('conversation.media.sticker') }
  if (isPicture(file)) return { sign: { icon: 'image-outline-rounded' } }
  if (isVideo(file)) return { sign: { icon: 'smart-display-outline-rounded' } }
  if (isAudio(file))
    return { sign: { icon: isVoiceMessage(file) ? 'mic-rounded' : 'headphones-outline-rounded' } }
  return {
    sign: { icon: 'description-outline-rounded' },
    text: hasText ? undefined : file_name || undefined
  }
}

// ---------------------------------------------------------------- drafts

/**
 * draftTexts gives, by conversation, what the person began to write there. Of an answer and a note, it is the
 * kind used last, or the answer.
 */
export function draftTexts(
  drafts: Draft[] | undefined,
  last: Record<string, Draft['type']>
): Map<string, string> {
  const texts = new Map<string, string>()
  for (const draft of drafts ?? []) {
    const { conversation_uuid: uuid, type } = draft
    if (!texts.has(uuid) || type === (last[uuid] ?? 'reply')) texts.set(uuid, draftText(draft))
  }
  return texts
}

/** Where a line ends, a space keeps two words apart. */
const LINE_END = /<(\/(p|div|li|blockquote|h\d|tr)|br)\b/gi

function draftText({ content, meta }: Draft): string {
  const text = rowText(DomUtils.textContent(parseDocument(content.replace(LINE_END, ' $&'))))
  if (text) return text
  const file = meta?.attachments?.[0]
  if (file) return fileText(file.content_type)
  return /<img\b/i.test(content) ? t('globals.terms.image') : ''
}

const fileText = (type: string) =>
  type.startsWith('image/')
    ? t('globals.terms.image')
    : type.startsWith('video/')
      ? t('globals.terms.video')
      : type.startsWith('audio/')
        ? t('globals.terms.audio')
        : t('globals.terms.file')
