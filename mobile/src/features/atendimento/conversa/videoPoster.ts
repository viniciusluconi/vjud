import { createVideoPlayer, type VideoThumbnail } from 'expo-video'
import { useEffect, useState } from 'react'

import { onSignOut } from '@/session'
import { filePath, pictureSource, type FileLike } from './attachments'

/** The first frame of a video and its length, shown while it is not playing. */
interface Poster {
  image: VideoThumbnail
  seconds: number
}

const KEPT = 30
const MAX_SIZE = 1000
const posters = new Map<string, Promise<Poster>>()

async function read(path: string): Promise<Poster> {
  const player = createVideoPlayer(pictureSource(path))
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

function posterOf(path: string) {
  let poster = posters.get(path)
  if (!poster) {
    poster = read(path)
    posters.set(path, poster)
    // One that failed is tried again the next time it comes to the screen.
    poster.catch(() => posters.delete(path))
    if (posters.size > KEPT) posters.delete(posters.keys().next().value!)
  }
  return poster
}

onSignOut(() => posters.clear())

/** useVideoPoster gives the poster once it is known. */
export function useVideoPoster(file: FileLike, video: boolean) {
  const [poster, setPoster] = useState<Poster>()
  const path = filePath(file)
  useEffect(() => {
    if (!video) return
    let current = true
    posterOf(path).then(
      (found) => {
        if (current) setPoster(found)
      },
      () => undefined
    )
    return () => {
      current = false
    }
  }, [path, video])
  return poster
}
