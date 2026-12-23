import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { Message, Page } from '@/api/types/atendimento'
import {
  findMessage,
  hasOlder,
  joinNewest,
  loadOlder,
  mergeMessage,
  readMessage,
  receiveUpdate,
  threadQuery,
  type Thread
} from './messages'
import { answer, CONVERSATION, message } from './testMessages'

const get = jest.spyOn(api, 'get')

const page = (results: Message[], fields: Partial<Page<Message>> = {}): Page<Message> => ({
  results,
  total: results.length,
  per_page: 30,
  total_pages: 1,
  page: 1,
  ...fields
})

/** The messages from `newest` back to `oldest`, as a page of the server. */
const range = (newest: number, oldest: number) =>
  Array.from({ length: newest - oldest + 1 }, (_, index) => message({ id: newest - index }))

const ids = () =>
  queryClient.getQueryData<Thread>(threadQuery(CONVERSATION).queryKey)?.messages.map(({ id }) => id)

const open = () => queryClient.fetchQuery(threadQuery(CONVERSATION))

beforeEach(() => get.mockReset())
afterEach(() => queryClient.clear())

test('older messages come after the known ones, without repeating or skipping any', async () => {
  get.mockResolvedValueOnce(page(range(70, 41), { total: 70 }))
  await open()
  // One arrived meanwhile, and pushes the pages of the server one further.
  mergeMessage(CONVERSATION, message({ id: 71 }))
  get.mockResolvedValueOnce(page(range(41, 12), { total: 71 }))
  await loadOlder(CONVERSATION)
  expect(get).toHaveBeenLastCalledWith(
    expect.stringContaining('/messages'),
    expect.objectContaining({ query: { page: 2, page_size: 30 } })
  )
  expect(ids()).toEqual(Array.from({ length: 60 }, (_, index) => 71 - index))
  expect(hasOlder(queryClient.getQueryData(threadQuery(CONVERSATION).queryKey))).toBe(true)
})

test('a page that only repeats what is known is not the end: the next one is read', async () => {
  get.mockResolvedValueOnce(page(range(100, 71), { total: 100 }))
  await open()
  // Message 101 is on the server, and this phone was not told yet.
  get.mockImplementation(async (_, options) => {
    const from = 101 - (Number(options?.query?.page) - 1) * 30
    return page(range(from, Math.max(from - 29, 1)), { total: 101 })
  })
  while (hasOlder(queryClient.getQueryData(threadQuery(CONVERSATION).queryKey))) {
    await loadOlder(CONVERSATION)
  }
  expect(ids()!.slice(-100)).toEqual(Array.from({ length: 100 }, (_, index) => 100 - index))
})

test('one that came by itself after an absence does not hide the ones missing before it', async () => {
  get.mockResolvedValueOnce(page(range(30, 1), { total: 30 }))
  await open()
  // From 31 to 100 nobody was listening.
  mergeMessage(CONVERSATION, message({ id: 101 }))
  get.mockImplementation(async (_, options) => {
    const size = Number(options?.query?.page_size)
    const from = 101 - (Number(options?.query?.page) - 1) * size
    const results = from > 0 ? range(from, Math.max(from - size + 1, 1)) : []
    return page(results, { total: 101, per_page: size })
  })
  await open()
  while (hasOlder(queryClient.getQueryData(threadQuery(CONVERSATION).queryKey))) {
    await loadOlder(CONVERSATION)
  }
  expect(ids()).toEqual(Array.from({ length: 101 }, (_, index) => 101 - index))
})

test('two requests for older messages at once are one', async () => {
  get.mockResolvedValueOnce(page(range(40, 11), { total: 40 }))
  await open()
  get.mockResolvedValue(page(range(10, 1), { total: 40 }))
  await Promise.all([loadOlder(CONVERSATION), loadOlder(CONVERSATION)])
  expect(get).toHaveBeenCalledTimes(2)
  expect(ids()).toHaveLength(40)
})

