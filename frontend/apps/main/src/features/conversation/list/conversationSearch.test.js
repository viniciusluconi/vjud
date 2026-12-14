import { describe, expect, it } from 'vitest'
import { conversationMatchesSearch, normalizeSearchText } from './conversationSearch'

const conversation = {
  reference_number: '1042',
  subject: null,
  last_message: 'Pode me mandar a segunda via?',
  contact: { first_name: 'João', last_name: 'Ribeiro', email: 'joao@example.com' }
}

describe('normalizeSearchText', () => {
  it('drops case, accents and surrounding spaces', () => {
    expect(normalizeSearchText('  Conceição ')).toBe('conceicao')
  })

  it('treats missing values as empty text', () => {
    expect(normalizeSearchText(null)).toBe('')
    expect(normalizeSearchText(undefined)).toBe('')
  })
})

describe('conversationMatchesSearch', () => {
  it('matches everything when nothing was typed', () => {
    expect(conversationMatchesSearch(conversation, '   ')).toBe(true)
  })

  it('matches the full contact name without accents', () => {
    expect(conversationMatchesSearch(conversation, 'joao rib')).toBe(true)
  })

  it('matches the email, last message and reference number', () => {
    expect(conversationMatchesSearch(conversation, 'example.com')).toBe(true)
    expect(conversationMatchesSearch(conversation, 'SEGUNDA VIA')).toBe(true)
    expect(conversationMatchesSearch(conversation, '1042')).toBe(true)
  })

  it('does not match text spread across different fields', () => {
    expect(conversationMatchesSearch(conversation, 'ribeiro pode')).toBe(false)
  })

  it('rejects unrelated text', () => {
    expect(conversationMatchesSearch(conversation, 'boleto')).toBe(false)
  })
})
