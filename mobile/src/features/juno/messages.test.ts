import type { JunoMessage, JunoStep } from '@/api/types/juno'
import { answer, question } from '../../../testes/juno'
import {
  actionSteps,
  exportText,
  joinNewest,
  mergeMessages,
  newAnswers,
  previewOf,
  quoteText,
  stepRoute,
  textOf,
  withJunoRow
} from './messages'

const step = (change: Partial<JunoStep>): JunoStep => ({
  id: 's1',
  tool: 'read_conversation',
  label: 'Leu a conversa',
  status: 'done',
  action: false,
  at: '2026-12-15T10:00:00Z',
  ...change
})
const ids = (messages: JunoMessage[]) => messages.map(({ id }) => id)

test('the newer version of a message takes its place, and a text being written only grows', () => {
  const writing = answer(2, { status: 'running', html: '<p>Olá, Hel' })
  const known = [question(1), writing]
  const behind = { ...writing, html: '<p>Olá' }
  expect(mergeMessages(known, [behind])[1]).toBe(writing)
  const ahead = { ...writing, html: '<p>Olá, Helena' }
  expect(mergeMessages(known, [ahead])[1]).toBe(ahead)
  const ended = answer(2, { updated_at: '2026-12-15T10:00:09Z' })
  expect(mergeMessages(known, [ended])[1]).toBe(ended)
  expect(mergeMessages([ended], [writing])).toEqual([ended])
  expect(ids(mergeMessages([answer(5)], [answer(9), answer(3)]))).toEqual([3, 5, 9])
})

test('the newest page keeps what is before it, without what was deleted elsewhere', () => {
  const chat = { messages: [1, 2, 3, 4].map((id) => answer(id)), hasMore: false }
  const page = { messages: [answer(3), answer(5)], hasMore: true }
  expect(joinNewest(chat, page)).toMatchObject({ hasMore: false })
  expect(ids(joinNewest(chat, page).messages)).toEqual([1, 2, 3, 5])
  // More than a page was written meanwhile: nobody knows what is in between.
  const far = { messages: [answer(80)], hasMore: true }
  expect(joinNewest(chat, far)).toBe(far)
  expect(joinNewest(undefined, page)).toBe(page)
})

test('only an answer that ended, or that waits for a yes, is new', () => {
  const before = [question(1), answer(2, { status: 'running' })]
  expect(ids(newAnswers(before, [question(1), answer(2, { status: 'done' })]))).toEqual([2])
  expect(ids(newAnswers(before, [...before, answer(3, { status: 'waiting' })]))).toEqual([3])
  expect(newAnswers(before, [...before, question(4), answer(5, { status: 'queued' })])).toEqual([])
  // Read again further back, what was known all along is not new.
  expect(newAnswers([answer(9)], [answer(3), answer(9)])).toEqual([])
})

test('one line says what a message is, as the list shows it', () => {
  expect(previewOf(question(1, { content: '  Quem espera\nresposta? ' }))).toBe(
    'Quem espera resposta?'
  )
  const photo = { uuid: 'f', name: 'a.jpg', content_type: 'image/jpeg', size: 1 } as never
  expect(previewOf(question(1, { content: '', attachments: [photo] }))).toBe('Imagem')
  expect(previewOf(answer(2, { status: 'queued' }))).toBe('Digitando...')
  expect(
    previewOf(answer(2, { html: '<p>São <strong>3</strong> pessoas</p><ul><li>Ana</li></ul>' }))
  ).toBe('São 3 pessoas • Ana')
  expect(
    previewOf(answer(2, { status: 'waiting', approval: { id: 'a', reason: 'delete', items: [] } }))
  ).toBe('Confirme antes de apagar')
  expect(previewOf(answer(2, { status: 'failed', error: 'Sem acesso ao Claude' }))).toBe(
    'Sem acesso ao Claude'
  )
  expect(previewOf(answer(2, { status: 'stopped', html: '' }))).toBe('Resposta interrompida')
})

