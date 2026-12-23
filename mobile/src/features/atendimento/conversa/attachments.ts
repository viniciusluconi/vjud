import { fileSource } from '@/api/client'
import type { Attachment } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { documentMeta, isAudio, isPicture, isVideo } from '@/shared/atendimento'

// How a message's files are laid out, as in WhatsApp: photos and videos as media, recordings as a player and
// everything else as a document.

/** What is shown of a file: one of a message or one still on its way out of the phone. */
export type FileLike = Pick<Attachment, 'name' | 'content_type' | 'size' | 'uuid' | 'url'>

/** fileKey tells one file from another. One still on its way out of the phone only has an address. */
export const fileKey = (file: Pick<FileLike, 'uuid' | 'url'>) => file.uuid || file.url

/** Larger ones are not brought to the phone only to show what is in them. */
export const PREVIEW_MAX_BYTES = 25 * 1024 * 1024

/** listedFiles leaves out the pictures that are inside the text. */
export const listedFiles = <T extends { disposition: string }>(files: T[] | null | undefined) =>
  (files ?? []).filter((file) => file.disposition !== 'inline')

export const isMedia = (file: Pick<FileLike, 'content_type'>) => isPicture(file) || isVideo(file)

/** groupFiles is not the web's, which would leave the iPhone's photos among the documents. */
export const groupFiles = <T extends Pick<FileLike, 'content_type'>>(files: T[]) => ({
  media: files.filter(isMedia),
  audio: files.filter(isAudio),
  documents: files.filter((file) => !isMedia(file) && !isAudio(file))
})

/** documentDetails is the line under a document's name: "3 páginas • PDF • 622 kB", or without the pages. */
export function documentDetails(file: Pick<FileLike, 'name' | 'size'>, pages = 0) {
  const options = {
    locale: 'pt-BR',
    pages,
    pageLabel: (count: number) => t('conversation.document.pages', { count }, count)
  } as const
  return documentMeta(file, options).join(' • ')
}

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
