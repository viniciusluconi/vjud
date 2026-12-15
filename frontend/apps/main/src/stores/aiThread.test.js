// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAIThreadStore } from './aiThread'

const api = vi.hoisted(() => ({
  getAIThreads: vi.fn(),
  getAIThreadMessages: vi.fn(),
  getAIThreadOpen: vi.fn(),
  sendAIThreadMessage: vi.fn(),
  actOnAIThreadMessage: vi.fn(),
  markAIThreadRead: vi.fn()
}))
const user = vi.hoisted(() => ({ userID: 6, permissions: ['conversations:read_all', 'messages:write'] }))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('./user', () => ({
  useUserStore: () => ({ userID: user.userID, can: (p) => user.permissions.includes(p) })
}))

const msg = (id, fields = {}) => ({
  id,
  uuid: `m-${id}`,
  assistant_id: 1,
  author: 'ai',
  author_id: null,
  kind: 'note',
  status: '',
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:00:00Z',
  meta: {},
  ...fields
})
const thread = (fields = {}) => ({ assistant_id: 1, name: 'Assistente', unread: 0, pending: 0, last_read_id: 2, last: msg(2), ...fields })
const ok = (data) => Promise.resolve({ data: { data } })

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.useFakeTimers()
  user.permissions = ['conversations:read_all', 'messages:write']
  api.getAIThreads.mockImplementation(() => ok([thread()]))
  api.getAIThreadMessages.mockImplementation(() => ok([msg(1), msg(2)]))
  api.getAIThreadOpen.mockImplementation(() => ok([]))
  api.markAIThreadRead.mockImplementation(() => ok(true))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('threads', () => {
  it('loads nothing for an agent who cannot see every conversation', async () => {
    user.permissions = ['messages:write']
    const store = useAIThreadStore()
    await store.fetchThreads()
    expect(api.getAIThreads).not.toHaveBeenCalled()
    expect(store.threads).toEqual([])
  })

  it('counts a new message as unread unless the agent is reading that thread', async () => {
    const store = useAIThreadStore()
    await store.fetchThreads()
    store.onNewMessage(msg(3))
    expect(store.threadOf(1).unread).toBe(1)
    expect(store.threadOf(1).last.id).toBe(3)

    store.setViewing(1)
    store.onNewMessage(msg(4))
    expect(store.threadOf(1).unread).toBe(0)
    expect(api.markAIThreadRead).toHaveBeenCalledWith(1, 4)
  })

  it('does not count the agent\'s own messages as unread', async () => {
    const store = useAIThreadStore()
    await store.fetchThreads()
    store.onNewMessage(msg(3, { author: 'agent', author_id: 6, kind: 'message' }))
    expect(store.threadOf(1).unread).toBe(0)
  })

  it('refetches the counts once after a burst of messages', async () => {
    const store = useAIThreadStore()
    await store.fetchThreads()
    api.getAIThreads.mockClear()
    store.onNewMessage(msg(3))
    store.onMessageUpdate(msg(3, { status: 'accepted', updated_at: '2026-12-15T10:01:00Z' }))
    await vi.advanceTimersByTimeAsync(700)
    expect(api.getAIThreads).toHaveBeenCalledTimes(1)
  })
})

describe('messages', () => {
  it('keeps loaded messages in order without duplicates', async () => {
    const store = useAIThreadStore()
    await store.fetchMessages(1)
    store.onNewMessage(msg(3))
    store.onNewMessage(msg(3))
    expect(store.pageOf(1).list.map((m) => m.id)).toEqual([1, 2, 3])
  })

  it('applies an update to a loaded message and to the open items', async () => {
    const pending = msg(3, { kind: 'request', status: 'pending' })
    api.getAIThreadMessages.mockImplementation(() => ok([msg(1), msg(2), pending]))
    api.getAIThreadOpen.mockImplementation(() => ok([pending]))
    const store = useAIThreadStore()
    await store.fetchMessages(1)
    await store.fetchOpen(1)
    store.onMessageUpdate({ ...pending, status: 'accepted', updated_at: '2026-12-15T10:05:00Z' })
    expect(store.pageOf(1).list.at(-1).status).toBe('accepted')
    expect(store.open[1]).toEqual([])
  })

  it('pages back from the oldest loaded message', async () => {
    api.getAIThreadMessages.mockImplementation(() => ok(Array.from({ length: 40 }, (_, i) => msg(i + 41))))
    const store = useAIThreadStore()
    await store.fetchMessages(1)
    expect(store.pageOf(1).hasMore).toBe(true)
    api.getAIThreadMessages.mockImplementation(() => ok([msg(40)]))
    await store.fetchOlder(1)
    expect(api.getAIThreadMessages).toHaveBeenLastCalledWith(1, { limit: 40, before_id: 41 })
    expect(store.pageOf(1).list[0].id).toBe(40)
    expect(store.pageOf(1).hasMore).toBe(false)
  })

  it('shows an action\'s result at once and reloads the thread when someone else decided first', async () => {
    const store = useAIThreadStore()
    await store.fetchMessages(1)
    api.actOnAIThreadMessage.mockImplementation(() => ok(msg(2, { status: 'accepted', updated_at: '2026-12-15T10:02:00Z' })))
    await store.act(1, 'm-2', 'accept')
    expect(store.pageOf(1).list.at(-1).status).toBe('accepted')

    api.getAIThreadMessages.mockClear()
    api.actOnAIThreadMessage.mockImplementation(() => Promise.reject({ response: { status: 409 } }))
    await expect(store.act(1, 'm-2', 'reject')).rejects.toBeTruthy()
    expect(api.getAIThreadMessages).toHaveBeenCalledTimes(1)
  })
})
