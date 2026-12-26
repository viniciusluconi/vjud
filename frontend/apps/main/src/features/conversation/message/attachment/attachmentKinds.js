export { formatFileSize } from '@shared-ui/utils/file'

// How a message's attachments are laid out, following WhatsApp: pictures and videos as media,
// voice messages and audio as a player, everything else as a document.

// A file sent from here keeps its place in the bubble when the server's copy takes over.
export const attachmentKey = (attachment) => attachment?.render_key || attachment?.uuid

const typeOf = (attachment) => (attachment?.content_type || '').toLowerCase()

// Only formats every browser draws; anything else (HEIC, TIFF) is shown as a document.
const PICTURE_TYPE = /^image\/(jpe?g|png|gif|webp|avif|bmp|svg\+xml)\b/

export const isPicture = (attachment) => PICTURE_TYPE.test(typeOf(attachment))
export const isVideo = (attachment) => typeOf(attachment).startsWith('video/')
export const isAudio = (attachment) => typeOf(attachment).startsWith('audio/')

// WhatsApp records voice messages as Opus (older phones as AMR); other audio is a shared file.
export const isVoiceMessage = (attachment) => /ogg|opus|webm|amr/.test(typeOf(attachment))

// WhatsApp sends a sticker as a WebP picture on its own, without a caption.
export const isStickerMessage = (attachments, hasText) =>
  !hasText && attachments.length === 1 && typeOf(attachments[0]).startsWith('image/webp')

// fileText names a file by its type, as the server does in the preview of a message without a text.
export function fileText(type = '', t) {
  if (type.startsWith('image/')) return t('globals.terms.image')
  if (type.startsWith('video/')) return t('globals.terms.video')
  if (type.startsWith('audio/')) return t('globals.terms.audio')
  return t('globals.terms.file')
}

export function groupAttachments(attachments = []) {
  const groups = { media: [], audio: [], documents: [] }
  for (const attachment of attachments) {
    if (isPicture(attachment) || isVideo(attachment)) groups.media.push(attachment)
    else if (isAudio(attachment)) groups.audio.push(attachment)
    else groups.documents.push(attachment)
  }
  return groups
}

export function fileExtension(name = '') {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
}

// formatDuration writes a media length as WhatsApp does: "0:07", "1:05", "1:02:09".
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = String(total % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`
}
