import { screen, userEvent } from '@testing-library/react-native'

import { renderUi } from '../../../../testes/render'
import { EmojiGrid, findEmoji } from './EmojiSheet'

const found = (search: string) => findEmoji(search).flatMap(({ emoji }) => emoji)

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

test('who does not see them tells one from another, and gets the one that was touched', async () => {
  const picked = jest.fn()
  await renderUi(<EmojiGrid width={390} onPick={picked} />)
  const names = screen.getAllByRole('button').map(({ props }) => props.accessibilityLabel)
  expect(names.length).toBeGreaterThan(50)
  expect(new Set(names).size).toBe(names.length)
  await userEvent.press(screen.getByRole('button', { name: '😄' }))
  expect(picked).toHaveBeenCalledWith('😄')
})
