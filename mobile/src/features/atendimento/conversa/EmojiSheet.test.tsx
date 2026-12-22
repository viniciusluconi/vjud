import { findEmoji } from './EmojiSheet'

const found = (search: string) =>
  findEmoji(search).flatMap(({ emoji }) => emoji.map(({ char }) => char))

test('an emoji is found by its name in Portuguese, with or without accents', () => {
  expect(found('coração vermelho')).toContain('❤️')
  expect(found('CORACAO vermelho')).toContain('❤️')
  expect(found('joia')).toContain('👍')
})

test('without a search all of them are there, by kind', () => {
  const groups = findEmoji('')
  expect(groups.map(({ title }) => title)).toEqual([
    'Rostos e emoções',
    'Pessoas e corpo',
    'Animais e natureza',
    'Comida e bebida',
    'Viagens e lugares',
    'Atividades',
    'Objetos',
    'Símbolos',
    'Bandeiras'
  ])
  expect(found('')).toHaveLength(1870)
})

test('a name that does not exist finds nothing', () => {
  expect(findEmoji('xyzxyz')).toEqual([])
})
