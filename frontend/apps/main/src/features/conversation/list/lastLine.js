// What a row of the list shows of its last message, as WhatsApp does: how far it got, what kind of file it has and its text.
import IconAttachFile from '~icons/material-symbols/attach-file-rounded'
import IconCheck from '~icons/material-symbols/tick-sent-rounded'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconDoneAll from '~icons/material-symbols/tick-twice-rounded'
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconHeadphones from '~icons/material-symbols/headphones-outline-rounded'
import IconImage from '~icons/material-symbols/image-outline-rounded'
import IconLock from '~icons/material-symbols/lock-outline-rounded'
import IconMic from '~icons/material-symbols/mic-rounded'
import IconSchedule from '~icons/material-symbols/schedule-outline-rounded'
import IconSticker from '~icons/material-symbols/sticker-outline-rounded'
import IconVideocam from '~icons/material-symbols/videocam-outline-rounded'
import {
  fileText,
  isAudio,
  isStickerMessage,
  isVideo,
  isVoiceMessage
} from '@main/features/conversation/message/attachment/attachmentKinds'
import { getMessageDeliveryStatus } from '@main/features/conversation/message/messageDeliveryStatus'
import { plainWhatsAppText } from '@main/features/conversation/message/whatsappFormat'

const PROGRESS = {
  failed: { icon: IconError, class: 'mr-0.5 size-[18px] text-destructive', label: 'conversation.message.notSent' },
  pending: { icon: IconSchedule, class: 'mr-0.5 size-4', label: 'conversation.message.sending' },
  sent: { icon: IconCheck, class: 'mr-0.5 size-[18px]', label: 'globals.terms.sent' },
  delivered: { icon: IconDoneAll, class: 'mr-0.5 size-[18px]', label: 'globals.terms.delivered' },
  read: { icon: IconDoneAll, class: 'mr-0.5 size-[18px] chat-tick-read', label: 'globals.terms.read' }
}

/**
 * lastLine gives what is drawn before the text of the last message, and the text.
 *
 * @param {object} row the conversation, with last_message and last_message_info
 * @param {(key: string) => string} t
 * @returns {{ signs: { icon: object, class: string, label?: string }[], text: string }}
 */
export function lastLine(row, t) {
  const info = row.last_message_info
  const text = row.last_message || ''
  if (!info || info.type === 'activity') return { signs: [], text }
  const file = fileOf(info, text, row.inbox_channel, t)
  const progress = progressSign({ ...info, created_at: row.last_message_at }, row, t)
  return { signs: [progress, file?.sign].filter(Boolean), text: file?.text ?? text }
}

/**
 * foundLine is lastLine for a message the search found.
 *
 * @param {object} message a result of the message search
 * @param {(key: string) => string} t
 */
export function foundLine(message, t) {
  const sign = progressSign(message, message, t)
  const text = message.snippet || message.text_content || ''
  return { signs: sign ? [sign] : [], text: message.inbox_channel === 'whatsapp' ? plainWhatsAppText(text) : text }
}

/**
 * progressSign draws how far a message written here got: its ticks, a clock or a warning. A private note has a lock, and what
 * came in has nothing.
 *
 * @param {{ type: string, private: boolean, status: string, provider_status: string, created_at: string }} message
 * @param {{ inbox_channel: string, contact_last_seen_at: string }} conversation
 * @param {(key: string) => string} t
 */
export function progressSign(message, conversation, t) {
  if (message.private) {
    return { icon: IconLock, class: 'mr-[3px] size-4', label: t('globals.terms.privateNote', 1) }
  }
  if (message.type !== 'outgoing') return null
  const { label, ...sign } = PROGRESS[progressOf(message, conversation)]
  return { ...sign, label: t(label) }
}

function progressOf(message, conversation) {
  if (message.status === 'failed' || message.status === 'pending') return message.status
  const stored = {
    status: message.status,
    created_at: message.created_at,
    meta: { provider_status: message.provider_status }
  }
  return getMessageDeliveryStatus(stored, message.type, conversation) || 'sent'
}

// The kind of its first file, which the server only calls an image or a file.
function fileOf({ content_type: type, file_name: name }, text, channel, t) {
  if (!type) return null
  const file = { content_type: type }
  const hasText = text !== '' && text !== fileText(type, t)
  // An e-mail has its text and, with it, any files.
  if (channel === 'email' && hasText) return { sign: { icon: IconAttachFile, class: 'mr-0.5 size-4' } }
  const kind = (icon, look, key) => ({
    sign: { icon, class: `mr-[3px] ${look}` },
    text: hasText ? text : t(`conversation.media.${key}`)
  })
  if (isStickerMessage([file], hasText)) return kind(IconSticker, 'h-5 w-4', 'sticker')
  if (type.startsWith('image/')) return kind(IconImage, 'h-5 w-[18px]', 'image')
  if (isVideo(file)) return kind(IconVideocam, 'size-5', 'video')
  // As in WhatsApp, only a voice message has the green microphone.
  if (isAudio(file)) return isVoiceMessage(file) ? kind(IconMic, 'size-5 text-brand', 'audio') : kind(IconHeadphones, 'size-5', 'audio')
  const document = kind(IconDescription, 'size-5', 'document')
  return hasText || !name ? document : { ...document, text: name }
}
