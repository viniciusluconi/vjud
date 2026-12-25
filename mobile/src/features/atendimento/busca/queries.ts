import { infiniteQueryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import type {
  ContactSearchResult,
  ConversationResult,
  CursorPage,
  MessageResult,
  SearchSort
} from '@/api/types/atendimento'
import { askLastMessages } from '../lista/lastMessages'

/** The server refuses shorter terms. */
export const MIN_LENGTH = 3
/** The server gives no more contacts than these, in no order, and has no way to ask for the others. */
export const MAX_CONTACTS = 15
const PAGE_SIZE = 30

/** Every search in memory. */
export const searchKey = ['busca'] as const

export interface Search {
  term: string
  sort: SearchSort
  filters: string | undefined
}

/** Results of another term stay on the screen until the new ones arrive, but not the ones of other filters. */
const search = <T>(
  /** The kind, the term, the order and the filters. */
  key: readonly unknown[],
  enabled: boolean,
  read: (cursor: string, signal: AbortSignal) => Promise<CursorPage<T>>
) =>
  infiniteQueryOptions({
    queryKey: [...searchKey, ...key],
    queryFn: ({ pageParam, signal }) => read(pageParam, signal),
    initialPageParam: '',
    getNextPageParam: (page) => page.next_cursor || undefined,
    enabled,
    placeholderData: (before, query) =>
      query?.queryKey[searchKey.length + 3] === key[3] ? before : undefined
  })

const inConversations =
  <T>(kind: 'conversations' | 'messages', onRead?: (page: CursorPage<T>) => void) =>
  ({ term, sort, filters }: Search, allowed: boolean) =>
    search<T>(
      [kind, term, sort, filters],
      allowed && term.length >= MIN_LENGTH,
      async (cursor, signal) => {
        const page = await api.get<CursorPage<T>>(`/api/v1/search/${kind}`, {
          query: { query: term, page_size: PAGE_SIZE, sort, cursor: cursor || undefined, filters },
          signal
        })
        onRead?.(page)
        return page
      }
    )

export const conversationSearch = inConversations<ConversationResult>(
  'conversations',
  // As the rows of a list, they show how far their last message got.
  ({ results }) => askLastMessages(results.map(({ uuid }) => uuid))
)
export const messageSearch = inConversations<MessageResult>('messages')

/** searchInConversation finds messages of a single conversation, where one letter is enough. */
export const searchInConversation = (uuid: string, term: string) =>
  search<MessageResult>(['conversation', term, 'newest', uuid], term !== '', (cursor, signal) =>
    api.get('/api/v1/search/messages', {
      query: {
        query: term,
        conversation_uuid: uuid,
        page_size: PAGE_SIZE,
        cursor: cursor || undefined
      },
      signal
    })
  )

/** contactSearch finds contacts by name, e-mail or phone. */
export const contactSearch = (term: string, allowed: boolean) =>
  search<ContactSearchResult>(
    ['contacts', term],
    allowed && term.length >= MIN_LENGTH,
    async (_, signal) => {
      const results = await api.get<ContactSearchResult[]>('/api/v1/contacts/search', {
        query: { query: term },
        signal
      })
      return {
        results,
        per_page: MAX_CONTACTS,
        has_more: results.length >= MAX_CONTACTS,
        next_cursor: ''
      }
    }
  )
