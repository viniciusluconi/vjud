import { queryOptions, type InfiniteData } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type {
  Conversation,
  ConversationListItem,
  Draft,
  Inbox,
  Page,
  Priority,
  Tag
} from '@/api/types/atendimento'
import { merge } from '@/lib/merge'

// What the screens of the service area read in common. Each list, the open conversation and its details use the
// same cache, so a change made in one shows in the others.

const BASE = '/api/v1'
const KEPT = 5 * 60_000

export const conversationKeys = {
  /** Every list of conversations. Each is an infinite query of `Page<ConversationListItem>`. */
  lists: ['conversas'] as const,
  /** Everything about every conversation that was opened. */
  opened: ['conversa'] as const,
  /** Everything about one conversation. */
  one: (uuid: string) => ['conversa', uuid] as const,
  detail: (uuid: string) => ['conversa', uuid, 'dados'] as const,
  messages: (uuid: string) => ['conversa', uuid, 'mensagens'] as const,
  sharedMedia: (uuid: string) => ['conversa', uuid, 'midia'] as const
}

export const conversationQuery = (uuid: string) =>
  queryOptions({
    queryKey: conversationKeys.detail(uuid),
    queryFn: ({ signal }) => api.get<Conversation>(`${BASE}/conversations/${uuid}`, { signal }),
    enabled: uuid !== ''
  })

export const inboxesQuery = queryOptions({
  queryKey: ['caixas'],
  queryFn: ({ signal }) => api.get<Inbox[]>(`${BASE}/inboxes`, { signal }),
  staleTime: KEPT
})

export const tagsQuery = queryOptions({
  queryKey: ['etiquetas'],
  queryFn: ({ signal }) => api.get<Tag[]>(`${BASE}/tags`, { signal }),
  staleTime: KEPT
})

export const prioritiesQuery = queryOptions({
  queryKey: ['prioridades'],
  queryFn: async ({ signal }) =>
    (await api.get<Priority[]>(`${BASE}/priorities`, { signal })).sort((a, b) => a.id - b.id),
  staleTime: KEPT
})

/** The office's settings the screens need. A key the server does not send is undefined. */
export interface GeneralSettings {
  'app.site_name'?: string
  'app.root_url'?: string
  'app.timezone'?: string
  /** In MB. */
  'app.max_file_upload_size'?: number
  /** ["*"] takes any. */
  'app.allowed_file_upload_extensions'?: string[]
  /** Missing: shown. */
  'app.show_conversation_subject'?: boolean
  'app.block_assign_away_reassigning'?: boolean
}

export const settingsQuery = queryOptions({
  queryKey: ['ajustes'],
  queryFn: ({ signal }) => api.get<GeneralSettings>(`${BASE}/settings/general`, { signal }),
  staleTime: KEPT
})

/** What the person began to write and did not send, in every conversation. The composer keeps it up to date. */
export const draftsQuery = queryOptions({
  queryKey: ['rascunhos'],
  queryFn: ({ signal }) => api.get<Draft[]>(`${BASE}/drafts`, { signal })
})

type ListData = InfiniteData<Page<ConversationListItem>>

/** patchConversation puts a change into the conversation wherever it is shown: the lists and its own screen. */
export function patchConversation(
  uuid: string,
  change: Partial<Conversation & ConversationListItem>
) {
  queryClient.setQueryData(
    conversationQuery(uuid).queryKey,
    (known) => known && merge(known, change)
  )
  queryClient.setQueriesData<ListData>({ queryKey: conversationKeys.lists }, (data) => {
    if (!data?.pages.some((page) => page.results.some((row) => row.uuid === uuid))) return data
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        results: page.results.map((row) => (row.uuid === uuid ? merge(row, change) : row))
      }))
    }
  })
}

/** findRow finds a conversation in the lists already loaded. */
export function findRow(uuid: string): ConversationListItem | undefined {
  const lists = queryClient.getQueriesData<ListData>({ queryKey: conversationKeys.lists })
  for (const [, data] of lists) {
    for (const page of data?.pages ?? []) {
      const row = page.results.find((item) => item.uuid === uuid)
      if (row) return row
    }
  }
  return undefined
}

/** knownConversation finds what is already in memory about a conversation, to open its screen at once. */
export const knownConversation = (uuid: string): Conversation | ConversationListItem | undefined =>
  queryClient.getQueryData(conversationQuery(uuid).queryKey) ?? findRow(uuid)
