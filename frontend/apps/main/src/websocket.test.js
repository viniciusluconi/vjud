// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocketClient } from './websocket'
import { WS_EVENT } from '@main/constants/websocket'
import { viajudEvents } from '@main/features/viajud/lib/events'

const { conversationStore, connectionStore, aiThreadStore, junoStore } = vi.hoisted(() => ({
  conversationStore: {
    conversations: { data: [{ uuid: 'conversation-a' }] },
    conversation: { data: { uuid: 'conversation-a' } },
    refreshMessagesAfterReconnect: vi.fn(),
    fetchFirstPageConversations: vi.fn(),
    fetchSidebarCounts: vi.fn(),
    fetchConversationMarks: vi.fn()
  },
  connectionStore: { setConnecting: vi.fn(), setConnectionFailed: vi.fn() },
  aiThreadStore: { viewing: 0, fetchThreads: vi.fn(), fetchMessages: vi.fn() },
  junoStore: { load: vi.fn(), onMessage: vi.fn(), onText: vi.fn(), onDeleted: vi.fn() }
}))

vi.mock('@main/stores/conversation', () => ({ useConversationStore: () => conversationStore }))
vi.mock('@main/stores/connection', () => ({ useConnectionStore: () => connectionStore }))
vi.mock('@main/stores/notification', () => ({ useNotificationStore: () => ({ fetchStats: vi.fn() }) }))
vi.mock('@main/stores/users', () => ({ useUsersStore: () => ({}) }))
vi.mock('@main/stores/user', () => ({ useUserStore: () => ({}) }))
vi.mock('@main/stores/aiThread', () => ({ useAIThreadStore: () => aiThreadStore }))
vi.mock('@main/stores/juno', () => ({ useJunoStore: () => junoStore }))
vi.mock('@shared-ui/composables/useNotificationSound', () => ({ playNotificationSound: vi.fn() }))

let sockets
let listeners

class FakeSocket {
  static CONNECTING = 0
  static OPEN = 1

  constructor () {
    this.readyState = FakeSocket.CONNECTING
    this.listeners = {}
    this.sent = []
    this.closed = false
    sockets.push(this)
  }

  addEventListener (type, handler) { this.listeners[type] = handler }
  send (payload) { this.sent.push(JSON.parse(payload)) }
  close () { this.closed = true }
  emit (type) {
    if (type === 'open') this.readyState = FakeSocket.OPEN
    this.listeners[type]({ target: this })
  }
}

beforeEach(() => {
  sockets = []
  listeners = {}
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => { listeners[type] = listener })
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('websocket reconnect timers', () => {
  it('restores subscriptions and history when focus arrives during the retry delay', () => {
    const client = new WebSocketClient()
    client.init()
    client.reconnect()
    listeners.focus()
    vi.advanceTimersByTime(1000)
    const current = sockets[1]
    current.emit('open')

    expect(current.sent).toEqual([
      { type: WS_EVENT.LIST_SUBSCRIBE_REPLACE, data: { uuids: ['conversation-a'] } },
      { type: WS_EVENT.CONVERSATION_SUBSCRIBE, data: { conversation_uuid: 'conversation-a' } }
    ])
    expect(conversationStore.refreshMessagesAfterReconnect).toHaveBeenCalledOnce()
    expect(aiThreadStore.fetchThreads).toHaveBeenCalledOnce()
    expect(junoStore.load).toHaveBeenCalledOnce()
  })

  it('lets focus restart retries after reaching the attempt limit', () => {
    const client = new WebSocketClient()
    client.init()
    client.reconnectAttempts = client.maxReconnectAttempts
    client.reconnect()
    expect(connectionStore.setConnectionFailed).toHaveBeenLastCalledWith(true)

    listeners.focus()
    vi.advanceTimersByTime(1000)
    sockets[1].emit('open')

    expect(sockets).toHaveLength(2)
    expect(connectionStore.setConnectionFailed).toHaveBeenLastCalledWith(false)
    expect(conversationStore.refreshMessagesAfterReconnect).toHaveBeenCalledOnce()
  })

  it('keeps a successful connection and its subscriptions after focus schedules another retry', () => {
    const client = new WebSocketClient()
    client.init()
    client.reconnect()
    vi.advanceTimersByTime(1000)
    const current = sockets[1]
    listeners.focus()
    current.emit('open')
    vi.advanceTimersByTime(1000)

    expect(sockets).toHaveLength(2)
    expect(client.socket).toBe(current)
    expect(current.closed).toBe(false)
    expect(client.reconnectTimer).toBeNull()
    expect(current.sent).toEqual([
      { type: WS_EVENT.LIST_SUBSCRIBE_REPLACE, data: { uuids: ['conversation-a'] } },
      { type: WS_EVENT.CONVERSATION_SUBSCRIBE, data: { conversation_uuid: 'conversation-a' } }
    ])
    expect(conversationStore.refreshMessagesAfterReconnect).toHaveBeenCalledOnce()
  })

  it('keeps the current retry when a superseded socket opens', () => {
    const client = new WebSocketClient()
    client.init()
    const superseded = sockets[0]
    client.reconnect()
    vi.advanceTimersByTime(1000)
    listeners.focus()
    const timer = client.reconnectTimer
    superseded.emit('open')

    expect(client.reconnectTimer).toBe(timer)
    expect(conversationStore.refreshMessagesAfterReconnect).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(3)
  })
})

describe('Juno events', () => {
  it('brings its messages, its answers while they are written, and what was deleted elsewhere', () => {
    const client = new WebSocketClient()
    client.connect()
    const receive = (type, data) =>
      client.handleMessage({ target: sockets[0], data: JSON.stringify({ type, data }) })
    receive('juno_message', { uuid: 'a', status: 'running' })
    receive('juno_text', { uuid: 'a', html: '<p>Oi</p>' })
    expect(junoStore.onMessage).toHaveBeenCalledWith({ uuid: 'a', status: 'running' })
    expect(junoStore.onText).toHaveBeenCalledWith({ uuid: 'a', html: '<p>Oi</p>' })
    receive('juno_deleted', { ids: [1, 2] })
    expect(junoStore.onDeleted).toHaveBeenCalledWith({ ids: [1, 2] })
  })
})

describe('Viajud events', () => {
  it('passes what changed on to the open screen', () => {
    const client = new WebSocketClient()
    client.connect()
    const seen = []
    const listen = (type, value) => seen.push([type, value])
    viajudEvents.on('*', listen)
    const receive = (type, data) =>
      client.handleMessage({ target: sockets[0], data: JSON.stringify({ type, data }) })
    receive('viajud_processos', { ids: [3, 4] })
    receive('viajud_listas', { sistemas: ['projudi'] })
    receive('viajud_novas', { sistema: 'eproc', nome: 'eproc (TJPR)', quantidade: 2 })
    viajudEvents.off('*', listen)
    expect(seen).toEqual([
      ['processos', [3, 4]],
      ['listas', ['projudi']],
      ['novas', { sistema: 'eproc', nome: 'eproc (TJPR)', quantidade: 2 }]
    ])
  })
})
