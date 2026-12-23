import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  type InfiniteData
} from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ContactFull, ContactNote, ISODate, Page } from '@/api/types/atendimento'

export const BASE = '/api/v1/contacts'

/** The server refuses shorter terms, and the web does not send them. */
export const MIN_TERM = 3
const PAGE_SIZE = 30
// Nothing announces a change made by someone else; coming back from a contact does not read every page again.
const LIST_KEPT = 60_000

/** A row of the list. It comes without the phone number. */
export interface ContactListItem {
  id: number
  type: 'contact' | 'visitor'
  first_name: string
  last_name: string
  email: string | null
  /** False when blocked. */
  enabled: boolean
  avatar_url: string | null
  external_user_id: string | null
  created_at: ISODate
}

export interface ContactOrder {
  field: 'users.created_at' | 'users.email'
  direction: 'asc' | 'desc'
}

export const contactKeys = {
  lists: ['contatos', 'lista'] as const,
  one: (id: number) => ['contatos', id] as const,
  notes: (id: number) => ['contatos', id, 'notas'] as const
}

const filterFor = (term: string) =>
  JSON.stringify({
    logic: 'OR',
    rules: ['email', 'phone_number', 'full_name'].map((field) => ({
      model: 'users',
      field,
      operator: 'ilike',
      value: term
    }))
  })

export const contactsQuery = (typed: string, { field, direction }: ContactOrder) => {
  const term = typed.trim().length < MIN_TERM ? '' : typed.trim()
  return infiniteQueryOptions({
    queryKey: [...contactKeys.lists, term, field, direction],
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<ContactListItem>>(BASE, {
        query: {
          page: pageParam,
          page_size: PAGE_SIZE,
          order_by: field,
          order: direction,
          filters: term ? filterFor(term) : undefined
        },
        signal
      }),
    initialPageParam: 1,
    getNextPageParam: ({ page, total_pages: pages }) => (page < pages ? page + 1 : undefined),
    staleTime: LIST_KEPT,
    // The contacts of the last search stay on the screen until the new ones arrive.
    placeholderData: keepPreviousData
  })
}

export const contactQuery = (id: number) =>
  queryOptions({
    queryKey: contactKeys.one(id),
    queryFn: ({ signal }) => api.get<ContactFull>(`${BASE}/${id}`, { signal }),
    enabled: id > 0
  })

export const contactNotesQuery = (id: number) =>
  queryOptions({
    queryKey: contactKeys.notes(id),
    queryFn: ({ signal }) => api.get<ContactNote[]>(`${BASE}/${id}/notes`, { signal }),
    enabled: id > 0
  })

/** knownContact finds in the lists what is already known of a contact, to open their page at once. */
export function knownContact(id: number): ContactListItem | undefined {
  const lists = queryClient.getQueriesData<InfiniteData<Page<ContactListItem>>>({
    queryKey: contactKeys.lists
  })
  for (const [, data] of lists) {
    for (const page of data?.pages ?? []) {
      const row = page.results.find((contact) => contact.id === id)
      if (row) return row
    }
  }
  return undefined
}
