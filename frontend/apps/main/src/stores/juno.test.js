// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

const api = vi.hoisted(() => ({
  getJunoMessages: vi.fn(),
  sendJunoMessage: vi.fn(),
  markJunoMessage: vi.fn(),
  deleteJunoMessages: vi.fn()
}))
vi.mock('@main/api', () => ({ default: api }))
import { useJunoStore } from './juno'

const message = (id, fields = {}) => ({ id, uuid: `m${id}`, role: 'assistant', status: 'done', content: `${id}`, ...fields })
const page = (messages, more = false) => ({ data: { data: { messages, has_more: more } } })
const ids = (store) => store.messages.map(({ id }) => id)
let store

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  setActivePinia(createPinia())
  store = useJunoStore()
})
afterEach(() => vi.useRealTimers())

it('goes back in the conversation and keeps the place when it is refreshed', async () => {
  api.getJunoMessages.mockResolvedValueOnce(page([message(5), message(6)], true))
  await store.load()
  api.getJunoMessages.mockResolvedValueOnce(page([message(3), message(4)]))
  await store.fetchOlder()
  expect(api.getJunoMessages).toHaveBeenLastCalledWith({ limit: 40, before_id: 5 })
  expect(ids(store)).toEqual([3, 4, 5, 6])

  // Message 6 was deleted in another window and 7 is new.
  api.getJunoMessages.mockResolvedValueOnce(page([message(5), message(7)], true))
  await store.load()
  expect(ids(store)).toEqual([3, 4, 5, 7])
  expect(store.hasMore).toBe(false)
})

it('starts over when everything it had is gone', async () => {
  api.getJunoMessages.mockResolvedValueOnce(page([message(1), message(2)]))
  await store.load()
  api.getJunoMessages.mockResolvedValueOnce(page([message(9)], true))
  await store.load()
  expect(ids(store)).toEqual([9])
  expect(store.hasMore).toBe(true)
})

it('does not go back when the answer arrives before the reply to the request that asked for it', async () => {
  api.getJunoMessages.mockResolvedValueOnce(page([]))
  await store.load()
  api.sendJunoMessage.mockImplementationOnce(async () => {
    store.onMessage(message(2, { status: 'running', html: '<p>Oi</p>' }))
    return { data: { data: [message(1, { role: 'user' }), message(2, { status: 'queued' })] } }
  })
  await store.send({ content: 'Oi' })
  expect(store.messages.map(({ id, status }) => [id, status])).toEqual([[1, 'done'], [2, 'running']])
  expect(store.working).toBe(true)
})

it('asks for the answer when nothing arrives by itself, and stops when it is done', async () => {
  api.getJunoMessages.mockResolvedValue(page([message(1, { status: 'running' })]))
  await store.load()
  await nextTick()
  await vi.advanceTimersByTimeAsync(5000)
  expect(api.getJunoMessages).toHaveBeenCalledTimes(2)

  // While text arrives there is nothing to ask.
  await vi.advanceTimersByTimeAsync(3000)
  store.onText({ uuid: 'm1', html: '<p>Oi</p>' })
  await vi.advanceTimersByTimeAsync(2000)
  expect(api.getJunoMessages).toHaveBeenCalledTimes(2)
  expect(store.messages[0].html).toBe('<p>Oi</p>')

  store.onMessage(message(1))
  await nextTick()
  await vi.advanceTimersByTimeAsync(20000)
  expect(api.getJunoMessages).toHaveBeenCalledTimes(2)
})

it('tells of an answer that came while another page was open', () => {
  store.setViewing(true)
  store.onMessage(message(1))
  expect(store.unread.size).toBe(0)
  store.setViewing(false)
  store.onMessage(message(2, { status: 'running' }))
  expect(store.unread.size).toBe(0)
  store.onMessage(message(2, { status: 'waiting' }))
  store.onMessage(message(2))
  expect(store.unread.size).toBe(1)
  store.setViewing(true)
  expect(store.unread.size).toBe(0)
})

it('is in the list from its first message until the conversation is deleted', async () => {
  api.getJunoMessages.mockResolvedValue(page([]))
  await store.ensureLoaded()
  expect(store.last).toBeUndefined()
  api.sendJunoMessage.mockResolvedValueOnce({ data: { data: [message(1, { role: 'user' }), message(2, { status: 'queued' })] } })
  await store.send({ content: 'Oi' })
  expect(store.last.id).toBe(2)
  await store.ensureLoaded()
  expect(api.getJunoMessages).toHaveBeenCalledOnce()

  store.onMessage(message(2, { status: 'waiting' }))
  api.deleteJunoMessages.mockResolvedValueOnce({ data: { data: { ids: [1, 2] } } })
  await store.clear()
  expect(api.deleteJunoMessages).toHaveBeenCalledWith({ all: true, keep_starred: false })
  expect(store.last).toBeUndefined()
  expect(store.unread.size).toBe(0)

  // Late news of what was deleted does not bring it back; a new message does.
  store.onMessage(message(2))
  expect(store.last).toBeUndefined()
  expect(store.unread.size).toBe(0)
  store.onMessage(message(3))
  expect(store.last.id).toBe(3)
})

it('takes off only what the server deleted, and shows the older ones that are left', async () => {
  api.getJunoMessages.mockResolvedValueOnce(page([message(5), message(6, { status: 'running' })], true))
  await store.load()
  api.deleteJunoMessages.mockResolvedValueOnce({ data: { data: { ids: [5] } } })
  await store.remove(['m5', 'm6'])
  expect(ids(store)).toEqual([6])

  api.getJunoMessages.mockResolvedValueOnce(page([message(3), message(4)]))
  store.onDeleted({ ids: [6] })
  await vi.waitFor(() => expect(ids(store)).toEqual([3, 4]))
})

it('takes a mark back when it could not be saved', async () => {
  api.getJunoMessages.mockResolvedValueOnce(page([message(1, { reaction: '', starred: false })]))
  await store.load()
  api.markJunoMessage.mockRejectedValueOnce(new Error('offline'))
  const saving = store.mark(store.messages[0], { reaction: '👍' })
  expect(store.messages[0].reaction).toBe('👍')
  await expect(saving).rejects.toThrow('offline')
  expect(store.messages[0].reaction).toBe('')
})

it('exports every page, oldest first', async () => {
  api.getJunoMessages
    .mockResolvedValueOnce(page([message(3), message(4)], true))
    .mockResolvedValueOnce(page([message(1), message(2)]))
  expect((await store.everything()).map(({ id }) => id)).toEqual([1, 2, 3, 4])
  expect(api.getJunoMessages).toHaveBeenLastCalledWith({ limit: 100, before_id: 3 })
})