test('a quote has no marks of Markdown, and what the person typed is as it was', () => {
  const text = '## Resumo\n- **Ana** pediu [o boleto](/inboxes/all)\n`ok`'
  expect(quoteText({ uuid: 'm', role: 'assistant', text })).toBe('Resumo\nAna pediu o boleto\nok')
  expect(quoteText({ uuid: 'm', role: 'user', text: '2 * 3 # 4' })).toBe('2 * 3 # 4')
})

test('what is copied is a text without marks, or why there is no answer', () => {
  const content = '## Resumo\n- **Ana** pediu [o boleto](/inboxes/all)\n* Depois ligou\n2 - 1'
  expect(textOf(answer(2, { content }))).toBe('Resumo\n• Ana pediu o boleto\n• Depois ligou\n2 - 1')
  const failed = answer(2, { status: 'failed', content: '', error: 'Sem acesso ao Claude' })
  expect(textOf(failed)).toBe('Sem acesso ao Claude')
  expect(textOf(question(1, { content: '2 * 3 **4**\n' }))).toBe('2 * 3 **4**')
})

test('an exported conversation says who wrote each thing, its files and what Juno did', () => {
  const file = { name: 'peticao.pdf' } as never
  const steps = [
    step({ label: 'Leu a conversa' }),
    step({ id: 's2', label: 'Enviou a mensagem a Marcos', action: true })
  ]
  const lines = exportText([
    question(1, { content: 'Leia', attachments: [file] }),
    answer(2, { content: 'Feito, **Helena**', steps }),
    answer(3, { status: 'stopped', content: '', html: '' })
  ]).split('\n')
  expect(lines).toHaveLength(5)
  expect(lines[0]).toMatch(/^15\/12\/2026, \d\d:\d\d - Você: peticao\.pdf \(arquivo anexado\)$/)
  expect(lines[1]).toBe('Leia')
  expect(lines[2]).toMatch(/ - Juno: Feito, Helena$/)
  expect(lines[3]).toBe('Enviou a mensagem a Marcos')
  expect(lines[4]).toMatch(/ - Juno: Resposta interrompida$/)
})

test('a step leads to its conversation or to the page of the panel the app has', () => {
  expect(stepRoute(step({ conversation_uuid: 'c1' }))).toMatchObject({ params: { uuid: 'c1' } })
  expect(stepRoute(step({ url: '/viajud/processos/12' }))).toMatchObject({ params: { id: '12' } })
  expect(stepRoute(step({ url: '/admin/automations' }))).toBeNull()
  expect(stepRoute(step({}))).toBeNull()
  const steps = [step({}), step({ id: 's2', action: true }), step({ id: 's3', tool: undefined })]
  expect(actionSteps(answer(1, { steps })).map(({ id }) => id)).toEqual(['s2'])
})

test('in the list Juno comes under what is pinned, by its last message', () => {
  const row = (uuid: string, last: string | null, pinned = false) => ({
    uuid,
    pinned,
    last_message_at: last
  })
  const rows = [
    row('pinned', '2026-12-01T10:00:00Z', true),
    row('new', '2026-12-16T10:00:00Z'),
    row('old', '2026-12-10T10:00:00Z'),
    row('silent', null)
  ]
  const order = (at: string, hasMore = false) =>
    withJunoRow(rows, answer(1, { uuid: 'juno', created_at: at }), hasMore).map(({ uuid }) => uuid)
  expect(order('2026-12-20T10:00:00Z')).toEqual(['pinned', 'juno', 'new', 'old', 'silent'])
  expect(order('2026-12-15T10:00:00Z')).toEqual(['pinned', 'new', 'juno', 'old', 'silent'])
  // Before nobody wrote in there is nothing older: it is the last, once everything was read.
  const answered = rows.slice(0, 3)
  const last = (hasMore: boolean) =>
    withJunoRow(answered, answer(1, { created_at: '2026-12-02T10:00:00Z' }), hasMore).length
  expect(last(false)).toBe(4)
  expect(last(true)).toBe(3)
})
