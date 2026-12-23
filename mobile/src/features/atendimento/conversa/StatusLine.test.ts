import { statusTail } from './StatusLine'
import { answer, message } from './testMessages'

test('the text leaves more room at its end when there is more beside the time', () => {
  const room = (of: Parameters<typeof statusTail>[0]) =>
    statusTail(of, { inbox_channel: 'whatsapp' }, { canRetry: true, fontSize: 16 }).length
  expect(room(message())).toBeGreaterThan(0)
  expect(room(answer())).toBeGreaterThan(room(message()))
  expect(room(answer({ status: 'failed' }))).toBeGreaterThan(room(answer()))
})
