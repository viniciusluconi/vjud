import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ConversationListItem } from '@/api/types/atendimento'
import { conversationPage, conversationRow } from '../../../../testes/conversas'
import {
  hasMoreRows,
  joinFirstPage,
  joinNextPage,
  listQuery,
  nextPage,
  readMore,
  rowsOf,
  shownRows,
  totalOf,
  withRows,
  type ListData
} from './listData'

/** Conversations numbered from the newest: the first has the latest message. */
const at = (position: number) =>
  new Date(Date.UTC(2026, 11, 22, 12) - position * 60_000).toISOString()
const numbered = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    conversationRow(`c${from + index}`, { last_message_at: at(from + index) })
  )
const list = (rows: ConversationListItem[], total = rows.length): ListData => ({
  pages: [conversationPage(rows, total)],
  pageParams: [1]
})
const uuids = (data: ListData) => rowsOf(data).map((row) => row.uuid)
const shown = (data: ListData) => shownRows(data, { kind: 'all' }, 7).map((row) => row.uuid)

describe('reading the first page again', () => {
  const loaded = list(numbered(1, 50), 90)

  test('puts what is new on top and keeps what was loaded after it', () => {
    const news = conversationRow('nova', { last_message_at: at(0) })
    const page = conversationPage([news, ...numbered(1, 24)], 91)
    const joined = joinFirstPage(page, loaded, loaded)
    expect(shown(joined)).toEqual(['nova', ...numbered(1, 50).map((row) => row.uuid)])
    expect(totalOf(joined)).toBe(91)
  })

  test('an old conversation pinned on top does not take away what comes after the page', () => {
    const pinned = conversationRow('fixada', { last_message_at: at(500), pinned: true })
    const page = conversationPage([pinned, ...numbered(1, 24)], 91)
    expect(shown(joinFirstPage(page, loaded, loaded))).toHaveLength(51)
  })

  test('takes out what is no longer in its stretch', () => {
    const page = conversationPage([...numbered(1, 9), ...numbered(11, 26)], 89)
    const joined = joinFirstPage(page, loaded, loaded)
    expect(uuids(joined)).not.toContain('c10')
    expect(uuids(joined)).toHaveLength(49)
  })

  test('starts over when more than a page arrived meanwhile', () => {
    const news = Array.from({ length: 25 }, (_, index) =>
      conversationRow(`nova${index}`, { last_message_at: at(-index) })
    )
    const joined = joinFirstPage(conversationPage(news, 115), loaded, loaded)
    expect(uuids(joined)).toEqual(news.map((row) => row.uuid))
  })

  test('starts over too when all it knows came by itself, after an absence', () => {
    const first = joinFirstPage(conversationPage(numbered(1, 25), 25), undefined, undefined)
    const news = Array.from({ length: 40 }, (_, index) =>
      conversationRow(`nova${index}`, { last_message_at: at(index - 40) })
    )
    // Of the 40, the live connection only told of the last.
    const before = withRows(first, [news[0]!, ...rowsOf(first)])
    const joined = joinFirstPage(conversationPage(news.slice(0, 25), 65), before, before)
    expect(uuids(joined)).toEqual(news.slice(0, 25).map((row) => row.uuid))
  })

  test.each([
    ['pinned', { pinned: true }, { pinned: true }],
    ['that got a message', {}, { last_message_at: at(-31) }]
  ])('starts over too when all it knows is a conversation %s', (_, then, now) => {
    const oldest = conversationRow('antiga', { last_message_at: at(200), ...then })
    const before = list([oldest, ...numbered(1, 49)], 90)
    const news = Array.from({ length: 24 }, (_, index) =>
      conversationRow(`nova-${index}`, { last_message_at: at(-30 + index) })
    )
    const page = conversationPage([{ ...oldest, ...now }, ...news], 120)
    expect(uuids(joinFirstPage(page, before, before))).toEqual(uuids(list(page.results, 120)))
  })

  test('leaves alone what changed while the answer was on its way', () => {
    const [first, second, ...others] = rowsOf(loaded)
    const read = { ...first!, last_message: 'Mais nova', unread_message_count: 1 }
    const arrived = conversationRow('chegou', { last_message_at: at(-1) })
    // The second conversation was deleted meanwhile, but the answer still has it.
    const now = list([arrived, read, ...others], 90)
    const joined = joinFirstPage(conversationPage(numbered(1, 25), 90), loaded, now)
    expect(shown(joined).slice(0, 3)).toEqual(['chegou', 'c1', 'c3'])
    expect(rowsOf(joined).find((row) => row.uuid === 'c1')?.last_message).toBe('Mais nova')
    expect(uuids(joined)).not.toContain(second!.uuid)
  })

  test('a conversation that is no longer pinned goes back to its place', () => {
    const pinned = conversationRow('antiga', { last_message_at: at(40.5), pinned: true })
    const before = list([pinned, ...numbered(1, 50)], 90)
    const joined = joinFirstPage(conversationPage(numbered(1, 25), 90), before, before)
    expect(shown(joined).slice(39, 42)).toEqual(['c40', 'antiga', 'c41'])
  })

  test('a row that did not change is the same object, so it is not drawn again', () => {
    const page = conversationPage(numbered(1, 25), 90)
    page.results[4] = { ...page.results[4]!, last_message: 'Outra' }
    const joined = rowsOf(joinFirstPage(page, loaded, loaded))
    expect(joined[3]).toBe(rowsOf(loaded)[3])
    expect(joined[4]!.last_message).toBe('Outra')
  })
})

