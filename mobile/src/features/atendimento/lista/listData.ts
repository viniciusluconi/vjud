import { queryOptions, replaceEqualDeep, type InfiniteData } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type {
  Assignee,
  Channel,
  ConversationListItem,
  FilterLeaf,
  Page,
  SearchPerson
} from '@/api/types/atendimento'
import { useSession } from '@/session/store'
import { conversationKeys, inboxesQuery } from '../queries'
import { askLastMessages } from './lastMessages'
import { marksOf } from './marks'
import type { ListKind, ListRef, OpenList } from './lists'

// What is read of a list and how it is put together. Everything loaded stays in one page: with each message
// the server's pages move, so they only serve to ask for more.

export interface ListData extends InfiniteData<Page<ConversationListItem>> {
  /** When the latest conversation read in a page had its message. What came by itself later proves nothing. */
  readTo?: number
}

export const PAGE_SIZE = 25
const REFRESH = 120_000

const PATHS: Record<ListKind, (id?: number) => string> = {
  all: () => '/conversations/all',
  unread: () => '/conversations/all',
  favorites: () => '/conversations/all',
  archived: () => '/conversations/all',
  assigned: () => '/conversations/assigned',
  unassigned: () => '/conversations/unassigned',
  mentioned: () => '/conversations/mentioned',
  team: (id) => `/teams/${id}/conversations/unassigned`,
  view: (id) => `/views/${id}/conversations`
}

export const listKey = ({ list, inbox }: OpenList) =>
  [...conversationKeys.lists, list.kind, list.id ?? null, inbox] as const

/** openListOf reads back which list a key of the cache is. */
export function openListOf(key: readonly unknown[]): OpenList {
  const [kind, id, inbox] = key.slice(conversationKeys.lists.length)
  return {
    list: { kind: kind as ListKind, id: (id as number | null) ?? undefined },
    inbox: inbox as number | null
  }
}

async function readPage({ list, inbox }: OpenList, page: number, signal?: AbortSignal) {
  const filter: FilterLeaf = {
    model: 'conversations',
    field: 'inbox_id',
    operator: 'equals',
    value: String(inbox)
  }
  const answer = await api.get<Page<ConversationListItem>>(`/api/v1${PATHS[list.kind](list.id)}`, {
    query: {
      page,
      page_size: PAGE_SIZE,
      order_by: 'conversations.last_message_at',
      order: 'desc',
      unread: list.kind === 'unread' || undefined,
      favorites: list.kind === 'favorites' || undefined,
      archived: list.kind === 'archived' || undefined,
      filters: inbox ? JSON.stringify([filter]) : undefined
    },
    signal
  })
  askLastMessages(answer.results.map((row) => row.uuid))
  return answer
}

/** listQuery reads the first page, and joins it to what is already loaded. */
export const listQuery = (open: OpenList) =>
  queryOptions<ListData>({
    queryKey: listKey(open),
    queryFn: async ({ signal, queryKey }) => {
      const known = () => withoutGone(queryClient.getQueryData<ListData>(queryKey), open)
      const before = known()
      const page = await readPage(open, 1, signal)
      return joinFirstPage(page, before, known())
    },
    placeholderData: () => startingRows(open),
    refetchInterval: REFRESH,
    // A live change makes the list look new, but says nothing about what was missed.
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    // Rows change places all the time: they are compared one by one, by conversation, when joined.
    structuralSharing: false
  })

function isKnown(open: OpenList, rows: ConversationListItem[]) {
  const known = byUuid(queryClient.getQueryData<ListData>(listKey(open)))
  return rows.every(({ uuid }) => known.has(uuid))
}

/** readMore reads the rows after the ones already loaded. */
export async function readMore(open: OpenList, loaded: number) {
  let number = nextPage(loaded)
  let page = await readPage(open, number)
  // So much arrived that this stretch is all known: the rest went one page further.
  while (page.results.length >= PAGE_SIZE && isKnown(open, page.results)) {
    page = await readPage(open, ++number)
  }
  queryClient.setQueryData<ListData>(listKey(open), (data) => {
    const known = withoutGone(data, open)
    return known && joinNextPage(known, page)
  })
}

/** How many conversations have something not read, up to 100. An older server does not say it. */
export const countsQuery = queryOptions({
  queryKey: ['contagens'],
  queryFn: ({ signal }) =>
    api.get<{ unread?: number }>('/api/v1/conversations/sidebar-counts', { signal }),
  refetchInterval: REFRESH
})

