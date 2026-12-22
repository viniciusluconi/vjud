import type { Message } from '@/api/types/atendimento'
import { openFile } from '@/features/arquivos/files'
import { openMedia, type MediaItem } from '@/features/arquivos/media'
import { t } from '@/i18n'
import {
  filePath,
  isPicture,
  isVideo,
  listedFiles,
  thumbnailPath,
  type FileLike
} from './attachments'
import { authorName, isDeleted, messageText } from './messageActions'

// A photo opens among the others of the conversation, the oldest first.

const isMedia = (file: FileLike) => isPicture(file) || isVideo(file)
const isStickerFile = (file: FileLike) => file.content_type.toLowerCase().startsWith('image/webp')

const senderName = (message: Message, me: number | undefined) =>
  message.type === 'outgoing' && message.sender_id === me
    ? t('globals.terms.you')
    : authorName(message)

function mediaItem(message: Message, file: FileLike, me: number | undefined): MediaItem {
  return {
    path: filePath(file),
    kind: isVideo(file) ? 'video' : 'image',
    name: file.name,
    thumbnail: isPicture(file) ? thumbnailPath(file) : undefined,
    caption: messageText(message).trim() || undefined,
    author: senderName(message, me),
    date: message.created_at
  }
}

/** galleryOf lists the photos and videos of a conversation. Stickers, notes and deleted messages stay out. */
export const galleryOf = (messages: Message[], me: number | undefined) =>
  [...messages]
    .reverse()
    .filter((message) => !message.private && !isDeleted(message))
    .flatMap((message) =>
      listedFiles(message.attachments)
        .filter((file) => isMedia(file) && !isStickerFile(file))
        .map((file) => mediaItem(message, file, me))
    )

/** openAttachment shows a file of a message: a photo or a video over the whole screen, a document in the viewer. */
export function openAttachment(
  message: Message,
  file: FileLike,
  { messages, me }: { messages: Message[]; me: number | undefined }
) {
  const path = filePath(file)
  if (!isMedia(file)) {
    openFile({ name: file.name, path })
    return
  }
  const gallery = galleryOf(messages, me)
  const index = gallery.findIndex((item) => item.path === path)
  if (index >= 0) {
    openMedia(gallery, index)
    return
  }
  // One the gallery leaves out opens with those of its own message.
  const own = listedFiles(message.attachments).filter(isMedia)
  openMedia(
    own.map((item) => mediaItem(message, item, me)),
    Math.max(
      0,
      own.findIndex((item) => filePath(item) === path)
    )
  )
}
