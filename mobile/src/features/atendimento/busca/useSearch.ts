import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult
} from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import { useEffect, useState } from 'react'

import { queryClient } from '@/api/queries'
import type { ContactSearchResult, CursorPage, MessageResult } from '@/api/types/atendimento'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { useAgent, useCan } from '@/session/store'
import { loadedRows, type RowItem } from '../lista/listData'
import { inboxLists, teamLists } from '../lista/lists'
import { conversationKeys } from '../queries'
import { filtersParam, type SearchFilters } from './filters'
import { joinConversations } from './found'
import { isIn } from './Highlighted'
import { contactSearch, conversationSearch, messageSearch, MIN_LENGTH } from './queries'

export type Kind = 'conversations' | 'contacts' | 'messages'

type Search<T> = UseInfiniteQueryResult<InfiniteData<CursorPage<T>>>

/** What there is to show of a kind, and the search in the server behind it. */
export interface Results<T> {
  items: T[]
  /** The server has others, or may have. */
  hasMore: boolean
  /** Everywhere it could be was looked at, and there is nothing. */
  isEmpty: boolean
  /** Of the search, and not of the next page. */
  error: Error | null
  query: Search<unknown>
}

/** useKinds are the kinds of result the person may read, in the order they are shown. */
export function useKinds(): Kind[] {
  const agent = useAgent()
  const canSearch = useCan('conversations:read')
  const hasLists = inboxLists(agent).length + teamLists(agent).length > 0
  const allowed: Record<Kind, boolean> = {
    conversations: canSearch || hasLists,
    contacts: useCan('contacts:read'),
    messages: useCan('messages:read')
  }
  return (Object.keys(allowed) as Kind[]).filter((kind) => allowed[kind])
}

/**
 * useLoadedRows are the conversations of the lists in memory, as the server's events change them. Under another screen
 * they stay as they were, and are read again when it leaves.
 */
function useLoadedRows(subscribed: boolean) {
  const [rows, setRows] = useState(loadedRows)
  const [wasSubscribed, setWasSubscribed] = useState(subscribed)
  if (subscribed !== wasSubscribed) {
    setWasSubscribed(subscribed)
    if (subscribed) setRows(loadedRows())
  }
  useEffect(
    () =>
      subscribed
        ? queryClient.getQueryCache().subscribe(({ type, query }) => {
            if (type === 'updated' && query.queryKey[0] === conversationKeys.lists[0])
              setRows(loadedRows())
          })
        : undefined,
    [subscribed]
  )
  return rows
}

/**
 * useSearch looks for what was typed: from the first letter in the conversations of the lists, and in the server once
 * it has enough of them. Each kind of result stands on its own: one may fail alone.
 */
export function useSearch(typed: string, filters: SearchFilters, kinds: Kind[]) {
  const subscribed = useIsFocused()
  const loaded = useLoadedRows(subscribed)
  const canSearch = useCan('conversations:read')
  const term = useDebounced(typed)
  const isLong = typed.length >= MIN_LENGTH
  const { sort } = filters
  const search = { term, filters: filtersParam(filters) }
  const conversations = useInfiniteQuery({
    ...conversationSearch({ ...search, sort }, canSearch),
    subscribed
  })
  const messages = useInfiniteQuery({
    ...messageSearch(
      // The server puts messages in no other order.
      { ...search, sort: sort === 'oldest' ? sort : 'newest' },
      kinds.includes('messages')
    ),
    subscribed
  })
  const contacts = useInfiniteQuery({
    ...contactSearch(term, kinds.includes('contacts')),
    subscribed
  })

  /** What was found for what was typed before stays, while it has what is typed now. */
  function resultsOf<T, Item>(
    query: Search<T>,
    texts: (item: T) => (string | null)[],
    show: (found: T[]) => Item[]
  ): Results<Item> {
    const isOld = term !== typed || query.isPlaceholderData
    const known = (isLong && query.data?.pages.flatMap((page) => page.results)) || []
    const found = isOld
      ? known.filter((item) => texts(item).some((text) => isIn(text, typed)))
      : known
    const items = show(found)
    const error = isLong && !query.isFetchNextPageError ? query.error : null
    // One the person may not ask for stays idle.
    const isWaiting = isOld || (query.isPending && query.fetchStatus !== 'idle')
    return {
      items,
      hasMore: isLong && query.data?.pages.at(-1)?.has_more === true,
      isEmpty: !items.length && !isWaiting && !error,
      error,
      query
    }
  }

  const asked = [
    ...(canSearch ? [conversations] : []),
    ...(kinds.includes('contacts') ? [contacts] : []),
    ...(kinds.includes('messages') ? [messages] : [])
  ]
  const isAsking = asked.some(
    ({ isFetching, isFetchingNextPage }) => isFetching && !isFetchingNextPage
  )
  return {
    /** Enough was typed for the server to be asked. */
    isLong,
    isReading: isLong && asked.length > 0 && (term !== typed || isAsking),
    refresh: () => Promise.all(asked.map((query) => query.refetch())),
    results: {
      conversations: resultsOf(
        conversations,
        ({ contact, reference_number: number }) => [fullName(contact), contact.email, number],
        (found): RowItem[] => joinConversations(loaded, found, typed, filters)
      ),
      contacts: resultsOf<ContactSearchResult, ContactSearchResult>(
        contacts,
        (contact) => [fullName(contact), contact.email, contact.phone_number],
        (found) => found
      ),
      messages: resultsOf<MessageResult, MessageResult>(
        messages,
        ({ snippet }) => [snippet],
        (found) => found
      )
    }
  }
}
