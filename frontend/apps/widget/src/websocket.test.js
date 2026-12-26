// @vitest-environment jsdom
import { describe, test, expect, beforeEach, vi } from 'vitest'

const chatStore = {
  addMessageToConversation: vi.fn(),
  fetchConversations: vi.fn().mockResolvedValue(true),
  currentConversation: null
}
const widgetStore = {
  setConnectionFailed: vi.fn(),
  setConnecting: vi.fn(),
  setConnected: vi.fn(),
  isOpen: false,
  isInChatView: false
}

vi.mock('./store/chat.js', () => ({ useChatStore: () => chatStore }))
vi.mock('./store/widget.js', () => ({ useWidgetStore: () => widgetStore }))
vi.mock('@shared-ui/composables/useNotificationSound.js', () => ({ playNotificationSound: vi.fn() }))

const sockets = []

class FakeSocket {
  constructor() {
    this.readyState = FakeSocket.CONNECTING
    this.listeners = {}
    this.closed = false
    this.sent = []
    sockets.push(this)
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler
  }

  send(payload) {
    this.sent.push(payload)
  }

  close() {
    this.closed = true
  }

  emit(type, data) {
    this.listeners[type]({ target: this, data })
  }
}
FakeSocket.CONNECTING = 0
FakeSocket.OPEN = 1

const newMessageFrame = (body) =>
  JSON.stringify({
    type: 'new_message',
    data: { conversation_uuid: 'convo-1', content: body, author: { type: 'agent' } }
  })

let WidgetWebSocketClient

describe('Widget websocket client', () => {
  beforeEach(async () => {
    sockets.length = 0
    vi.clearAllMocks()
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.useFakeTimers()
    WidgetWebSocketClient = (await import('./websocket.js')).WidgetWebSocketClient
  })

  const connected = () => {
    const client = new WidgetWebSocketClient()
    client.init('token', 'inbox-uuid')
    return client
  }

  test('closes the previous socket before opening a new one', () => {
    const client = connected()
    const first = sockets[0]

    client.reconnect()
    vi.advanceTimersByTime(2000)

    expect(sockets).toHaveLength(2)
    expect(first.closed).toBe(true)
  })

  test('a superseded socket cannot trigger another reconnect', () => {
    const client = connected()
    const first = sockets[0]

    client.reconnect()
    vi.advanceTimersByTime(2000)
    expect(sockets).toHaveLength(2)

    first.emit('close')
    vi.advanceTimersByTime(10000)

    expect(sockets).toHaveLength(2)
  })

  test('a superseded socket cannot deliver messages into the store', () => {
    const client = connected()
    const first = sockets[0]

    client.reconnect()
    vi.advanceTimersByTime(2000)

    first.emit('message', newMessageFrame('from the dead socket'))

    expect(chatStore.addMessageToConversation).not.toHaveBeenCalled()
  })

  test('the current socket still delivers messages', () => {
    connected()

    sockets[0].emit('message', newMessageFrame('hello'))

    expect(chatStore.addMessageToConversation).toHaveBeenCalledWith(
      'convo-1',
      expect.objectContaining({ content: 'hello' })
    )
  })

  test('a superseded socket cannot mark the connection healthy', () => {
    const client = connected()
    const first = sockets[0]

    client.reconnect()
    vi.advanceTimersByTime(2000)
    vi.clearAllMocks()

    first.emit('open')

    expect(widgetStore.setConnectionFailed).not.toHaveBeenCalled()
  })

  const joined = JSON.stringify({ type: 'joined' })

  test('only counts as connected once the inbox lets it in', () => {
    connected()
    sockets[0].readyState = FakeSocket.OPEN
    sockets[0].emit('open')
    expect(widgetStore.setConnectionFailed).not.toHaveBeenCalled()
    expect(chatStore.fetchConversations).not.toHaveBeenCalled()

    sockets[0].emit('message', joined)
    sockets[0].emit('message', joined)
    expect(widgetStore.setConnectionFailed).toHaveBeenCalledWith(false)
    expect(chatStore.fetchConversations).toHaveBeenCalledTimes(1)
  })

  test('a refused join does not restart the count of attempts', () => {
    const client = connected()
    for (let i = 0; i < 3; i++) {
      sockets.at(-1).emit('open')
      sockets.at(-1).emit('close')
      vi.advanceTimersByTime(2000)
    }
    expect(sockets).toHaveLength(4)
    expect(client.reconnectAttempts).toBe(3)
  })

  test('goes on trying, slowly, after telling the visitor it failed', () => {
    const client = connected()
    client.reconnectAttempts = client.maxReconnectAttempts
    sockets[0].emit('close')
    expect(widgetStore.setConnectionFailed).toHaveBeenCalledWith(true)

    vi.advanceTimersByTime(2000)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(28000)
    expect(sockets).toHaveLength(2)
  })

  test('page visits wait for an open socket', () => {
    const client = connected()

    client.sendPageVisit('https://example.com/docs', 'Docs')
    expect(sockets[0].sent).toHaveLength(0)

    sockets[0].readyState = FakeSocket.OPEN
    client.sendPageVisit('https://example.com/docs', 'Docs')

    expect(sockets[0].sent).toEqual([
      JSON.stringify({
        type: 'page_visit',
        data: { url: 'https://example.com/docs', title: 'Docs' }
      })
    ])
  })
})
