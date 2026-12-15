// How a message's attachments are laid out, following WhatsApp: pictures and videos as media,
// voice messages and audio as a player, everything else as a document.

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

// formatFileSize writes sizes the way WhatsApp does: "175 kB", "8,4 MB".
export function formatFileSize(bytes, locale) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  const units = ['B', 'kB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit >= 2 && value < 10 ? 1 : 0
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${units[unit]}`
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
