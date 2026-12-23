import { router } from 'expo-router'
import { create } from 'zustand'

import { routes } from '@/navigation/routes'

/** A photo or a video, to be seen over the whole screen. */
export interface MediaItem {
  /** Where it is in the server, or a full address. */
  path: string
  kind: 'image' | 'video'
  name: string
  /** A smaller picture, shown while the full one loads. */
  thumbnail?: string
  /** Under the picture: what was written with it, as WhatsApp formats it. */
  caption?: string
  author?: string
  /** When it was sent: a date of the server, written here as "hoje às 14:50", or a text already written. */
  date?: string
}

interface MediaState {
  items: MediaItem[]
  index: number
}

export const useMedia = create<MediaState>(() => ({ items: [], index: 0 }))

/** openMedia shows the photos and videos of a conversation, starting at one of them. */
export function openMedia(items: MediaItem[], index: number) {
  useMedia.setState({ items, index: Math.max(0, index) })
  router.navigate(routes.media())
}
