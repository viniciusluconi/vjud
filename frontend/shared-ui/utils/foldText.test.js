import { expect, it } from 'vitest'
import { hasText } from './foldText'

it('finds a text without its accents and capitals, and the other way round', () => {
  expect(hasText('África do Sul', 'africa ')).toBe(true)
  expect(hasText('Cobranca', 'cobrança')).toBe(true)
  expect(hasText('Cível', 'crime')).toBe(false)
  expect(hasText(undefined, 'a')).toBe(false)
})
