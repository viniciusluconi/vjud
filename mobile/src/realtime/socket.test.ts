import { events } from './events'
import {
  connect,
  disconnect,
  followConversation,
  followList,
  pause,
  resume,
  useConnection
} from './socket'

class FakeSocket {
  static all: FakeSocket[] = []
  static OPEN = 1
  readyState = 0
  sent: string[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: () => void
  constructor(
    readonly url: string,
    readonly protocols: string[],
    readonly options: { headers: Record<string, string> }
  ) {
    FakeSocket.all.push(this)
  }
  send(text: string) {
    this.sent.push(text)
  }
  close() {
    this.readyState = 3
    this.onclose?.()
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
}

const connection = {
  server: 'https://vjud.exemplo.invalid',
  headers: { Authorization: 'Bearer vja_teste' }
}
const last = () => FakeSocket.all.at(-1)!

beforeEach(() => {
  jest.useFakeTimers()
  FakeSocket.all = []
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
})

afterEach(() => {
  disconnect()
  jest.useRealTimers()
})

test("opens with the session and the server's own origin", () => {
  connect(connection)
  expect(last().url).toBe('wss://vjud.exemplo.invalid/ws')
  expect(last().options.headers).toEqual({
    Authorization: 'Bearer vja_teste',
    Origin: 'https://vjud.exemplo.invalid'
  })
  last().open()
  expect(useConnection.getState().connected).toBe(true)
  expect(last().sent).toContain('ping')
})

test('gives each event of the server to who listens', () => {
  const heard = jest.fn()
  events.on('viajud_processos', heard)
  connect(connection)
  last().open()
  last().onmessage?.({ data: '{"type":"viajud_processos","data":{"ids":[3]}}' })
  last().onmessage?.({ data: 'pong' })
  last().onmessage?.({ data: 'not json' })
  expect(heard).toHaveBeenCalledTimes(1)
  expect(heard).toHaveBeenCalledWith({ ids: [3] })
  events.off('viajud_processos', heard)
})

test('a drop is tried again, each time later, and the screens hear about the return', () => {
  const back = jest.fn()
  events.on('reconnected', back)
  followList(['a', 'b'])
  followConversation('a')
  connect(connection)
  last().open()
  expect(back).not.toHaveBeenCalled()

  last().close()
  expect(useConnection.getState()).toEqual({ connected: false, connecting: true })
  jest.advanceTimersByTime(999)
  expect(FakeSocket.all).toHaveLength(1)
  jest.advanceTimersByTime(1)
  expect(FakeSocket.all).toHaveLength(2)
  last().close()
  jest.advanceTimersByTime(1499)
  expect(FakeSocket.all).toHaveLength(2)
  jest.advanceTimersByTime(1)
  last().open()
  expect(back).toHaveBeenCalledTimes(1)
  expect(last().sent.map((text) => (text === 'ping' ? text : JSON.parse(text)))).toEqual([
    'ping',
    { type: 'list_subscribe_replace', data: { uuids: ['a', 'b'] } },
    { type: 'conversation_subscribe', data: { conversation_uuid: 'a' } }
  ])
  events.off('reconnected', back)
})

test('a connection that stopped answering is opened again', () => {
  connect(connection)
  last().open()
  jest.advanceTimersByTime(150_000)
  expect(FakeSocket.all.length).toBeGreaterThan(1)
})

test('in the background it closes, and coming back reads what was missed', () => {
  const back = jest.fn()
  events.on('reconnected', back)
  connect(connection)
  last().open()
  pause()
  jest.advanceTimersByTime(60_000)
  expect(FakeSocket.all).toHaveLength(1)
  resume()
  last().open()
  expect(back).toHaveBeenCalledTimes(1)
  events.off('reconnected', back)
})

test('after signing out nothing opens it again', () => {
  connect(connection)
  last().open()
  disconnect()
  resume()
  jest.advanceTimersByTime(60_000)
  expect(FakeSocket.all).toHaveLength(1)
})
