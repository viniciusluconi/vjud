import { fileSource } from '@/api/client'
import { openMedia } from '@/features/arquivos/media'
import { t } from '@/i18n'
import type { Picture } from './html'

/**
 * pictureSource is what an image needs to show an address found in a text. Each answer of the server signs the
 * same picture again; without the signature it is not read twice.
 */
export function pictureSource(address: string) {
  const source = fileSource(address)
  if (!source) return null
  const plain = source.uri.replace(/[?&](?:sig|exp|x-amz-[a-z-]+)=[^&]*/gi, '')
  const signedIn = Object.keys(source.headers).length > 0
  return { uri: signedIn ? plain : source.uri, headers: source.headers, cacheKey: plain }
}

/** openPictures shows the pictures of a text over the whole screen, from one of them. */
export const openPictures = (pictures: Picture[], index: number) =>
  openMedia(
    pictures.map(({ address, label }) => ({
      path: pictureSource(address)?.uri ?? address,
      kind: 'image',
      name: label || t('conversation.media.image')
    })),
    index
  )