test('a page without anything new is the end, whatever the count says', async () => {
  get.mockResolvedValueOnce(page(range(30, 1), { total: 35 }))
  await open()
  get.mockResolvedValueOnce(page([], { total: 0 }))
  await loadOlder(CONVERSATION)
  expect(hasOlder(queryClient.getQueryData(threadQuery(CONVERSATION).queryKey))).toBe(false)
})

test('older messages that do not come leave the thread as it was, and can be asked for again', async () => {
  get.mockResolvedValueOnce(page(range(40, 11), { total: 40 }))
  await open()
  get.mockRejectedValueOnce(new ApiError('offline', 'Sem conexão'))
  await expect(loadOlder(CONVERSATION)).rejects.toThrow('Sem conexão')
  expect(ids()).toHaveLength(30)
  get.mockResolvedValueOnce(page(range(10, 1), { total: 40 }))
  await loadOlder(CONVERSATION)
  expect(ids()).toHaveLength(40)
})

test('reading again keeps what was loaded, and the messages that did not change', () => {
  const known = joinNewest(undefined, page(range(60, 1)))
  const joined = joinNewest(known, page(range(62, 33), { total: 62 }))
  expect(joined.messages.map(({ id }) => id)).toEqual(
    Array.from({ length: 62 }, (_, index) => 62 - index)
  )
  expect(joined.messages[10]).toBe(known.messages[8])
})

test('the addresses of the files are the ones signed last, before the old ones end', () => {
  const email = (signature: string) =>
    message({ id: 1, content: `<img src="/a?sig=${signature}">` })
  const now = jest.spyOn(Date, 'now')
  const start = Date.now()
  const thread = joinNewest(undefined, page([email('1')]))
  now.mockReturnValue(start + 5 * 60_000)
  expect(joinNewest(thread, page([email('2')])).messages[0]).toBe(thread.messages[0])
  now.mockReturnValue(start + 25 * 60_000)
  expect(joinNewest(thread, page([email('3')])).messages[0]!.content).toContain('sig=3')
  now.mockRestore()
})

test('after so long away that there is a gap, the thread starts again from the newest', () => {
  const known = { messages: range(30, 1), total: 30 }
  const joined = joinNewest(known, page(range(100, 71), { total: 100 }))
  expect(joined.messages).toHaveLength(30)
  expect(joined.messages.at(-1)!.id).toBe(71)
  expect(hasOlder(joined)).toBe(true)
})

test('a message sent is updated in its place', async () => {
  get.mockResolvedValueOnce(page([answer({ id: 5, status: 'pending' }), message({ id: 4 })]))
  await open()
  receiveUpdate(CONVERSATION, 'm5', { status: 'sent', meta: { provider_status: 'read' } })
  expect(findMessage(CONVERSATION, 'm5')).toMatchObject({
    status: 'sent',
    meta: { provider_status: 'read' }
  })
  expect(ids()).toEqual([5, 4])
})

test('what the server said while the message was on its way counts more than the older answer', async () => {
  get.mockResolvedValueOnce(page([message({ id: 1 })]))
  await open()
  let arrive = (_: Message) => {}
  get.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve as typeof arrive)))
  const reading = readMessage(CONVERSATION, 'm2')
  receiveUpdate(CONVERSATION, 'm2', { status: 'sent' })
  arrive(answer({ id: 2, status: 'pending' }))
  await reading
  expect(findMessage(CONVERSATION, 'm2')?.status).toBe('sent')
})

test('the answer to a message that was sent does not undo what came before it', async () => {
  get.mockResolvedValueOnce(page([message({ id: 1 })]))
  await open()
  receiveUpdate(CONVERSATION, 'm3', { status: 'failed' })
  mergeMessage(CONVERSATION, answer({ id: 3, status: 'pending' }))
  expect(findMessage(CONVERSATION, 'm3')?.status).toBe('failed')
})

test('a message of a conversation that was never opened is left for when it is', () => {
  mergeMessage(CONVERSATION, message())
  expect(ids()).toBeUndefined()
})