describe('reading more', () => {
  test('asks for the page where the first unknown row is', () => {
    expect(nextPage(25)).toBe(2)
    // Two rows left the list: the rest moved up, and the last of them would be skipped.
    expect(nextPage(23)).toBe(1)
    // Three arrived: some rows come again.
    expect(nextPage(53)).toBe(3)
  })

  test('adds only what was not there', () => {
    const joined = joinNextPage(
      list(numbered(1, 26), 60),
      conversationPage(numbered(25, 49), 60, 2)
    )
    expect(uuids(joined)).toHaveLength(49)
    expect(new Set(uuids(joined)).size).toBe(49)
    expect(totalOf(joined)).toBe(60)
  })

  test('goes past a page that only repeats what is known', async () => {
    const open = { list: { kind: 'all' as const }, inbox: null }
    const { queryKey } = listQuery(open)
    queryClient.setQueryData(queryKey, list(numbered(1, 49), 81))
    // Of the 81, the first is not known here yet: it pushes the others one place down.
    const rows = numbered(0, 80)
    const get = jest.spyOn(api, 'get').mockImplementation(async (_, options) => {
      const page = Number(options?.query?.page)
      return conversationPage(rows.slice((page - 1) * 25, page * 25), 81, page)
    })
    await readMore(open, 49)
    expect(uuids(queryClient.getQueryData(queryKey)!)).toEqual(uuids(list(numbered(1, 74))))
    expect(totalOf(queryClient.getQueryData(queryKey))).toBe(81)
    get.mockRestore()
    queryClient.clear()
  })

  test('of what was not read, begins after the ones that still were not', async () => {
    const open = { list: { kind: 'unread' as const }, inbox: null }
    const { queryKey } = listQuery(open)
    const [read, ...others] = numbered(1, 25).map((row) => ({ ...row, unread_message_count: 1 }))
    queryClient.setQueryData(queryKey, list([{ ...read!, unread_message_count: 0 }, ...others], 30))
    expect(hasMoreRows(queryClient.getQueryData(queryKey))).toBe(true)
    // For the server, who was read is no longer there, and the others went one place up.
    const rows = numbered(2, 30).map((row) => ({ ...row, unread_message_count: 1 }))
    const get = jest.spyOn(api, 'get').mockImplementation(async (_, options) => {
      const page = Number(options?.query?.page)
      return conversationPage(rows.slice((page - 1) * 25, page * 25), 29, page)
    })
    await readMore(open, 24)
    expect(get.mock.calls[0]?.[1]?.query).toMatchObject({ page: 1, unread: true })
    await readMore(open, 25)
    expect(uuids(queryClient.getQueryData(queryKey)!)).toEqual(uuids(list(rows)))
    expect(hasMoreRows(queryClient.getQueryData(queryKey))).toBe(false)
    get.mockRestore()
    queryClient.clear()
  })

  test('ends when nothing new comes, even if the total says otherwise', () => {
    const known = numbered(1, 30)
    expect(totalOf(joinNextPage(list(known, 60), conversationPage([], 0, 2)))).toBe(30)
    expect(totalOf(joinNextPage(list(known, 60), conversationPage(known.slice(25), 60, 2)))).toBe(
      30
    )
  })
})

describe('what a list shows', () => {
  const mine = conversationRow('minha', { assigned_user_id: 7, assigned_team_id: 2 })
  const other = conversationRow('de outra pessoa', { assigned_user_id: 8 })
  const free = conversationRow('livre')
  const ofTeam = conversationRow('da equipe', { assigned_team_id: 2, unread_message_count: 3 })
  const data = list([mine, other, free, ofTeam])
  const names = (kind: Parameters<typeof shownRows>[1]) =>
    shownRows(data, kind, 7).map((row) => row.uuid)

  test('only what belongs to it, at once after a change', () => {
    expect(names({ kind: 'all' })).toHaveLength(4)
    expect(names({ kind: 'unread' })).toEqual(['da equipe'])
    expect(names({ kind: 'assigned' })).toEqual(['minha'])
    expect(names({ kind: 'unassigned' })).toEqual(['livre'])
    expect(names({ kind: 'team', id: 2 })).toEqual(['da equipe'])
  })

  test('the pinned first, then the latest message, and last what has none', () => {
    const rows = list([
      conversationRow('sem data', { last_message_at: null }),
      conversationRow('antiga', { last_message_at: at(9) }),
      conversationRow('fixada', { last_message_at: at(20), pinned: true }),
      conversationRow('recente', { last_message_at: at(1) })
    ])
    expect(shown(rows)).toEqual(['fixada', 'recente', 'antiga', 'sem data'])
  })
})