/** startOver keeps only the first page, just read, so what left the list further down goes too. */
export const startOver = (open: OpenList) =>
  queryClient.setQueryData<ListData>(
    listKey(open),
    (data) => data && withRows(data, inOrder(rowsOf(data)).slice(0, PAGE_SIZE), totalOf(data))
  )

/** startingRows is what the list of everything already has of another one, while the server answers. */
function startingRows(open: OpenList): ListData | undefined {
  const all = queryClient.getQueryData<ListData>(listKey({ list: { kind: 'all' }, inbox: null }))
  const rows = rowsOf(all).filter((row) => enters(row, open))
  return all && rows.length ? withRows(all, rows) : undefined
}

// ---------------------------------------------------------------- rows

type OfTheList =
  | 'unread_message_count'
  | 'pinned'
  | 'mentioned_message_uuid'
  | 'last_message_sender'
  | 'last_interaction_at'

/**
 * What a row shows of a conversation. A result of the search does not say what is only of this person, such as what is
 * pinned, nor who wrote last.
 */
export type RowItem = Pick<
  ConversationListItem,
  | 'uuid'
  | 'reference_number'
  | 'created_at'
  | 'subject'
  | 'last_message'
  | 'last_message_at'
  | 'assigned_user_id'
  | 'assigned_team_id'
  | 'tags'
> & {
  contact: Pick<
    ConversationListItem['contact'],
    'id' | 'enabled' | 'first_name' | 'email' | 'avatar_url'
  > & {
    last_name: string | null
  }
  inbox_channel: Channel | null
  assignee: (SearchPerson & Partial<Pick<Assignee, 'type'>>) | null
} & Partial<Pick<ConversationListItem, OfTheList>>

export const rowsOf = (data: ListData | undefined) =>
  data?.pages.flatMap((page) => page.results) ?? []

export const totalOf = (data: ListData | undefined) => data?.pages[0]?.total ?? 0

const inOnePage = (page: Page<ConversationListItem>, readTo?: number): ListData => ({
  pages: [page],
  pageParams: [1],
  readTo
})

/** withRows changes the rows of a list. Without a new total, it follows how many entered or left. */
export function withRows(
  data: ListData,
  results: ConversationListItem[],
  total = Math.max(0, totalOf(data) + results.length - rowsOf(data).length)
): ListData {
  return inOnePage({ ...data.pages[0]!, results, total }, data.readTo)
}

const time = ({ last_message_at: at }: ConversationListItem) => (at ? Date.parse(at) : 0)

/** inOrder sorts as the server does: what the person pinned, then the latest message. */
export const inOrder = (rows: ConversationListItem[]): ConversationListItem[] =>
  rows
    // Reading a date is slow, and the list is sorted at each message.
    .map((row) => ({ row, at: time(row) }))
    .sort((a, b) => Number(b.row.pinned) - Number(a.row.pinned) || b.at - a.at)
    .map(({ row }) => row)

/**
 * belongs tells whether a conversation is part of a list, as far as the app can know: only the server
 * decides on the mentions and on the filters of a view. What the person archived is only in the list of that and in
 * those of who takes care of it.
 */
export function belongs(row: Belonging, list: ListRef, me: number | undefined): boolean {
  const marks = marksOf(row.uuid)
  // Until the marks are read, the server's answer is what counts.
  if (list.kind === 'archived') return marks?.archived ?? true
  if (list.kind === 'favorites') return !marks || (marks.favorite && !marks.archived)
  if (list.kind === 'all') return !marks?.archived
  if (list.kind === 'unread') return row.unread_message_count > 0 && !marks?.archived
  if (list.kind === 'assigned') return row.assigned_user_id === me
  if (list.kind === 'unassigned') return !row.assigned_user_id && !row.assigned_team_id
  if (list.kind === 'team') return row.assigned_team_id === list.id && !row.assigned_user_id
  return true
}

type Belonging = Pick<
  ConversationListItem,
  'uuid' | 'assigned_user_id' | 'assigned_team_id' | 'unread_message_count'
>

/** cameBy tells whether a conversation is of an inbox: a row brings the inbox's name and channel, and not its id. */
export function cameBy(row: ConversationListItem, inbox: number): boolean {
  const chosen = queryClient.getQueryData(inboxesQuery.queryKey)?.find(({ id }) => id === inbox)
  return chosen?.name === row.inbox_name && chosen.channel === row.inbox_channel
}

