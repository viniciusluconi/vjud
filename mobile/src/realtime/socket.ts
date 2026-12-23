import { create } from 'zustand'

import type { Connection } from '@/api/client'
import { events, type ServerEvents } from './events'

interface ConnectionState {
  connected: boolean
  /** Trying to come back after a drop. */
  connecting: boolean
}

export const useConnection = create<ConnectionState>(() => ({
  connected: false,
  connecting: false
}))

const FIRST_DELAY = 1000
const MAX_DELAY = 30_000
const PING_INTERVAL = 30_000
const PONG_LIMIT = 90_000

let connection: Connection | null = null
let socket: WebSocket | null = null
let delay = FIRST_DELAY
let retry: ReturnType<typeof setTimeout> | undefined
let ping: ReturnType<typeof setInterval> | undefined
let lastPong = 0
let dropped = false

// What this phone follows, repeated to the server after every reconnection.
let followedList: string[] = []
let followedConversation: string | null = null

/** connect opens the live connection of the session and keeps it open. */
export function connect(to: Connection) {
  connection = to
  dropped = false
  delay = FIRST_DELAY
  open()
}

/** disconnect ends it for good, when the session ends. */
export function disconnect() {
  connection = null
  followedList = []
  followedConversation = null
  close()
  useConnection.setState({ connected: false, connecting: false })
}

/** pause closes it while the app is in the background, where iOS would freeze it. */
export function pause() {
  dropped = connection !== null
  close()
  useConnection.setState({ connected: false, connecting: false })
}

/** resume opens it again at once: when the app comes back, or when the phone finds a network. */
export function resume() {
  if (!connection || socket?.readyState === WebSocket.OPEN) return
  delay = FIRST_DELAY
  open()
}

function close() {
  clearTimeout(retry)
  clearInterval(ping)
  retry = undefined
  const old = socket
  socket = null
  old?.close()
}

function open() {
  if (!connection) return
  close()
  const { server, headers } = connection
  // The server only accepts the connection from its own origin.
  const options = { headers: { ...headers, Origin: server } }
  const current = new (
    WebSocket as unknown as new (url: string, protocols: string[], options: object) => WebSocket
  )(`${server.replace(/^http/, 'ws')}/ws`, [], options)
  socket = current
  current.onopen = () => {
    if (socket !== current) return
    delay = FIRST_DELAY
    lastPong = Date.now()
    useConnection.setState({ connected: true, connecting: false })
    ping = setInterval(keepAlive, PING_INTERVAL)
    write('ping')
    if (followedList.length) send('list_subscribe_replace', { uuids: followedList })
    if (followedConversation)
      send('conversation_subscribe', { conversation_uuid: followedConversation })
    if (dropped) events.emit('reconnected')
    dropped = false
  }
  current.onmessage = ({ data }) => {
    if (socket === current && typeof data === 'string') receive(data)
  }
  current.onerror = () => lost(current)
  current.onclose = () => lost(current)
}

function lost(closed: WebSocket) {
  if (socket !== closed) return
  close()
  dropped = true
  useConnection.setState({ connected: false, connecting: true })
  retry = setTimeout(open, delay)
  delay = Math.min(delay * 1.5, MAX_DELAY)
}

function keepAlive() {
  if (Date.now() - lastPong > PONG_LIMIT && socket) lost(socket)
  else write('ping')
}

function receive(data: string) {
  if (data === 'pong') {
    lastPong = Date.now()
    return
  }
  let message: { type?: string; data?: unknown }
  try {
    message = JSON.parse(data)
  } catch {
    return
  }
  if (message.type) events.emit(message.type as keyof ServerEvents, message.data as never)
}

function write(text: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(text)
}

const send = (type: string, data: object) => write(JSON.stringify({ type, data }))

/** followList asks for the live changes of the conversations on the screen. */
export function followList(uuids: string[]) {
  followedList = uuids
  send('list_subscribe_replace', { uuids })
}

/** followConversation asks for the live changes of the open conversation. */
export function followConversation(uuid: string | null) {
  followedConversation = uuid
  if (uuid) send('conversation_subscribe', { conversation_uuid: uuid })
}

/** currentConversation is the conversation the person has open, if any. */
export const currentConversation = () => followedConversation

/** sendTyping tells the customer's chat that someone is writing. */
export const sendTyping = (uuid: string, typing: boolean, isPrivate: boolean) =>
  send('typing', { conversation_uuid: uuid, is_typing: typing, is_private_message: isPrivate })
