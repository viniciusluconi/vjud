import type { JunoFile, JunoMessage } from '@/api/types/juno'
import type { MediaItem } from '@/features/arquivos/media'
import { t } from '@/i18n'
import { isVideo } from '@/shared/atendimento'
import { filePath, thumbnailPath } from '../atendimento/conversa/attachments'

/** mediaItem is a photo or a video that the person sent to Juno, to be seen over the whole screen. */
export const mediaItem = (file: JunoFile, message?: JunoMessage): MediaItem => ({
  path: filePath(file),
  kind: isVideo(file) ? 'video' : 'image',
  name: file.name,
  thumbnail: isVideo(file) ? undefined : thumbnailPath(file),
  caption: message?.content.trim() || undefined,
  author: t('globals.terms.you'),
  date: message?.created_at ?? file.created_at
})
