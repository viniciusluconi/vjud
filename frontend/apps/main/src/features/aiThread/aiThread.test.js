import { describe, expect, it } from 'vitest'
import {
  formatWhen,
  isAwaitingTeam,
  isOpenItem,
  kindLabelKey,
  listTime,
  mergeMessages,
  quoteText,
  sentence,
  threadActions,
  threadOutcome
} from './aiThread.js'

const ai = (kind, status, meta = {}, extra = {}) => ({ author: 'ai', kind, status, meta, ...extra })
const t = (key, params = {}) => `${key}${Object.keys(params).length ? JSON.stringify(params) : ''}`

describe('thread items', () => {
  it('keeps open what waits on the team or on its time', () => {
    expect(isOpenItem(ai('request', 'pending'))).toBe(true)
    expect(isOpenItem(ai('confirm', 'pending'))).toBe(true)
    expect(isOpenItem(ai('schedule', 'scheduled'))).toBe(true)
    expect(isOpenItem(ai('schedule', 'preparing'))).toBe(true)
    expect(isOpenItem(ai('schedule', 'asked'))).toBe(false)
    expect(isOpenItem(ai('request', 'accepted'))).toBe(false)
    expect(isOpenItem(ai('lesson', 'active'))).toBe(false)
    expect(isOpenItem({ author: 'agent', kind: 'message', status: 'pending' })).toBe(false)
  })

  it('waits on the team only for undecided requests and confirmations', () => {
    expect(isAwaitingTeam(ai('request', 'pending'))).toBe(true)
    expect(isAwaitingTeam(ai('confirm', 'pending'))).toBe(true)
    expect(isAwaitingTeam(ai('schedule', 'scheduled'))).toBe(false)
  })

  it('labels a request by the kind of note it came from', () => {
    expect(kindLabelKey(ai('request', 'pending', { note_kind: 'execucao' }))).toBe('aiThread.kind.execute')
    expect(kindLabelKey(ai('request', 'pending', { note_kind: 'urgente' }))).toBe('aiThread.kind.urgent')
    expect(kindLabelKey(ai('note', '', { note_kind: 'registro' }))).toBe('aiThread.kind.record')
    expect(kindLabelKey(ai('note', '', { text: 'Entendido.' }))).toBe('')
    expect(kindLabelKey(ai('confirm', 'pending'))).toBe('aiThread.kind.confirm')
    expect(kindLabelKey({ author: 'agent', kind: 'message' })).toBe('')
  })
})

describe('threadActions', () => {
  it('offers accept and reject for a request with a suggestion, resolve without one', () => {
    expect(threadActions(ai('request', 'pending', { suggestion: [{ texto: 'x' }] }))).toEqual(['accept', 'reject'])
    expect(threadActions(ai('request', 'pending', { todo: ['y'] }))).toEqual(['resolve'])
    expect(threadActions(ai('request', 'accepted', { suggestion: [{ texto: 'x' }] }))).toEqual([])
  })

  it('offers send or skip while a confirmation waits, cancel while a return is ahead', () => {
    expect(threadActions(ai('confirm', 'pending'))).toEqual(['send', 'skip'])
    expect(threadActions(ai('confirm', 'sent'))).toEqual([])
    expect(threadActions(ai('schedule', 'scheduled'))).toEqual(['cancel'])
    expect(threadActions(ai('schedule', 'asked'))).toEqual([])
  })

  it('lets a lesson be forgotten and used again', () => {
    expect(threadActions(ai('lesson', 'active'))).toEqual(['forget'])
    expect(threadActions(ai('lesson', 'forgotten'))).toEqual(['restore'])
  })

  it('has no buttons on the team messages', () => {
    expect(threadActions({ author: 'agent', kind: 'message', status: '' })).toEqual([])
  })
})

