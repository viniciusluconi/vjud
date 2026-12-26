import { queryOptions } from '@tanstack/react-query'
import { create } from 'zustand'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { JunoFile, JunoMessage, JunoPage } from '@/api/types/juno'
import { events, type ServerEvents } from '@/realtime/events'
import { onSignOut } from '@/session'
import {
  filesOf,
  isActive,
  isMine,
  joinNewest,
  mergeMessages,
  newAnswers,
  type Chat
} from './messages'

// The person's own conversation with Juno. The answers are written on the server and come by the live connection,
// whatever screen is open.

const BASE = '/api/v1/juno'
const MESSAGES = `${BASE}/messages`
const PAGE = 40
const EXPORTED = 100
const STARRED = 100
// While an answer is due and nothing arrives by itself for this long, it is asked for.
const SILENCE_MS = 5000

export const junoKeys = {
  all: ['juno'] as const,
  chat: ['juno', 'conversa'] as const,
  files: ['juno', 'arquivos'] as const,
  starred: ['juno', 'favoritas'] as const,
  search: (term: string) => ['juno', 'busca', term] as const
}

interface Attention {
  /** The answers that came while the person had the conversation out of sight. */
  unread: string[]
  inSight: boolean
}

const useAttention = create<Attention>(() => ({ unread: [], inSight: false }))

/** useUnreadAnswers is how many answers the person has not seen. */
export const useUnreadAnswers = () => useAttention(({ unread }) => unread.length)

/** setInSight says whether the person has the conversation before their eyes: then nothing in it is new. */
export const setInSight = (inSight: boolean) =>
  useAttention.setState(({ unread }) => ({ inSight, unread: inSight ? [] : unread }))

function markUnread(answers: JunoMessage[]) {
  if (useAttention.getState().inSight || !answers.length) return
  useAttention.setState(({ unread }) => ({
    unread: [...new Set([...unread, ...answers.map(({ uuid }) => uuid)])]
  }))
}

// ---------------------------------------------------------------- what is known

const known = () => queryClient.getQueryData<Chat>(junoKeys.chat)

const change = (update: (chat: Chat) => Chat) =>
  queryClient.setQueryData<Chat>(junoKeys.chat, (chat) => chat && update(chat))

const patch = (uuid: string, fields: Partial<JunoMessage>) =>
  change((chat) => ({
    ...chat,
    messages: chat.messages.map((message) =>
      message.uuid === uuid ? { ...message, ...fields } : message
    )
  }))

// What was deleted, as something said before it may still be on its way.
const gone = new Set<number>()

// What came by itself while a page was being read, which the page may not have.
const news = new Map<string, { at: number; message: JunoMessage }>()
const NEWS_KEPT = 50

function remember(message: JunoMessage) {
  news.delete(message.uuid)
  news.set(message.uuid, { at: Date.now(), message })
  if (news.size > NEWS_KEPT) news.delete(news.keys().next().value!)
}

const newsSince = (moment: number) =>
  [...news.values()]
    .filter(({ at, message }) => at >= moment && !gone.has(message.id))
    .map(({ message }) => message)

/** receive puts what the server said over what is known. */
function receive(messages: JunoMessage[]) {
  const arrived = messages.filter(({ id }) => !gone.has(id))
  arrived.forEach(remember)
  const before = known()
  change((chat) => {
    // One from before what was read would leave a gap after it: it is as it should be when the person gets there.
    const first = chat.hasMore ? (chat.messages[0]?.id ?? 0) : 0
    const near = arrived.filter(({ id }) => id >= first)
    return { ...chat, messages: mergeMessages(chat.messages, near) }
  })
  // Before the conversation is read, whatever arrives by itself is new.
  markUnread(newAnswers(before?.messages ?? [], known()?.messages ?? arrived))
}

// ---------------------------------------------------------------- reading

interface PageQuery {
  limit?: number
  before_id?: number
  from?: string
  starred?: boolean
}

async function readPage(query: PageQuery, signal?: AbortSignal): Promise<Chat> {
  const { messages, has_more: hasMore } = await api.get<JunoPage>(MESSAGES, {
    query: { ...query },
    signal
  })
  return { messages: (messages ?? []).filter(({ id }) => !gone.has(id)), hasMore }
}

