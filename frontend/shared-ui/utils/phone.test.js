import { describe, expect, it } from 'vitest'
import { formatPhoneNumber, phoneSearchTerms } from './phone.js'

describe('formatPhoneNumber', () => {
  it('groups Brazilian mobiles and landlines', () => {
    expect(formatPhoneNumber('5511912345678')).toBe('+55 11 91234 5678')
    expect(formatPhoneNumber('551134567890')).toBe('+55 11 3456 7890')
    expect(formatPhoneNumber('+55 (11) 91234-5678')).toBe('+55 11 91234 5678')
  })

  it('reads national numbers with a country', () => {
    expect(formatPhoneNumber('11912345678', 'BR')).toBe('+55 11 91234 5678')
    expect(formatPhoneNumber('1134567890', 'BR')).toBe('+55 11 3456 7890')
    expect(formatPhoneNumber('5511912345678', 'BR')).toBe('+55 11 91234 5678')
    // DDD 55 is a real area code: a 10 or 11 digit number is national.
    expect(formatPhoneNumber('55912345678', 'BR')).toBe('+55 55 91234 5678')
  })

  it('prefixes other countries without regrouping', () => {
    expect(formatPhoneNumber('15550000200')).toBe('+1 5550000200')
    expect(formatPhoneNumber('5550000200', 'US')).toBe('+1 5550000200')
  })

  it('returns what it cannot read', () => {
    expect(formatPhoneNumber('')).toBe('')
    expect(formatPhoneNumber('1234')).toBe('1234')
    expect(formatPhoneNumber(null)).toBe('')
  })
})

describe('phoneSearchTerms', () => {
  it('looks for the digits, with and without the calling code', () => {
    expect(phoneSearchTerms('+55 (11) 91234-5678')).toEqual(['5511912345678', '11912345678'])
    expect(phoneSearchTerms('5511912345678')).toEqual(['5511912345678', '11912345678'])
  })

  it('takes a short number as it is', () => {
    expect(phoneSearchTerms('11 91234 5678')).toEqual(['11912345678'])
    expect(phoneSearchTerms('91234-5678')).toEqual(['912345678'])
  })

  it('leaves alone what is not a phone', () => {
    expect(phoneSearchTerms('Maria 2')).toEqual([])
    expect(phoneSearchTerms('+5')).toEqual([])
    expect(phoneSearchTerms(null)).toEqual([])
  })
})
