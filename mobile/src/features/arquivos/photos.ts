import * as Clipboard from 'expo-clipboard'
import { File } from 'expo-file-system'
import { Linking } from 'react-native'

import { t } from '@/i18n'
import { toast } from '@/ui/toast'
import { saveToPhotos } from '../../../modules/visualizador'
import { downloadFile, type ServerFile } from './files'
import type { MediaItem } from './media'

/** savePhotos puts photos and videos of the server in the iPhone's Photos, one after the other. False when it may not. */
export async function savePhotos(
  items: Pick<MediaItem, 'path' | 'name' | 'kind'>[],
  options?: { signal?: AbortSignal }
) {
  for (const item of items) {
    const file = await downloadFile(item, options)
    if (await saveToPhotos(file, item.kind === 'video')) continue
    toast.warning(t('app.media.notAllowed'), {
      label: t('app.action.openSettings'),
      onPress: () => void Linking.openSettings()
    })
    return false
  }
  const count = items.length
  if (count > 1) toast.success(t('app.media.saved', { count }, count))
  else
    toast.success(t(items[0]?.kind === 'video' ? 'app.media.videoSaved' : 'app.media.photoSaved'))
  return true
}

/** copyPhoto copies a picture of the server, to be put in another app. */
export async function copyPhoto(file: ServerFile) {
  await Clipboard.setImageAsync(await new File(await downloadFile(file)).base64())
  toast.success(t('globals.messages.copied'))
}
