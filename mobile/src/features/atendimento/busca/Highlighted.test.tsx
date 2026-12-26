import { screen } from '@testing-library/react-native'

import { Text } from '@/ui/Text'
import { renderUi } from '../../../../testes/render'
import { Highlighted, isIn } from './Highlighted'

// How a text is cut and folded is the web's rule, with its own tests (features/search/highlight.test.js).

test('finds the term with or without accents and capitals', () => {
  expect(isIn('Petição do João', 'JOAO')).toBe(true)
  expect(isIn('peticao', 'petição')).toBe(true)
  expect(isIn('Boletos', 'xyz')).toBe(false)
  expect(isIn(null, 'a')).toBe(false)
})

test('marks the term as it was written, and leaves the rest as it is', async () => {
  await renderUi(
    <Text>
      <Highlighted text="Não recebi a intimação" term="nao" />
    </Text>
  )
  expect(screen.getByText('Não')).toBeOnTheScreen()
  expect(screen.getByText('Não recebi a intimação')).toBeOnTheScreen()
})
