import { queryOptions } from '@tanstack/react-query'
import { useEffect } from 'react'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ContextLink, CustomAttribute, ISODate, SharedMedia } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { events, type ServerEvents } from '@/realtime/events'
import { conversationKeys } from '../queries'

// What only the details of a conversation read. The conversation itself comes from `conversationQuery`.

const KEPT = 5 * 60_000

const path = (uuid: string) => `/api/v1/conversations/${uuid}`

/**
 * useSharedMedia reads the files and links of the whole conversation, not only of the messages on the screen, and
 * again when a message arrives. Needs `messages:read`.
 */
export function useSharedMedia(uuid: string) {
  useEffect(() => {
    const onMessage = ({ conversation_uuid: conversation }: ServerEvents['new_message']) => {
      if (conversation === uuid)
        void queryClient.invalidateQueries({ queryKey: conversationKeys.sharedMedia(uuid) })
    }
    events.on('new_message', onMessage)
    return () => events.off('new_message', onMessage)
  }, [uuid])
  return useScreenQuery({
    queryKey: conversationKeys.sharedMedia(uuid),
    queryFn: ({ signal }) => api.get<SharedMedia>(`${path(uuid)}/shared-media`, { signal })
  })
}

/** The fields the office added to contacts and to conversations. */
export const attributesQuery = queryOptions({
  queryKey: ['atributos'],
  queryFn: ({ signal }) => api.get<CustomAttribute[]>('/api/v1/custom-attributes', { signal }),
  staleTime: KEPT
})

/** Links to the office's other systems, about the contact. */
export const contextLinksQuery = queryOptions({
  queryKey: ['atalhos'],
  queryFn: ({ signal }) => api.get<ContextLink[]>('/api/v1/context-links/active', { signal }),
  staleTime: KEPT
})

export interface PageVisit {
  url: string
  title: string
  time: ISODate
}

/** The pages of the site a visitor of the chat went through. The server keeps the last twenty, for a day. */
export const pageVisitsQuery = (uuid: string) =>
  queryOptions({
    queryKey: [...conversationKeys.one(uuid), 'visitas'],
    queryFn: async ({ signal }) =>
      (await api.get<PageVisit[] | null>(`${path(uuid)}/page-visits`, { signal })) ?? []
  })
