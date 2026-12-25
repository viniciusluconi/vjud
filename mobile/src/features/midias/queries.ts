import { infiniteQueryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { CursorPage, SharedItem } from '@/api/types/atendimento'

// The photos, videos, documents and links of every conversation the person reads. Needs `messages:read`.

export type SharedKind = 'media' | 'docs' | 'links'

export interface SharedSearch {
  kind: SharedKind
  /** In who sent it, in what was written with it and in the name of the file. */
  term: string
  sentBy: '' | 'me' | 'others'
  sort: 'newest' | 'oldest' | 'largest'
}

const PAGE_SIZE = 60
// Messages arrive all the time: coming back from one of them does not read every page again.
const KEPT = 60_000

export const sharedItemsQuery = ({ kind, term, sentBy, sort }: SharedSearch) =>
  infiniteQueryOptions({
    queryKey: ['midias', kind, term, sentBy, sort],
    queryFn: ({ pageParam, signal }) =>
      api.get<CursorPage<SharedItem>>('/api/v1/shared-files', {
        query: {
          kind,
          q: term || undefined,
          sent_by: sentBy || undefined,
          sort,
          cursor: pageParam || undefined,
          page_size: PAGE_SIZE
        },
        signal
      }),
    initialPageParam: '',
    getNextPageParam: ({ has_more: more, next_cursor: next }) => (more && next) || undefined,
    staleTime: KEPT,
    // What was found before stays until the next answer, but not under another tab.
    placeholderData: (before, query) => (query?.queryKey[1] === kind ? before : undefined)
  })
