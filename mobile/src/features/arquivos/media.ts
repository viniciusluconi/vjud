import { create } from 'zustand'

import { router } from 'expo-router'
import { routes } from '@/navigation/routes'

/** A photo or a video, to be seen over the whole screen. */
export interface MediaItem {
  /** Where it is in the server, or a full address. */
  path: string
  kind: 'image' | 'video'
  name: string
  /** A smaller picture, shown while the full one loads. */
  thumbnail?: string
  /** Under the picture: its caption, who sent it and when. */
  caption?: string
  author?: string
  date?: string
}

interface MediaState {
  items: MediaItem[]
  index: number
}

export const useMedia = create<MediaState>(() => ({ items: [], index: 0 }))

/** openMedia shows the photos and videos of a conversation, starting at one of them. */
export function openMedia(items: MediaItem[], index: number) {
  useMedia.setState({ items, index })
  router.push(routes.media())
}