describe('threadOutcome', () => {
  it('says who accepted and what the assistant did', () => {
    const working = threadOutcome(ai('request', 'accepted', { decided_by: 'Ana', decided_at: '2026-12-15T10:00:00Z' }))
    expect(working.map((l) => l.key)).toEqual(['aiThread.outcome.accepted', 'conversation.aiSuggestion.working'])
    expect(working[0].params).toEqual({ name: 'Ana', at: '2026-12-15T10:00:00Z' })

    const sent = threadOutcome(ai('request', 'answered', { decided_by: 'Ana', applied_at: 'x', result: 'sent' }))
    expect(sent.map((l) => l.key)).toEqual(['aiThread.outcome.answered', 'aiThread.result.sentAnswer'])
    const accepted = threadOutcome(ai('request', 'accepted', { decided_by: 'Ana', applied_at: 'x', result: 'sent' }))
    expect(accepted[1].key).toBe('conversation.aiSuggestion.resultSent')
  })

  it('warns when WhatsApp would not take a confirmation', () => {
    expect(threadOutcome(ai('confirm', 'pending', { window_note: 'closed' }))[0]).toMatchObject({
      key: 'aiThread.outcome.windowClosed',
      tone: 'warning'
    })
    expect(threadOutcome(ai('confirm', 'pending', { window_note: 'linked' }))[0].key).toBe('aiThread.outcome.viaLinkedDevice')
    expect(threadOutcome(ai('confirm', 'pending'))).toEqual([])
  })

  it('adds the server note as a sentence', () => {
    const lines = threadOutcome(ai('confirm', 'revising', { result_text: 'a conversa mudou desde que a mensagem foi escrita' }))
    expect(lines[1]).toEqual({ text: 'A conversa mudou desde que a mensagem foi escrita.', tone: 'muted' })
  })

  it('says a message or return was not needed, with the reason once', () => {
    const reason = 'não precisa mais enviar: a devedora já pagou'
    expect(threadOutcome(ai('confirm', 'revised', { result: 'not_needed', result_text: reason }))).toEqual([
      { key: 'aiThread.outcome.notNeeded', tone: 'muted' },
      { text: 'A devedora já pagou.', tone: 'muted' }
    ])
    expect(threadOutcome(ai('confirm', 'revised', { result: 'revised' }))[0].key).toBe('aiThread.outcome.revised')
    expect(threadOutcome(ai('schedule', 'done', { result: 'not_needed', result_text: 'não foi preciso enviar: nada novo' }))[1].text).toBe('Nada novo.')
  })

  it('tells a forgotten lesson from a replaced one', () => {
    expect(threadOutcome(ai('lesson', 'forgotten', { decided_by: 'Ana' }))[0].key).toBe('aiThread.outcome.forgotten')
    expect(threadOutcome(ai('lesson', 'forgotten', { result_text: 'substituída' }))[0].key).toBe('aiThread.outcome.replaced')
  })

  it('shows when a return is due', () => {
    const [line] = threadOutcome(ai('schedule', 'scheduled', {}, { due_at: '2026-12-16T13:00:00Z' }))
    expect(line).toMatchObject({ key: 'aiThread.outcome.scheduled', params: { at: '2026-12-16T13:00:00Z' } })
  })
})

describe('text helpers', () => {
  it('turns a fragment into a sentence', () => {
    expect(sentence('mensagem enviada')).toBe('Mensagem enviada.')
    expect(sentence('Pronto!')).toBe('Pronto!')
    expect(sentence('  ')).toBe('')
  })

  it('quotes the preview, else the text on one line', () => {
    expect(quoteText({ content: 'a\n\nb', meta: {} })).toBe('a b')
    expect(quoteText({ content: 'a', meta: { preview: 'Pedido: Maria' } })).toBe('Pedido: Maria')
  })

  it('merges pages and pushes in id order without going back to an older copy', () => {
    const first = { uuid: 'a', id: 2, updated_at: '2026-12-15T10:00:05Z', status: 'accepted' }
    const stale = { uuid: 'a', id: 2, updated_at: '2026-12-15T10:00:00Z', status: 'pending' }
    const older = { uuid: 'b', id: 1, updated_at: '2026-12-15T09:00:00Z' }
    const merged = mergeMessages([first], [stale, older])
    expect(merged.map((m) => m.uuid)).toEqual(['b', 'a'])
    expect(merged[1].status).toBe('accepted')
  })
})

describe('dates', () => {
  const now = new Date(2026, 11, 15, 12, 0)

  it('says today, tomorrow and yesterday by name', () => {
    expect(formatWhen(new Date(2026, 11, 15, 9, 5), { now, locale: 'pt-BR', t })).toBe('aiThread.when.today{"time":"09:05"}')
    expect(formatWhen(new Date(2026, 11, 16, 10, 0), { now, locale: 'pt-BR', t })).toBe('aiThread.when.tomorrow{"time":"10:00"}')
    expect(formatWhen(new Date(2026, 11, 14, 18, 30), { now, locale: 'pt-BR', t })).toBe('aiThread.when.yesterday{"time":"18:30"}')
    expect(formatWhen(new Date(2026, 11, 18, 10, 0), { now, locale: 'pt-BR', t })).toMatch(/^aiThread\.when\.other/)
    expect(formatWhen('', { now, locale: 'pt-BR', t })).toBe('')
  })

  it('shows the clock today, the weekday within a week and the date after it on list rows', () => {
    expect(listTime(new Date(2026, 11, 15, 9, 5), { now, locale: 'pt-BR', t })).toBe('09:05')
    expect(listTime(new Date(2026, 11, 14, 9, 5), { now, locale: 'pt-BR', t })).toBe('globals.terms.yesterday')
    expect(listTime(new Date(2026, 11, 11, 9, 5), { now, locale: 'pt-BR', t })).toBe('sexta-feira')
    expect(listTime(new Date(2026, 11, 1, 9, 5), { now, locale: 'pt-BR', t })).toBe('01/12/2026')
  })
})
