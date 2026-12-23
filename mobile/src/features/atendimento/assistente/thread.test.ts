import type { AIThreadMessage } from '@/api/types/atendimento'
import type { ThreadMeta } from '@/shared/atendimento'
import { forTouch, kindLabel, outcomeOf, rowsOf, whenText } from './thread'

const message = (change: Partial<AIThreadMessage> = {}) =>
  ({
    uuid: 'a',
    id: 1,
    assistant_id: 1,
    author: 'ai',
    author_id: null,
    author_name: '',
    kind: 'message',
    status: '',
    content: '',
    meta: {},
    conversation_uuid: null,
    due_at: null,
    created_at: '2026-12-15T10:00:00-03:00',
    updated_at: '2026-12-15T10:00:00-03:00',
    ...change
  }) as AIThreadMessage

const ai = (kind: AIThreadMessage['kind'], status: string, meta: ThreadMeta = {}) =>
  message({ kind, status, meta: meta as AIThreadMessage['meta'] })

const fromTeam = (change: Partial<AIThreadMessage> = {}) =>
  message({ author: 'agent', author_id: 7, author_name: 'Helena Duarte', ...change })

describe('texts', () => {
  test('a request is named by the kind of note it came from', () => {
    expect(kindLabel(ai('request', 'pending', { note_kind: 'execucao' }))).toBe('Pedido · execução')
    expect(kindLabel(fromTeam())).toBe('')
  })

  test('what became of a message says who decided and when, if that is known', () => {
    const texts = (item: AIThreadMessage) => outcomeOf(item, new Date()).map(({ text }) => text)
    const today = new Date()
    today.setHours(9, 5)
    const decided = { decided_by: 'Ana', decided_at: today.toISOString() }
    expect(texts(ai('request', 'accepted', decided))).toEqual([
      'Sugestão aceita por Ana · hoje às 09:05',
      'A IA está continuando a conversa…'
    ])
    expect(texts(ai('request', 'rejected', { decided_by: 'Ana' }))).toEqual(['Recusado por Ana'])
  })

  test('without a reason there is no line for it', () => {
    const paid = { result: 'not_needed', result_text: 'não precisa mais enviar: já pagou' }
    expect(outcomeOf(ai('confirm', 'revised', paid), new Date())).toEqual([
      { text: 'Não foi preciso enviar.', tone: 'muted' },
      { text: 'Já pagou.', tone: 'muted' }
    ])
    const silent = { ...paid, result_text: 'não precisa mais enviar: ' }
    expect(outcomeOf(ai('confirm', 'revised', silent), new Date())).toHaveLength(1)
  })

  test('a date near today is said by name', () => {
    const now = new Date(2026, 11, 15, 12, 0)
    const at = (day: number, hour: number) =>
      whenText(new Date(2026, 11, day, hour, 5).toISOString(), now)
    expect(at(16, 9)).toBe('amanhã às 09:05')
    expect(at(18, 10)).toBe('sex., 18/12 às 10:05')
    expect(whenText(null, now)).toBe('')
  })

  test('the instruction for a mouse becomes one for the finger', () => {
    expect(
      forTouch('Para responder, clique com o botão direito no balão do pedido e escolha Responder.')
    ).toBe('Para responder, toque e segure o balão do pedido e escolha Responder.')
  })
})

test('a day, another author and the first unread message each begin a run', () => {
  const rows = rowsOf(
    [
      message({ uuid: 'a', id: 1, created_at: '2026-12-14T10:00:00-03:00' }),
      message({ uuid: 'b', id: 2, created_at: '2026-12-15T10:00:00-03:00' }),
      message({ uuid: 'c', id: 3, created_at: '2026-12-15T10:01:00-03:00' }),
      fromTeam({ uuid: 'd', id: 4, created_at: '2026-12-15T10:02:00-03:00' }),
      message({ uuid: 'e', id: 5, created_at: '2026-12-15T10:03:00-03:00' }),
      message({ uuid: 'f', id: 6, created_at: '2026-12-15T10:04:00-03:00' }),
      message({ uuid: 'g', id: 7, created_at: '2026-12-15T10:05:00-03:00' })
    ],
    6
  )
  const those = (which: 'day' | 'first' | 'unread') =>
    rows.filter((row) => row[which]).map((row) => row.message.uuid)
  expect(those('day')).toEqual(['a', 'b'])
  expect(those('unread')).toEqual(['f'])
  expect(those('first')).toEqual(['a', 'b', 'd', 'e', 'f'])
})
