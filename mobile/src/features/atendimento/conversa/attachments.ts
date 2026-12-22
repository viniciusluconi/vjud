import { fileSource } from '@/api/client'
import type { Attachment } from '@/api/types/atendimento'
import { t } from '@/i18n'

// How a message's files are laid out, as in WhatsApp: photos and videos as media, recordings as a player and
// everything else as a document.

/** What is shown of a file: one of a message or one still on its way out of the phone. */
export type FileLike = Pick<Attachment, 'name' | 'content_type' | 'size' | 'uuid' | 'url'>

const typeOf = (file: Pick<FileLike, 'content_type'>) => file.content_type.toLowerCase()

// What the web draws, and the iPhone's own photos too.
const PICTURE = /^image\/(jpe?g|png|gif|webp|avif|bmp|svg\+xml|heic|heif)\b/

export const isPicture = (file: Pick<FileLike, 'content_type'>) => PICTURE.test(typeOf(file))
export const isVideo = (file: Pick<FileLike, 'content_type'>) => typeOf(file).startsWith('video/')
export const isAudio = (file: Pick<FileLike, 'content_type'>) => typeOf(file).startsWith('audio/')

/** WhatsApp records in Opus, and older phones in AMR. Any other audio is a file somebody shared. */
export const isVoice = (file: Pick<FileLike, 'content_type'>) =>
  /ogg|opus|webm|amr/.test(typeOf(file))

/** A sticker is a WebP picture on its own, without a caption. */
export const isSticker = (files: Pick<FileLike, 'content_type'>[], hasText: boolean) =>
  !hasText && files.length === 1 && typeOf(files[0]!).startsWith('image/webp')

/** listedFiles leaves out the pictures that are inside the text. */
export const listedFiles = <T extends { disposition: string }>(files: T[] | null | undefined) =>
  (files ?? []).filter((file) => file.disposition !== 'inline')

export function groupFiles<T extends Pick<FileLike, 'content_type'>>(files: T[]) {
  const media: T[] = []
  const audio: T[] = []
  const documents: T[] = []
  for (const file of files) {
    if (isPicture(file) || isVideo(file)) media.push(file)
    else if (isAudio(file)) audio.push(file)
    else documents.push(file)
  }
  return { media, audio, documents }
}

export function fileExtension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
}

const UNITS = ['B', 'kB', 'MB', 'GB']

/** fileSize writes a size as WhatsApp does: "175 kB", "8,4 MB". */
export function fileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit >= 2 && value < 10 ? 1 : 0
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: digits })} ${UNITS[unit]}`
}

/** duration writes a length as WhatsApp does: "0:07", "1:05", "1:02:09". */
export function duration(seconds: number) {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = String(total % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** documentType is the short type printed on a document's icon: PDF, DOCX, XLSX. */
export const documentType = (name: string) => fileExtension(name).slice(0, 4).toUpperCase()

/** documentDetails is the line under a document's name: "PDF • 622 kB". */
export const documentDetails = (file: Pick<FileLike, 'name' | 'size'>) =>
  [documentType(file.name), fileSize(file.size)].filter(Boolean).join(' • ')

/**
 * filePath is where to read a file. With the session, the server's own address never expires, unlike the
 * signed one that comes in the message; a file still being sent is on the phone.
 */
export const filePath = (file: Pick<FileLike, 'uuid' | 'url'>) =>
  file.uuid ? `/uploads/${file.uuid}` : file.url

export const thumbnailPath = (file: Pick<FileLike, 'uuid' | 'url'>) =>
  file.uuid ? `/uploads/thumb_${file.uuid}` : file.url

/** pictureSource is what an image needs to show a file, from the server or from the phone. */
export const pictureSource = (path: string) =>
  /^(\/|https?:)/i.test(path) ? fileSource(path) : { uri: path }

/** fileKind names a file for who does not see it. */
export function fileKind(file: Pick<FileLike, 'content_type'>) {
  if (isPicture(file)) return t('conversation.media.image')
  if (isVideo(file)) return t('conversation.media.video')
  if (isAudio(file)) return t('conversation.media.audio')
  return t('conversation.media.document')
}
