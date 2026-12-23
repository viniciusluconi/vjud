import { aroundMatch, splitMatches } from './Highlighted'

test('marks every place where the term is, whatever the case', () => {
  expect(splitMatches('Acordo do acordo', 'ACORDO')).toEqual([
    { text: 'Acordo', match: true },
    { text: ' do ', match: false },
    { text: 'acordo', match: true }
  ])
})

test('finds the term with or without accents, and leaves the text as it was written', () => {
  expect(splitMatches('Petição do João', 'joao')).toEqual([
    { text: 'Petição do ', match: false },
    { text: 'João', match: true }
  ])
  expect(splitMatches('peticao', 'PETIÇÃO')).toEqual([{ text: 'peticao', match: true }])
  // The accent apart from its letter, as some keyboards write it.
  expect(splitMatches('Joa\u0303o Silva', 'joao')).toEqual([
    { text: 'João', match: true },
    { text: ' Silva', match: false }
  ])
  // A letter of two halves does not move what comes after it.
  expect(splitMatches('😀 João', 'joão')[1]).toEqual({ text: 'João', match: true })
})

test('a text without the term stays whole', () => {
  expect(splitMatches('Boletos', '  ')).toEqual([{ text: 'Boletos', match: false }])
  expect(splitMatches('Boletos', 'xyz')).toEqual([{ text: 'Boletos', match: false }])
  expect(splitMatches('', 'a')).toEqual([])
})

test('a long text starts near the term, at the beginning of a word', () => {
  const text =
    '…rcelamento em 10 vezes de R$ 300,00 por mês, a partir do dia 10, com o acordo assinado'
  expect(aroundMatch(text, 'acordo')).toBe('…do dia 10, com o acordo assinado')
  expect(aroundMatch('Segue o acordo', 'acordo')).toBe('Segue o acordo')
  expect(aroundMatch('Sem o termo', 'acordo')).toBe('Sem o termo')
  expect(aroundMatch(`${'a'.repeat(60)}acordo`, 'acordo')).toBe('…acordo')
})