/** The conversation, from its last message back. What was already read stays, so that going back keeps the place. */
export const chatQuery = queryOptions({
  queryKey: junoKeys.chat,
  queryFn: async ({ signal }): Promise<Chat> => {
    const since = Date.now()
    const page = await readPage({ limit: PAGE }, signal)
    const before = known()
    const chat = joinNewest(before, page)
    const now = { ...chat, messages: mergeMessages(chat.messages, newsSince(since)) }
    if (before) markUnread(newAnswers(before.messages, now.messages))
    return now
  },
  // Whatever arrives by itself starts the count again.
  refetchInterval: ({ state }) => (state.data?.messages.some(isActive) ? SILENCE_MS : false)
})

let older: Promise<void> | undefined

/** loadOlder brings the messages before the ones that are known. */
export function loadOlder(): Promise<void> {
  older ??= readOlder().finally(() => (older = undefined))
  return older
}

async function readOlder() {
  const chat = known()
  if (!chat?.hasMore) return
  join(await readPage({ limit: PAGE, before_id: chat.messages[0]?.id }))
}

const join = ({ messages, hasMore }: Chat) =>
  change((chat) => ({ messages: mergeMessages(chat.messages, messages), hasMore }))

/** reach reads the conversation back to a message, which a search or a quote points to. False when it is gone. */
export async function reach(uuid: string): Promise<boolean> {
  const has = () => Boolean(known()?.messages.some((message) => message.uuid === uuid))
  if (!has()) join(await readPage({ from: uuid }))
  return has()
}

/** everything is the whole conversation, oldest first, to export it. */
export async function everything(): Promise<JunoMessage[]> {
  const all: JunoMessage[] = []
  for (let more = true; more;) {
    const page = await readPage({ limit: EXPORTED, before_id: all[0]?.id })
    all.unshift(...page.messages)
    more = page.hasMore && page.messages.length > 0
  }
  return all
}

/** The messages with a star, the newest first. */
export const starredQuery = queryOptions({
  queryKey: junoKeys.starred,
  queryFn: async ({ signal }) =>
    (await readPage({ starred: true, limit: STARRED }, signal)).messages.reverse(),
  staleTime: 0
})

/** The messages with a text, the newest first. */
export const searchQuery = (term: string) =>
  queryOptions({
    queryKey: junoKeys.search(term),
    queryFn: async ({ signal }) =>
      (await api.get<JunoMessage[] | null>(`${MESSAGES}/search`, { query: { q: term }, signal })) ??
      [],
    staleTime: 0
  })

/** What the person sent to Juno, the newest first. */
export const filesQuery = queryOptions({
  queryKey: junoKeys.files,
  queryFn: async ({ signal }) =>
    (await api.get<JunoFile[] | null>(`${BASE}/files`, { signal })) ?? [],
  staleTime: 0
})

// ---------------------------------------------------------------- asking

export interface Request {
  content: string
  /** What the server calls each file sent ahead. */
  files: { id: number; uuid: string }[]
  replyTo?: string
  /** The file is what the person said here: it is the question itself, and not something to be read with it. */
  voice?: boolean
}

interface Attempt extends Request {
  /** The last message there was before it. */
  after: number
}

/** What was sent and got no answer: it may be in the conversation. */
let doubt: Attempt | undefined

const isSame = (a: Request, b: Request) =>
  a.content === b.content &&
  a.replyTo === b.replyTo &&
  a.files.map(({ uuid }) => uuid).join() === b.files.map(({ uuid }) => uuid).join()

/**
 * ask sends something to Juno. The server keeps it before it answers, so the conversation says whether one whose
 * answer was lost arrived. It is looked for at once, and again before the person sends the same thing.
 */
export async function ask(request: Request) {
  const again = doubt && isSame(doubt, request) ? doubt : undefined
  if (again && (await arrived(again))) return
  const attempt = again ?? { ...request, after: known()?.messages.at(-1)?.id ?? 0 }
  try {
    const { content, files, replyTo, voice } = request
    const messages = await api.post<JunoMessage[] | null>(MESSAGES, {
      content,
      attachments: files.map(({ id }) => id),
      reply_to: replyTo ?? '',
      voice
    })
    doubt = undefined
    receive(messages ?? [])
  } catch (error) {
    if (!isUncertain(error)) throw error
    doubt = attempt
    if (!(await arrived(attempt).catch(() => false))) throw error
  }
}

