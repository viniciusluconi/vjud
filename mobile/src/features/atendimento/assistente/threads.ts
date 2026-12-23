import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { isApiError, isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { AIThread, AIThreadMessage, UUID } from '@/api/types/atendimento'
import { events } from '@/realtime/events'
import { onSignOut } from '@/session'
import { useSession } from '@/session/store'
import { mergeMessages, threadMeta, type ThreadAction } from '@/shared/atendimento'
import { isMine } from './thread'

// The threads between the AI assistants and the team. The rows over the list of conversations and each
// thread's own screen read the same cache, which the server's events keep up to date.

const BASE = '/api/v1/ai/threads'
const PAGE_SIZE = 40
// The counts come from the server; after several messages in a row, one read settles them.
const COUNT_DELAY = 600

export const threadKeys = {
  all: ['ia'] as const,
  list: ['ia', 'conversas'] as const,
  messages: (assistant: number) => ['ia', assistant, 'mensagens'] as const,
  open: (assistant: number) => ['ia', assistant, 'pendencias'] as const
}

/** Every thread, with what was not read and what waits for the team. Needs `conversations:read_all`. */
export const threadsQuery = queryOptions({
  queryKey: threadKeys.list,
  queryFn: ({ signal }) => api.get<AIThread[]>(BASE, { signal })
})

/** The messages of a thread. The first page is the newest; each page comes oldest first. */
export const threadMessagesQuery = (assistant: number) =>
  infiniteQueryOptions({
    queryKey: threadKeys.messages(assistant),
    queryFn: ({ pageParam, signal }) =>
      api.get<AIThreadMessage[]>(`${BASE}/${assistant}/messages`, {
        query: { limit: PAGE_SIZE, before_id: pageParam },
        signal
      }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => (page.length < PAGE_SIZE ? undefined : page[0]?.id)
  })

/** What waits in a thread: requests, messages to confirm and scheduled returns. */
export const openItemsQuery = (assistant: number) =>
  queryOptions({
    queryKey: threadKeys.open(assistant),
    queryFn: ({ signal }) => api.get<AIThreadMessage[]>(`${BASE}/${assistant}/open`, { signal })
  })

// ---------------------------------------------------------------- what the person does

interface Attempt {
  content: string
  replyTo?: UUID
  /** The last message there was before it. */
  after: number
}

/** What was sent and got no answer, by assistant: it may be in the thread. */
const doubts = new Map<number, Attempt>()
onSignOut(() => doubts.clear())

/**
 * sendToThread writes to the assistant. The server keeps the message before it answers, so the thread says whether
 * one whose answer was lost arrived. It is looked for at once, and again before the person sends the same thing.
 */
export async function sendToThread(assistant: number, content: string, replyTo?: UUID) {
  const doubt = doubts.get(assistant)
  const again = doubt?.content === content && doubt.replyTo === replyTo
  if (again && (await arrived(assistant, doubt))) return
  const attempt = again ? doubt : { content, replyTo, after: lastIdOf(assistant) }
  try {
    const message = await api.post<AIThreadMessage>(`${BASE}/${assistant}/messages`, {
      content,
      reply_to: replyTo ?? ''
    })
    doubts.delete(assistant)
    putMessage(message)
    refreshCounts()
  } catch (error) {
    if (!isUncertain(error)) throw error
    doubts.set(assistant, attempt)
    if (!(await arrived(assistant, attempt).catch(() => false))) throw error
  }
}

const lastIdOf = (assistant: number) =>
  queryClient.getQueryData(threadMessagesQuery(assistant).queryKey)?.pages[0]?.at(-1)?.id ?? 0

/** arrived reads the thread again and looks for what was sent. */
async function arrived(assistant: number, { content, replyTo, after }: Attempt) {
  const { queryKey } = threadMessagesQuery(assistant)
  await queryClient.refetchQueries({ queryKey }, { throwOnError: true })
  const me = useSession.getState().agent?.id
  const there = queryClient
    .getQueryData(queryKey)
    ?.pages[0]?.some(
      (message) =>
        message.id > after &&
        isMine(message, me) &&
        message.content === content &&
        threadMeta(message).reply_to?.uuid === replyTo
    )
  if (!there) return false
  doubts.delete(assistant)
  refreshCounts()
  return true
}

export async function actOnThread(assistant: number, uuid: UUID, action: ThreadAction) {
  try {
    putMessage(
      await api.post<AIThreadMessage>(`${BASE}/${assistant}/messages/${uuid}/action`, { action })
    )
    refreshCounts()
  } catch (error) {
    // Someone else decided before, or the answer was lost: show the message as it is now.
    if (isUncertain(error) || (isApiError(error) && error.status === 409)) reloadThread(assistant)
    throw error
  }
}

/** markThreadRead tells the server up to where the person has read, and clears the count at once. */
export async function markThreadRead(assistant: number, lastId: number) {
  const thread = queryClient
    .getQueryData(threadsQuery.queryKey)
    ?.find((item) => item.assistant_id === assistant)
  if (!thread || (!thread.unread && lastId <= thread.last_read_id)) return
  queryClient.setQueryData(threadsQuery.queryKey, (threads) =>
    threads?.map((item) =>
      item.assistant_id === assistant ? { ...item, unread: 0, last_read_id: lastId } : item
    )
  )
  try {
    await api.put(`${BASE}/${assistant}/read`, { last_read_id: lastId })
  } catch {
    // The count comes back with the next read of the threads.
  }
}

const reloadThread = (assistant: number) =>
  void queryClient.invalidateQueries({ queryKey: ['ia', assistant] })

// ---------------------------------------------------------------- live

function putMessage(message: AIThreadMessage) {
  const { queryKey } = threadMessagesQuery(message.assistant_id)
  queryClient.setQueryData(queryKey, (data) => {
    if (!data) return data
    const page = data.pages.findIndex((items) => items.some((item) => item.uuid === message.uuid))
    // A change in a message older than what is loaded shows when the person gets there.
    if (page < 0 && message.id < (data.pages.at(-1)?.[0]?.id ?? 0)) return data
    // A new message belongs to the first page, which is the newest.
    const at = Math.max(0, page)
    return {
      ...data,
      pages: data.pages.map((items, index) =>
        index === at ? mergeMessages(items, [message]) : items
      )
    }
  })
  // An answer already on its way may have left before the message changed.
  if (queryClient.isFetching({ queryKey })) void queryClient.invalidateQueries({ queryKey })
}

let counting: ReturnType<typeof setTimeout> | undefined

function refreshCounts() {
  clearTimeout(counting)
  counting = setTimeout(() => {
    void queryClient.invalidateQueries({ queryKey: threadKeys.list })
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[0] === 'ia' && queryKey[2] === 'pendencias'
    })
  }, COUNT_DELAY)
}

/** watchThreads keeps the threads up to date while the person is signed in. */
export function watchThreads() {
  const onMessage = (message: Record<string, unknown>) => {
    putMessage(message as unknown as AIThreadMessage)
    refreshCounts()
  }
  const onReconnected = () => void queryClient.invalidateQueries({ queryKey: threadKeys.all })
  events.on('ai_thread_message', onMessage)
  events.on('ai_thread_message_update', onMessage)
  events.on('reconnected', onReconnected)
  return () => {
    clearTimeout(counting)
    events.off('ai_thread_message', onMessage)
    events.off('ai_thread_message_update', onMessage)
    events.off('reconnected', onReconnected)
  }
}
