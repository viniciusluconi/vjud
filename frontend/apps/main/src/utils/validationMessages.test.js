import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { setValidationMessages } from './validationMessages'

describe('setValidationMessages', () => {
  beforeAll(() => setValidationMessages((key, values) => (values ? `${key} ${Object.values(values)}` : key)))
  afterAll(() => z.setErrorMap(z.defaultErrorMap))

  const messageOf = (schema, value) => schema.safeParse(value).error.issues[0].message

  it("says in the app's language what a rule without words of its own refuses", () => {
    expect(messageOf(z.string(), undefined)).toBe('globals.terms.required')
    expect(messageOf(z.coerce.number(), 'abc')).toBe('globals.terms.required')
    expect(messageOf(z.string(), 3)).toBe('validation.invalidValue')
    expect(messageOf(z.string().min(1), '')).toBe('globals.terms.required')
    expect(messageOf(z.string().min(5), 'abc')).toBe('globals.messages.minLength 5')
    expect(messageOf(z.string().max(2), 'abc')).toBe('globals.messages.maxLength 2')
    expect(messageOf(z.number().min(1), 0)).toBe('validation.minNumber 1')
    expect(messageOf(z.number().max(9), 10)).toBe('validation.maxNumber 9')
    expect(messageOf(z.string().email(), 'a')).toBe('validation.invalidEmail')
    expect(messageOf(z.string().url(), 'a')).toBe('validation.invalidUrl')
    expect(messageOf(z.enum(['a']), 'b')).toBe('validation.invalidValue')
  })

  it("keeps a rule's own words", () => {
    expect(messageOf(z.string().min(1, 'Escreva o nome'), '')).toBe('Escreva o nome')
  })
})
