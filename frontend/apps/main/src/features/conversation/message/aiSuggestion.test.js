import { describe, expect, it } from 'vitest'
import { hasAISuggestion, suggestionResultKey } from './aiSuggestion.js'

const note = (s) => ({ private: true, meta: { ai_suggestion: s } })

describe('hasAISuggestion', () => {
  it('needs a private note with items and a status', () => {
    expect(hasAISuggestion(note({ status: 'pending', items: [{ texto: 'x' }] }))).toBe(true)
    expect(hasAISuggestion(note({ status: 'rejected', items: [{ texto: 'x' }] }))).toBe(true)
    expect(hasAISuggestion(note({ status: 'pending', items: [] }))).toBe(false)
    expect(hasAISuggestion({ private: false, meta: { ai_suggestion: { status: 'pending', items: [{}] } } })).toBe(false)
    expect(hasAISuggestion({ private: true, meta: {} })).toBe(false)
    expect(hasAISuggestion(null)).toBe(false)
  })
})

describe('suggestionResultKey', () => {
  it('says what the AI did after an accepted suggestion', () => {
    expect(suggestionResultKey({ status: 'pending' })).toBe('')
    expect(suggestionResultKey({ status: 'rejected' })).toBe('')
    expect(suggestionResultKey({ status: 'accepted' })).toBe('conversation.aiSuggestion.working')
    expect(suggestionResultKey({ status: 'accepted', applied_at: 'x', result: 'sent' })).toBe('conversation.aiSuggestion.resultSent')
    expect(suggestionResultKey({ status: 'accepted', applied_at: 'x', result: 'superseded' })).toBe('conversation.aiSuggestion.resultSuperseded')
    expect(suggestionResultKey({ status: 'accepted', applied_at: 'x', result: 'not_with_ai' })).toBe('aiThread.result.notWithAI')
    expect(suggestionResultKey({ status: 'accepted', applied_at: 'x', result: 'odd' })).toBe('conversation.aiSuggestion.resultFailed')
  })
})