/** arrived reads the conversation again and looks for what was sent. */
async function arrived({ content, files, replyTo, after }: Attempt) {
  await queryClient.refetchQueries({ queryKey: junoKeys.chat }, { throwOnError: true })
  const there = known()?.messages.some(
    (message) =>
      message.id > after &&
      isMine(message) &&
      message.content.trim() === content.trim() &&
      message.reply_to?.uuid === replyTo &&
      files.every(({ uuid }) => filesOf(message).some((file) => file.uuid === uuid))
  )
  if (!there) return false
  doubt = undefined
  return true
}

/** stop interrupts what Juno is doing. */
export const stop = () => api.post(`${BASE}/stop`)

/** decide says yes or no to what Juno asked. */
export async function decide(id: string, approved: boolean) {
  try {
    await api.post(`${BASE}/approval`, { id, approved })
  } catch (error) {
    // Answered on another screen, or no longer waiting: it is shown as it is now.
    void refreshChat()
    throw error
  }
}

type Marks = Partial<Pick<JunoMessage, 'reaction' | 'feedback' | 'starred'>>

/** mark puts a reaction, an opinion or a star on a message, or takes it off. */
export async function mark(message: JunoMessage, marks: Marks) {
  const before = Object.fromEntries(
    Object.keys(marks).map((name) => [name, message[name as keyof Marks]])
  )
  patch(message.uuid, marks)
  try {
    await api.put(`${MESSAGES}/${message.uuid}/mark`, marks)
    if ('starred' in marks) void queryClient.invalidateQueries({ queryKey: junoKeys.starred })
  } catch (error) {
    patch(message.uuid, before)
    if (isUncertain(error)) void refreshChat()
    throw error
  }
}

/** remove deletes messages, with their files. */
export const remove = async (uuids: string[]) =>
  forget(await api.delete<{ ids: number[] | null }>(MESSAGES, { uuids }))

/** clear deletes the whole conversation, but the messages with a star when they are to stay. */
export const clear = async (keepStarred = false) =>
  forget(
    await api.delete<{ ids: number[] | null }>(MESSAGES, { all: true, keep_starred: keepStarred })
  )

export const refreshChat = () => queryClient.invalidateQueries({ queryKey: junoKeys.chat })

/** forget takes out what was deleted here or on another screen. */
function forget({ ids }: { ids: number[] | null }) {
  ids?.forEach((id) => gone.add(id))
  const deleted = new Set(
    known()
      ?.messages.filter(({ id }) => gone.has(id))
      .map(({ uuid }) => uuid)
  )
  useAttention.setState(({ unread }) => ({ unread: unread.filter((uuid) => !deleted.has(uuid)) }))
  change((chat) => ({ ...chat, messages: chat.messages.filter(({ id }) => !gone.has(id)) }))
  const left = known()
  // The ones left may be older than what was read.
  if (left?.hasMore && !left.messages.length) void refreshChat()
  void queryClient.invalidateQueries({ queryKey: junoKeys.files })
  void queryClient.invalidateQueries({ queryKey: junoKeys.starred })
  void queryClient.invalidateQueries({ queryKey: ['juno', 'busca'] })
}

// ---------------------------------------------------------------- live

/** watchJuno keeps the conversation up to date while the person is signed in. */
export function watchJuno() {
  const onMessage = (message: JunoMessage) => receive([message])
  // An answer, as far as it is written.
  const onText = ({ uuid, html }: ServerEvents['juno_text']) => {
    const kept = news.get(uuid)
    if (kept) remember({ ...kept.message, html })
    patch(uuid, { html })
  }
  const onReconnected = () => void refreshChat()
  events.on('juno_message', onMessage)
  events.on('juno_text', onText)
  events.on('juno_deleted', forget)
  events.on('reconnected', onReconnected)
  return () => {
    events.off('juno_message', onMessage)
    events.off('juno_text', onText)
    events.off('juno_deleted', forget)
    events.off('reconnected', onReconnected)
  }
}

onSignOut(() => {
  gone.clear()
  news.clear()
  doubt = undefined
  older = undefined
  useAttention.setState({ unread: [], inSight: false })
})
