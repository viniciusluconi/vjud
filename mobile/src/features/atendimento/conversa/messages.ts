import { queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { Message, Page } from '@/api/types/atendimento'
import { onSignOut } from '@/session'
import { conversationKeys } from '../queries'

/** What is known of a conversation's messages: from the last one back, without gaps. */
export interface Thread {
  /** The newest first, as the server sends them. */
  messages: Message[]
  /** How many the conversation has. */
  total: number
  /** The newest one that was read in a page. What came by itself after it may have others missing before it. */
  readTo?: Message
}

const PAGE = 30
const REFRESHED = 100

const path = (conversation: string) => `/api/v1/conversations/${conversation}/messages`

const known = (conversation: string) =>
  queryClient.getQueryData<Thread>(conversationKeys.messages(conversation))

const change = (conversation: string, update: (thread: Thread) => Thread) =>
  queryClient.setQueryData<Thread>(
    conversationKeys.messages(conversation),
    (thread) => thread && update(thread)
  )

const newestFirst = (a: Message, b: Message) =>
  Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id

// ---------------------------------------------------------------- what came by itself

// The live connection may tell about a message before the request that brings it has ended, and then the
// answer is the older of the two. What was said meanwhile is put over it.
const news = new Map<string, { at: number; fields: Partial<Message> }>()
const NEWS_KEPT = 200

function remember(uuid: string, fields: Partial<Message>) {
  const before = news.get(uuid)?.fields
  news.delete(uuid)
  news.set(uuid, { at: Date.now(), fields: { ...before, ...fields } })
  if (news.size > NEWS_KEPT) news.delete(news.keys().next().value!)
}

onSignOut(() => news.clear())

function withNews(message: Message, since: number) {
  const update = news.get(message.uuid)
  return update && update.at >= since ? { ...message, ...update.fields } : message
}

// ---------------------------------------------------------------- joining

// A message read again without changes stays the same object, so its bubble is not drawn again. Only the
// addresses of its files differ: they are signed at each reading, for half an hour or more. Before they end, the
// new ones take their place.
const SIGNED_MS = 20 * 60_000
const readAt = new WeakMap<Message, number>()
const isFresh = (message: Message) => Date.now() - (readAt.get(message) ?? 0) < SIGNED_MS

const isSame = (a: Message, b: Message) =>
  a.updated_at === b.updated_at &&
  a.status === b.status &&
  a.wa_linked === b.wa_linked &&
  JSON.stringify(a.meta) === JSON.stringify(b.meta)

function join(before: Message[], arrived: Message[]) {
  const all = new Map(before.map((message) => [message.uuid, message]))
  for (const message of arrived) {
    const old = all.get(message.uuid)
    if (old && isSame(old, message) && isFresh(old)) continue
    all.set(message.uuid, message)
    readAt.set(message, Date.now())
  }
  return [...all.values()].sort(newestFirst)
}

/** joinNewest puts the first page over what was known. */
export function joinNewest(thread: Thread | undefined, page: Page<Message>): Thread {
  const { results, total } = page
  const before = thread?.messages ?? []
  const uuids = new Set(results.map((message) => message.uuid))
  // So much arrived while nobody was listening that there is a gap: what is before it is read again when the
  // person goes back to it.
  const readTo = thread?.readTo
  const continues = (message: Message) =>
    uuids.has(message.uuid) && (!readTo || newestFirst(message, readTo) >= 0)
  const gap = results.length >= page.per_page && !before.some(continues)
  const oldest = results.at(-1)
  const kept = gap && oldest ? before.filter((message) => newestFirst(message, oldest) < 0) : before
  const messages = join(kept, results)
  return { messages, total: Math.max(total, messages.length), readTo: results[0] ?? readTo }
}

// ---------------------------------------------------------------- reading

async function readPage(
  conversation: string,
  page: number,
  size: number,
  signal?: AbortSignal
): Promise<Page<Message>> {
  const since = Date.now()
  const answer = await api.get<Page<Message>>(path(conversation), {
    query: { page, page_size: size },
    signal
  })
  return { ...answer, results: answer.results.map((message) => withNews(message, since)) }
}

export const threadQuery = (conversation: string) =>
  queryOptions({
    queryKey: conversationKeys.messages(conversation),
    queryFn: async ({ signal }): Promise<Thread> => {
      const loaded = known(conversation)?.messages.length ?? 0
      const size = Math.min(Math.max(loaded, PAGE), REFRESHED)
      const page = await readPage(conversation, 1, size, signal)
      return joinNewest(known(conversation), page)
    },
    // The live connection only follows the open conversation: whenever it opens, it is read again.
    staleTime: 0
  })

export const hasOlder = (thread: Thread | undefined) =>
  thread !== undefined && thread.messages.length < thread.total

const loading = new Map<string, Promise<void>>()
onSignOut(() => loading.clear())

/** loadOlder brings the messages before the ones that are known. */
export function loadOlder(conversation: string): Promise<void> {
  const running = loading.get(conversation)
  if (running) return running
  const load = readOlder(conversation).finally(() => loading.delete(conversation))
  loading.set(conversation, load)
  return load
}

function isKnown(conversation: string, messages: Message[]) {
  const uuids = knownMessages(conversation)
  return messages.every(({ uuid }) => uuids.has(uuid))
}

async function readOlder(conversation: string) {
  const thread = known(conversation)
  if (!thread || !hasOlder(thread)) return
  // Pages count from the newest message. The one where the known ones end overlaps them, so what arrived
  // meanwhile never leaves a gap.
  let number = Math.floor(thread.messages.length / PAGE) + 1
  let page = await readPage(conversation, number, PAGE)
  // So much arrived that this stretch is all known: the older ones went one page further.
  while (page.results.length >= PAGE && isKnown(conversation, page.results)) {
    page = await readPage(conversation, ++number, PAGE)
  }
  change(conversation, (now) => {
    const { messages: before, total } = now
    const messages = join(before, page.results)
    // A page without anything new is the end, whatever the count says.
    const more = messages.length > before.length
    return {
      ...now,
      messages,
      total: more ? Math.max(total, messages.length) : messages.length
    }
  })
}

// ---------------------------------------------------------------- changing

/**
 * mergeMessage puts a message into its conversation's thread: a new one goes to its place, and a known one
 * is updated.
 */
export function mergeMessage(conversation: string, message: Message, since = 0) {
  change(conversation, (thread) => {
    const messages = join(thread.messages, [withNews(message, since)])
    return { ...thread, messages, total: thread.total + messages.length - thread.messages.length }
  })
}

/** patchMessage changes fields of a message that is in the thread. */
export function patchMessage(conversation: string, uuid: string, fields: Partial<Message>) {
  change(conversation, (thread) => ({
    ...thread,
    messages: thread.messages.map((message) =>
      message.uuid === uuid ? { ...message, ...fields } : message
    )
  }))
}

/** knownMessages are the messages the thread already has. */
export const knownMessages = (conversation: string): ReadonlySet<string> =>
  new Set(known(conversation)?.messages.map(({ uuid }) => uuid))

/** findMessage is a message as the thread has it now. */
export const findMessage = (conversation: string, uuid: string) =>
  known(conversation)?.messages.find((message) => message.uuid === uuid)

/** receiveUpdate applies what the server said about a message, known or still being read. */
export function receiveUpdate(conversation: string, uuid: string, fields: Partial<Message>) {
  remember(uuid, fields)
  patchMessage(conversation, uuid, fields)
}

/** readMessage brings one message the server announced. */
export async function readMessage(conversation: string, uuid: string) {
  const since = Date.now()
  mergeMessage(conversation, await api.get<Message>(`${path(conversation)}/${uuid}`), since)
}

/** refreshThread reads the newest messages again, when something may have been missed. */
export const refreshThread = (conversation: string) =>
  queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversation) })
