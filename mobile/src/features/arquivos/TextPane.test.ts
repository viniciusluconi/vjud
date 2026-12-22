import { splitText } from './TextPane'

const line = (number: number) => `- ${number} | 03/12/2026 | JUNTADA DE ATO ORDINATÓRIO`

test('a long text is cut between lines, and none is lost', () => {
  const text = Array.from({ length: 500 }, (_, index) => line(index)).join('\n')
  const parts = splitText(text)
  expect(parts.length).toBeGreaterThan(5)
  expect(parts.join('\n')).toBe(text)
  expect(Math.max(...parts.map((part) => part.length))).toBeLessThanOrEqual(3000)
})

test('one line too long is cut between words, and a word too long where it has to be', () => {
  const words = 'intimação '.repeat(1000).trim()
  expect(splitText(words).join(' ')).toBe(words)
  const word = 'a'.repeat(7000)
  expect(splitText(word).map((part) => part.length)).toEqual([3000, 3000, 1000])
})

test('a short text stays whole', () => {
  expect(splitText('Olá\n\nTudo bem?')).toEqual(['Olá\n\nTudo bem?'])
  expect(splitText('')).toEqual([''])
})
