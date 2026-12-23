import { createVideoPlayer, type VideoThumbnail } from 'expo-video'

import { filePath, pictureSource, type FileLike } from './attachments'
import { fileReader } from './fileReader'

/** The first frame of a video and its length, shown while it is not playing. */
interface Poster {
  image: VideoThumbnail
  seconds: number
}

const KEPT = 30
const MAX_SIZE = 1000

async function read(file: FileLike): Promise<Poster> {
  const player = createVideoPlayer(pictureSource(filePath(file)))
  try {
    const seconds = await new Promise<number>((resolve, reject) => {
      player.addListener('sourceLoad', ({ duration }) => resolve(duration))
      player.addListener('statusChange', ({ status, error }) => {
        if (status === 'error') reject(new Error(error?.message))
      })
    })
    const [image] = await player.generateThumbnailsAsync(0.1, {
      maxWidth: MAX_SIZE,
      maxHeight: MAX_SIZE
    })
    if (!image) throw new Error('no frame')
    return { image, seconds }
  } finally {
    player.release()
  }
}

/** useVideoPoster gives the poster once it is known. */
export const { useRead: useVideoPoster } = fileReader(read, KEPT)
