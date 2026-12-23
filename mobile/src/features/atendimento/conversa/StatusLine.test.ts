import type { Message } from '@/api/types/atendimento'
import { statusTail } from './StatusLine'
import { answer, message } from './testMessages'

const FONT_SIZE = 17
const room = (of: Message, fontSize = FONT_SIZE) =>
  statusTail(of, { inbox_channel: 'whatsapp' }, fontSize).length

test('the text leaves more room at its end when there is more beside the time', () => {
  const time = room(message())
  expect(time).toBeGreaterThan(0)
  expect(room(answer())).toBeGreaterThan(time)
  expect(room(answer({ status: 'pending' }))).toBeGreaterThan(time)
  expect(room(answer({ private: true }))).toBeGreaterThan(time)
  expect(room(answer({ meta: { wa_business_app: true } }))).toBeGreaterThan(room(answer()))
})

test('what was not sent has its mark beside the bubble, and only the time in it', () => {
  expect(room(answer({ status: 'failed' }))).toBe(room(message()))
})

test('a smaller letter needs more spaces for the same room', () => {
  expect(room(message(), 13)).toBeGreaterThan(room(message()))
})

test('the spaces never leave each other, so the time takes a line of its own when they do not fit', () => {
  expect(statusTail(message(), { inbox_channel: 'whatsapp' }, FONT_SIZE)).toMatch(/^ \u00a0+$/)
})
