// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  actionSteps,
  copiedText,
  currentStep,
  exportText,
  mergeMessages,
  messageRows,
  plainAnswer,
  previewText,
  stepRoute,
  toolSteps,
  withJunoRow
} from './junoMessages'

const message = (id, fields = {}) => ({ id, uuid: `m${id}`, role: 'user', created_at: '2026-12-24T15:00:00Z', ...fields })

describe('mergeMessages', () => {
  it('puts newer versions in place and keeps the order of the conversation', () => {
    const merged = mergeMessages([message(1), message(3, { status: 'running' })], [message(3, { status: 'done' }), message(2)])
    expect(merged.map(({ id, status }) => [id, status])).toEqual([[1, undefined], [2, undefined], [3, 'done']])
  })

  it('does not go back to an older version when asked to keep what is there', () => {
    const merged = mergeMessages([message(2, { status: 'running' })], [message(1), message(2, { status: 'queued' })], { keep: true })
    expect(merged.map(({ id, status }) => [id, status])).toEqual([[1, undefined], [2, 'running']])
  })
})

describe('messageRows', () => {
  it('opens each day and each run of the same side with a tail', () => {
    const rows = messageRows([
      message(1),
      message(2),
      message(3, { role: 'assistant' }),
      message(4, { role: 'assistant', created_at: '2026-12-26T15:00:00Z' })
    ])
    expect(rows.map(({ day, tail, spacing }) => [day, tail, spacing])).toEqual([
      [true, true, ''],
      [false, false, 'mt-0.5'],
      [false, true, 'mt-3'],
      [true, true, 'mt-3']
    ])
  })
})

describe('the row in the conversation list', () => {
  const preview = (fields) => previewText({ role: 'assistant', status: 'done', ...fields }, (key) => key)

  it('says in one line what the last message is', () => {
    expect(preview({ role: 'user', content: 'Quem espera?' })).toBe('Quem espera?')
    expect(preview({ role: 'user', content: '', attachments: [{ content_type: 'image/png' }] })).toBe('globals.terms.image')
    expect(preview({ role: 'user', content: '', attachments: [{ content_type: 'application/pdf' }] })).toBe('globals.terms.file')
    expect(preview({ status: 'running', html: '<p>Esc</p>' })).toBe('globals.terms.typing')
    expect(preview({ status: 'waiting', approval: { reason: 'delete' } })).toBe('juno.approval.delete')
    expect(preview({ status: 'failed', error: 'Sem conexão' })).toBe('Sem conexão')
    expect(preview({ status: 'stopped', html: '' })).toBe('juno.stopped')
  })

  it('does not run the cells and lines of an answer together', () => {
    const html = '<p>Três &amp; meia</p><table><tr><td>Ana</td><td>5 h</td></tr></table><ul><li>Um<br>dois</li><li>três</li></ul>'
    expect(preview({ html }).split(/\s+/)).toEqual(['Três', '&', 'meia', 'Ana', '5', 'h', 'Um', 'dois', 'três'])
  })

  it('goes under the pinned conversations, by the time of its last message', () => {
    const list = [
      { uuid: 'fixada', pinned: true, last_message_at: '2026-12-01T10:00:00Z' },
      { uuid: 'nova', last_message_at: '2026-12-24T10:00:00Z' },
      { uuid: 'antiga', last_message_at: '2026-12-20T10:00:00Z' },
      { uuid: 'vazia', last_message_at: null }
    ]
    const place = (at) => withJunoRow(list, { uuid: 'juno', last_message_at: at }).map(({ uuid }) => uuid).indexOf('juno')
    expect(place('2026-12-25T10:00:00Z')).toBe(1)
    expect(place('2026-12-22T10:00:00Z')).toBe(2)
    expect(place('2026-12-02T10:00:00Z')).toBe(3)
    expect(withJunoRow([], { uuid: 'juno' })).toEqual([{ uuid: 'juno' }])
  })
})

it('shows an answer without the marks of its Markdown', () => {
  const answer = '## Prazos\n\nSó com um **modelo aprovado**, `hoje`:\n\n- [Ana](/inboxes/all/conversation/a1): 5 h\n- Bruno: 2 * 3 dias'
  expect(plainAnswer(answer).split(/\n+/)).toEqual(['Prazos', 'Só com um modelo aprovado, hoje:', 'Ana: 5 h', 'Bruno: 2 * 3 dias'])
  expect(plainAnswer()).toBe('')
})

describe('steps', () => {
  const steps = [
    { id: 'a', label: 'Vou procurar', status: 'done' },
    { id: 'b', tool: 'search', label: 'Procurou conversas', status: 'done' },
    { id: 'c', tool: 'send_message', label: 'Enviou a mensagem', status: 'done', action: true },
    { id: 'd', tool: 'send_message', label: 'Enviando a mensagem', status: 'running', action: true }
  ]

  it('tells tools from thoughts, and what changed from what was only looked up', () => {
    expect(toolSteps({ steps }).map(({ id }) => id)).toEqual(['b', 'c', 'd'])
    expect(actionSteps({ steps }).map(({ id }) => id)).toEqual(['c'])
    expect(currentStep({ steps })).toBe('Enviando a mensagem')
    expect(currentStep({ steps: steps.slice(0, 3) })).toBe('')
    expect(toolSteps(undefined)).toEqual([])
  })

  it('leads to the conversation or the page of what was done', () => {
    expect(stepRoute({ conversation_uuid: 'c1' })).toEqual({ name: 'inbox-conversation', params: { type: 'all', uuid: 'c1' } })
    expect(stepRoute({ url: '/contacts/7' })).toBe('/contacts/7')
    expect(stepRoute({})).toBeNull()
  })
})

it('copies an answer without its marks, or why there is none', () => {
  expect(copiedText({ role: 'assistant', content: '**Hoje**:\n- [Ana](/c/1)\n  - às 5 h', error: '' })).toBe('Hoje:\n• Ana\n  • às 5 h')
  expect(copiedText({ role: 'assistant', content: '', error: 'Sem crédito' })).toBe('Sem crédito')
  expect(copiedText({ role: 'user', content: 'Avise *a Ana*' })).toBe('Avise *a Ana*')
})

it('exports who wrote each message, the names of its files, what Juno did and what went wrong', () => {
  const names = { 'globals.terms.you': 'Você', 'juno.name': 'Juno', 'juno.attached': 'arquivo anexado', 'juno.stopped': 'Resposta interrompida' }
  const answer = (id, fields) => message(id, { role: 'assistant', status: 'done', ...fields })
  const text = exportText(
    [
      message(1, { content: 'Resuma', attachments: [{ name: 'acordo.pdf' }] }),
      answer(2, {
        content: 'É um **acordo**.',
        steps: [{ tool: 'find', label: 'Procurou' }, { tool: 'send', label: 'Mensagem enviada para Ana', status: 'done', action: true }]
      }),
      answer(3, { status: 'failed', content: '', error: 'Sem crédito' }),
      answer(4, { status: 'stopped', content: '' })
    ],
    { locale: 'pt-BR', t: (key) => names[key] }
  )
  expect(text.split('\n')).toEqual([
    expect.stringMatching(/^24\/12\/2026,? \d\d:00 - Você: acordo\.pdf \(arquivo anexado\)$/),
    'Resuma',
    expect.stringMatching(/- Juno: É um acordo\.$/),
    'Mensagem enviada para Ana',
    expect.stringMatching(/- Juno: Sem crédito$/),
    expect.stringMatching(/- Juno: Resposta interrompida$/)
  ])
})
