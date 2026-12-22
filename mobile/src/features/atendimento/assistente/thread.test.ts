import type { AIThreadMessage } from '@/api/types/atendimento'
import {
  actionsOf,
  forTouch,
  isAwaiting,
  kindLabel,
  mergeThread,
  outcomeOf,
  quoteText,
  rowsOf,
  sentence,
  whenText,
  type ThreadMeta
} from './thread'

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

const ai = (
  kind: AIThreadMessage['kind'],
  status: string,
  meta: ThreadMeta = {},
  change: Partial<AIThreadMessage> = {}
) => message({ kind, status, meta: meta as AIThreadMessage['meta'], ...change })

const fromTeam = (change: Partial<AIThreadMessage> = {}) =>
  message({ author: 'agent', author_id: 7, author_name: 'Helena Duarte', ...change })

const texts = (item: AIThreadMessage) => outcomeOf(item).map(({ text }) => text)

describe('what waits for the team', () => {
  test('only a request or a confirmation not decided yet', () => {
    expect(isAwaiting(ai('request', 'pending'))).toBe(true)
    expect(isAwaiting(ai('confirm', 'pending'))).toBe(true)
    expect(isAwaiting(ai('request', 'accepted'))).toBe(false)
    expect(isAwaiting(ai('schedule', 'scheduled'))).toBe(false)
    expect(isAwaiting(fromTeam({ status: 'pending' }))).toBe(false)
  })

  test('a request is named by the kind of note it came from', () => {
    expect(kindLabel(ai('request', 'pending', { note_kind: 'execucao' }))).toBe('Pedido · execução')
    expect(kindLabel(ai('note', '', { note_kind: 'registro' }))).toBe('Registro')
    expect(kindLabel(ai('confirm', 'pending'))).toBe('Confirmar envio')
    expect(kindLabel(ai('note', '', { text: 'Entendido.' }))).toBe('')
    expect(kindLabel(fromTeam({ kind: 'request' }))).toBe('')
  })
})

describe('buttons', () => {
  test('a request with a suggestion is accepted or refused; without one, it is resolved', () => {
    const suggestion = [{ texto: 'Oferecer 10%' }]
    expect(actionsOf(ai('request', 'pending', { suggestion }))).toEqual(['accept', 'reject'])
    expect(actionsOf(ai('request', 'pending', { todo: ['Ligar'] }))).toEqual(['resolve'])
    expect(actionsOf(ai('request', 'accepted', { suggestion }))).toEqual([])
  })

  test('a confirmation is sent or not while it waits, and a return is cancelled while it is ahead', () => {
    expect(actionsOf(ai('confirm', 'pending'))).toEqual(['send', 'skip'])
    expect(actionsOf(ai('confirm', 'sent'))).toEqual([])
    expect(actionsOf(ai('schedule', 'scheduled'))).toEqual(['cancel'])
    expect(actionsOf(ai('schedule', 'preparing'))).toEqual(['cancel'])
    expect(actionsOf(ai('schedule', 'asked'))).toEqual([])
  })

  test('a lesson is forgotten and used again', () => {
    expect(actionsOf(ai('lesson', 'active'))).toEqual(['forget'])
    expect(actionsOf(ai('lesson', 'forgotten'))).toEqual(['restore'])
  })

  test('a message of the team has none', () => {
    expect(actionsOf(fromTeam({ kind: 'request', status: 'pending' }))).toEqual([])
  })
})

