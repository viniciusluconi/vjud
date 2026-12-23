import type { OutgoingMessage } from '../compositor/outbox'
import { buildRows, unreadOf, type Row } from './rows'
import { answer, CONVERSATION, ME, message } from './testMessages'

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString()

/** The rows from top to bottom, as they are read on the screen: a run goes from ">" to "<". */
const read = (rows: Row[]) =>
  [...rows].reverse().map((row) => {
    if (row.kind === 'day') return 'dia'
    if (row.kind === 'unread') return `${row.unread.count} novas`
    if (row.kind === 'activity') return 'aviso'
    return `${row.first ? '>' : ' '}${row.message.uuid}${row.last ? '<' : ' '}`
  })

const build = (
  messages: Parameters<typeof buildRows>[0],
  outgoing: OutgoingMessage[] = [],
  unread: Parameters<typeof buildRows>[2]['unread'] = null
) => buildRows([...messages].reverse(), outgoing, { me: ME, unread })

const outgoing = (fields: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  echoId: 'pending-1',
  conversation: CONVERSATION,
  private: false,
  html: '<p>Já vou ver</p>',
  text: 'Já vou ver',
  files: [],
  createdAt: at(22, 10, 30),
  state: 'sending',
  ...fields
})

test('each day is named over its first message', () => {
  const rows = build([
    message({ uuid: 'a', created_at: at(21, 23, 59) }),
    message({ uuid: 'b', created_at: at(22, 0, 1) })
  ])
  expect(read(rows)).toEqual(['dia', '>a<', 'dia', '>b<'])
})

test('messages of one person make a run: its first says whose it is, and its last has the tail', () => {
  const rows = build([
    message({ uuid: 'a', created_at: at(22, 9, 0) }),
    message({ uuid: 'b', created_at: at(22, 9, 1) }),
    answer({ uuid: 'c', created_at: at(22, 9, 2) }),
    answer({ uuid: 'd', created_at: at(22, 9, 3), sender_id: 9 }),
    answer({ uuid: 'e', created_at: at(22, 9, 4), sender_id: 9, private: true })
  ])
  expect(read(rows)).toEqual(['dia', '>a ', ' b<', '>c<', '>d<', '>e<'])
})

test('a notice and a message that failed break the run', () => {
  const rows = build([
    answer({ uuid: 'a', created_at: at(22, 9, 0) }),
    message({ uuid: 'n', type: 'activity', created_at: at(22, 9, 1) }),
    answer({ uuid: 'b', created_at: at(22, 9, 2) }),
    answer({ uuid: 'c', created_at: at(22, 9, 3), status: 'failed' }),
    answer({ uuid: 'd', created_at: at(22, 9, 4) })
  ])
  expect(read(rows)).toEqual(['dia', '>a<', 'aviso', '>b<', '>c<', '>d<'])
})

test('what is being sent goes at the end, with its state', () => {
  const rows = build(
    [answer({ uuid: 'a', created_at: at(22, 9, 0) })],
    [outgoing({ state: 'uncertain' }), outgoing({ echoId: 'pending-2' })]
  )
  expect(read(rows)).toEqual(['dia', '>a<', '>pending-1<', '>pending-2<'])
  expect(rows[1]).toMatchObject({ kind: 'message', message: { status: 'failed' } })
  expect(rows[0]).toMatchObject({ kind: 'message', message: { status: 'pending' } })
})

test('what was not sent stays where it was said, and goes to the end when it is sent again', () => {
  const messages = [
    message({ uuid: 'a', created_at: at(22, 10, 0) }),
    message({ uuid: 'b', created_at: at(22, 10, 40) })
  ]
  const failed = outgoing({ state: 'failed', createdAt: at(22, 10, 30) })
  expect(read(build(messages, [failed]))).toEqual(['dia', '>a<', '>pending-1<', '>b<'])
  const again = outgoing({ state: 'sending', createdAt: at(22, 10, 30) })
  expect(read(build(messages, [again]))).toEqual(['dia', '>a ', ' b<', '>pending-1<'])
})

test('the server message takes the place of the one being sent, in the same row', () => {
  const waiting = build([], [outgoing()])
  const arrived = build(
    [answer({ uuid: 'z', created_at: at(22, 10, 30), meta: { echo_id: 'pending-1' } })],
    [outgoing()]
  )
  expect(read(arrived)).toEqual(['dia', '>z<'])
  expect(arrived[0]!.key).toBe(waiting[0]!.key)
})

test('what was not read is marked before its first message, under the day', () => {
  const messages = [
    message({ uuid: 'a', created_at: at(21, 9) }),
    message({ uuid: 'b', created_at: at(22, 9) }),
    message({ uuid: 'c', created_at: at(22, 10) })
  ]
  const unread = unreadOf([...messages].reverse(), 2, ME.id)
  expect(read(build(messages, [], unread))).toEqual(['dia', '>a<', 'dia', '2 novas', '>b ', ' c<'])
})

test('the mark of what was not read parts a run', () => {
  const messages = [
    message({ uuid: 'a', created_at: at(22, 9, 0) }),
    message({ uuid: 'b', created_at: at(22, 9, 1) }),
    message({ uuid: 'c', created_at: at(22, 9, 2) })
  ]
  const unread = unreadOf([...messages].reverse(), 1, ME.id)
  expect(read(build(messages, [], unread))).toEqual(['dia', '>a ', ' b<', '1 novas', '>c<'])
})

test('notices and what the person sent do not count as not read', () => {
  const messages = [
    message({ uuid: 'c', id: 3 }),
    message({ uuid: 'n', id: 2, type: 'activity' }),
    answer({ uuid: 'a', id: 1 })
  ]
  expect(unreadOf(messages, 3, ME.id)).toEqual({ uuid: 'c', count: 1, many: false })
  expect(unreadOf(messages.slice(1), 2, ME.id)).toBeNull()
})

test('ten is as far as the server counts', () => {
  const messages = Array.from({ length: 12 }, (_, id) => message({ id: 12 - id }))
  expect(unreadOf(messages, 10, ME.id)).toMatchObject({ count: 10, many: true })
})

test('no two rows have the same key when the clock of the phone is a day behind', () => {
  const rows = build(
    [message({ uuid: 'a', created_at: at(21, 9) }), message({ uuid: 'b', created_at: at(22, 9) })],
    [outgoing({ createdAt: at(21, 9, 30) })]
  )
  expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length)
})

test('a private message that is not of the office is not drawn', () => {
  expect(read(build([message({ private: true })]))).toEqual([])
})
