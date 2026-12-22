import { statusTail, tickOf } from './StatusLine'
import { answer, message } from './testMessages'

const whatsApp = { inbox_channel: 'whatsapp' as const }
const sent = (provider_status?: 'sent' | 'delivered' | 'read' | 'failed') =>
  answer({ status: 'sent', meta: provider_status ? { provider_status } : {} })

test('on WhatsApp the ticks say what WhatsApp told', () => {
  expect(tickOf(sent(), whatsApp)).toBe('sent')
  expect(tickOf(sent('delivered'), whatsApp)).toBe('delivered')
  expect(tickOf(sent('read'), whatsApp)).toBe('read')
})

test('in the chat of the site a message is read once the visitor came after it', () => {
  const said = answer({ created_at: '2026-12-22T12:00:00Z' })
  const seenAt = (contact_last_seen_at: string | null) => ({
    inbox_channel: 'livechat' as const,
    contact_last_seen_at
  })
  expect(tickOf(said, seenAt(null))).toBe('sent')
  expect(tickOf(said, seenAt('2026-12-22T11:59:00Z'))).toBe('sent')
  expect(tickOf(said, seenAt('2026-12-22T12:01:00Z'))).toBe('read')
})

test('notes, what did not go and what the contact wrote have no ticks', () => {
  expect(tickOf(answer({ private: true }), whatsApp)).toBeNull()
  expect(tickOf(answer({ status: 'failed' }), whatsApp)).toBeNull()
  expect(tickOf(answer({ status: 'pending' }), whatsApp)).toBeNull()
  expect(tickOf(message(), whatsApp)).toBeNull()
})

test('the text leaves more room at its end when there is more beside the time', () => {
  const room = (of: Parameters<typeof statusTail>[0]) =>
    statusTail(of, whatsApp, { canRetry: true, fontSize: 16 }).length
  expect(room(message())).toBeGreaterThan(0)
  expect(room(sent('read'))).toBeGreaterThan(room(message()))
  expect(room(answer({ status: 'failed' }))).toBeGreaterThan(room(sent('read')))
})
