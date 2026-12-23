import type { SharedFile, SharedLink } from '@/api/types/atendimento'
import { openFile } from '@/features/arquivos/files'
import { openMedia, type MediaItem } from '@/features/arquivos/media'
import { t } from '@/i18n'
import { useSession } from '@/session/store'
import { isVideo } from '@/shared/atendimento'
import { filePath, isMedia, thumbnailPath } from '../conversa/attachments'

/** senderOf names who sent a file or a link. */
export const senderOf = ({
  type,
  sender_id: sender,
  sender_name: name
}: SharedFile | SharedLink) =>
  type === 'outgoing' && sender === useSession.getState().agent?.id ? t('globals.terms.you') : name

const mediaItem = (file: SharedFile): MediaItem => ({
  path: filePath(file.attachment),
  kind: isVideo(file.attachment) ? 'video' : 'image',
  name: file.attachment.name,
  thumbnail: isVideo(file.attachment) ? undefined : thumbnailPath(file.attachment),
  author: senderOf(file),
  date: file.created_at
})

/** openShared opens a file: a photo or video with the others of the conversation around it, oldest first. */
export function openShared(file: SharedFile, media: SharedFile[]) {
  if (!isMedia(file.attachment)) {
    openFile({ name: file.attachment.name, path: filePath(file.attachment) })
    return
  }
  const gallery = media.toReversed()
  openMedia(gallery.map(mediaItem), gallery.indexOf(file))
}