describe('what became of it', () => {
  test('who accepted, and what the assistant did then', () => {
    const decided = { decided_by: 'Ana', decided_at: '' }
    expect(texts(ai('request', 'accepted', decided))).toEqual([
      'Sugestão aceita por Ana',
      'A IA está continuando a conversa…'
    ])
    const sent = { ...decided, applied_at: '2026-12-15T13:00:00Z', result: 'sent' }
    expect(texts(ai('request', 'answered', sent))).toEqual([
      'Respondido por Ana',
      'A IA respondeu ao devedor seguindo a resposta da equipe.'
    ])
    expect(texts(ai('request', 'accepted', sent))[1]).not.toBe(
      texts(ai('request', 'answered', sent))[1]
    )
  })

  test('it warns when WhatsApp would not take the message now', () => {
    expect(outcomeOf(ai('confirm', 'pending', { window_note: 'closed' }))[0]?.tone).toBe('warning')
    expect(outcomeOf(ai('confirm', 'pending', { window_note: 'linked' }))[0]?.tone).toBe('muted')
    expect(outcomeOf(ai('confirm', 'pending'))).toEqual([])
  })

  test("the server's note becomes a sentence", () => {
    const why = 'a conversa mudou desde que a mensagem foi escrita'
    expect(outcomeOf(ai('confirm', 'revising', { result_text: why }))[1]).toEqual({
      text: 'A conversa mudou desde que a mensagem foi escrita.',
      tone: 'muted'
    })
  })

  test('the reason for not sending is said once', () => {
    const paid = {
      result: 'not_needed',
      result_text: 'não precisa mais enviar: a devedora já pagou'
    }
    expect(texts(ai('confirm', 'revised', paid))).toEqual([
      'Não foi preciso enviar.',
      'A devedora já pagou.'
    ])
    expect(texts(ai('confirm', 'revised', { result: 'revised' }))).toEqual([
      'Substituída por uma versão nova.'
    ])
  })

  test('a lesson the team forgot is not the same as one that was replaced', () => {
    expect(texts(ai('lesson', 'forgotten', { decided_by: 'Ana' }))).toEqual(['Esquecido por Ana'])
    expect(texts(ai('lesson', 'forgotten', { result_text: 'substituída' }))).toEqual([
      'Não está mais em uso.',
      'Substituída.'
    ])
  })
})

describe('texts', () => {
  const now = new Date(2026, 11, 15, 12, 0)
  const at = (day: number, hour: number, minute = 0) =>
    whenText(new Date(2026, 11, day, hour, minute).toISOString(), now)

  test('a date near today is said by name', () => {
    expect(at(15, 9, 5)).toBe('hoje às 09:05')
    expect(at(16, 10)).toBe('amanhã às 10:00')
    expect(at(14, 18, 30)).toBe('ontem às 18:30')
    expect(at(18, 10)).toBe('sex., 18/12 às 10:00')
    expect(whenText(null, now)).toBe('')
  })

  test('a fragment becomes a sentence, and a sentence stays as it is', () => {
    expect(sentence('mensagem enviada')).toBe('Mensagem enviada.')
    expect(sentence('Pronto!')).toBe('Pronto!')
    expect(sentence('  ')).toBe('')
  })

  test('a quote has the summary of the message, or its text on one line', () => {
    expect(quoteText(message({ content: 'a\n\nb' }))).toBe('a b')
    expect(quoteText(ai('request', 'pending', { preview: 'Pedido: Maria' }))).toBe('Pedido: Maria')
  })

  test('the instruction for a mouse becomes one for the finger', () => {
    expect(
      forTouch('Para responder, clique com o botão direito no balão do pedido e escolha Responder.')
    ).toBe('Para responder, toque e segure o balão do pedido e escolha Responder.')
  })
})

describe('the thread', () => {
  test('messages join in order, and an older copy does not undo a newer one', () => {
    const newer = message({ id: 2, status: 'accepted', updated_at: '2026-12-15T10:00:05Z' })
    const stale = { ...newer, status: 'pending', updated_at: '2026-12-15T10:00:00Z' }
    const older = message({ uuid: 'b', id: 1 })
    const merged = mergeThread([newer], [stale as AIThreadMessage, older])
    expect(merged.map(({ uuid, status }) => [uuid, status])).toEqual([
      ['b', ''],
      ['a', 'accepted']
    ])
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
})