/** enters tells whether a conversation the list does not have yet goes into it. */
export function enters(row: ConversationListItem, { list, inbox }: OpenList): boolean {
  if (list.kind === 'mentioned' || list.kind === 'view') return false
  return belongs(row, list, useSession.getState().agent?.id) && (!inbox || cameBy(row, inbox))
}

/** shownRows is what the list shows, in order. */
export const shownRows = (
  data: ListData | undefined,
  list: ListRef,
  me: number | undefined
): ConversationListItem[] => inOrder(rowsOf(data).filter((row) => belongs(row, list, me)))

/**
 * hasMoreRows tells whether the server has others. What left the list since it was read, as a conversation given to
 * someone else, is out of sight but still in the total: it goes when the server is asked again.
 */
export const hasMoreRows = (data: ListData | undefined) => rowsOf(data).length < totalOf(data)

/** withoutGone takes out what left the list since it was read, before something new is joined to it. */
function withoutGone(data: ListData | undefined, { list }: OpenList): ListData | undefined {
  const me = useSession.getState().agent?.id
  const rows = rowsOf(data)
  const there = rows.filter((row) => belongs(row, list, me))
  return data && there.length < rows.length ? withRows(data, there) : data
}

/** loadedRows are the conversations of every list in memory, each once. */
export function loadedRows(): ConversationListItem[] {
  const me = useSession.getState().agent?.id
  const lists = queryClient.getQueriesData<ListData>({ queryKey: conversationKeys.lists })
  const rows = lists.flatMap(([key, data]) => shownRows(data, openListOf(key).list, me))
  return [...new Map(rows.map((row) => [row.uuid, row])).values()]
}

/** nextPage is the server's page where the first row not loaded yet is. */
export const nextPage = (loaded: number) => Math.floor(loaded / PAGE_SIZE) + 1

export function joinNextPage(data: ListData, page: Page<ConversationListItem>): ListData {
  const rows = rowsOf(data)
  const known = new Set(rows.map((row) => row.uuid))
  const added = page.results.filter((row) => !known.has(row.uuid))
  // Nothing new is the end, whatever the total. A page without rows even says that it is zero.
  return withRows(data, [...rows, ...added], added.length ? page.total : rows.length)
}

/**
 * joinFirstPage puts a new reading of the first page over the rows already loaded: the page tells all about
 * its own stretch, and what is older stays. What changed while the answer was on its way is newer than it.
 */
export function joinFirstPage(
  page: Page<ConversationListItem>,
  before: ListData | undefined,
  now: ListData | undefined
): ListData {
  const old = byUuid(before)
  const known = byUuid(now)
  const isNews = (row: ConversationListItem) => old.get(row.uuid) !== row

  const read = page.results.filter(({ uuid }) => known.has(uuid) || !old.has(uuid))
  const uuids = new Set(read.map((row) => row.uuid))
  const end = page.results.at(-1)
  // Without a row where it was, more than a page arrived meanwhile and nobody knows what is in between. One that is
  // pinned, or that got a message, comes up from anywhere, also when the live connection told of it first.
  const readTo = before?.readTo ?? Infinity
  const stayed = (row: ConversationListItem) => {
    const last = old.get(row.uuid)
    return (
      last !== undefined &&
      !row.pinned &&
      !last.pinned &&
      time(row) === time(last) &&
      time(row) <= readTo
    )
  }
  const continues = page.total > page.results.length && read.some(stayed)
  const older = [...known.values()].flatMap((row) => {
    if (uuids.has(row.uuid)) return []
    if (isNews(row)) return [row]
    // Everything pinned comes in the first page, so this one no longer is.
    const rest = row.pinned ? { ...row, pinned: false } : row
    return continues && end && time(rest) <= time(end) ? [rest] : []
  })
  const rows = read.map((row) => {
    const mine = known.get(row.uuid)
    return mine && isNews(mine) ? mine : replaceEqualDeep(mine, row)
  })
  const latest = page.results.find(({ pinned }) => !pinned)
  return inOnePage({ ...page, results: [...rows, ...older] }, latest && time(latest))
}

const byUuid = (data: ListData | undefined) => new Map(rowsOf(data).map((row) => [row.uuid, row]))
