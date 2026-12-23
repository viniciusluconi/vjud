import { fireEvent, screen } from '@testing-library/react-native'

import { renderUi } from '../../testes/render'
import { Sheet } from './Sheet'
import { Text } from './Text'

test('a sheet that is sending something does not close, not even by the gesture of VoiceOver', async () => {
  const onRequestClose = jest.fn()
  const draw = (locked: boolean) => (
    <Sheet
      visible
      locked={locked}
      title="Modelo"
      onRequestClose={onRequestClose}
      onClosed={jest.fn()}
    >
      <Text>Enviando</Text>
    </Sheet>
  )
  const { rerender } = await renderUi(draw(true))
  expect(screen.getByRole('button', { name: 'Fechar' })).toBeDisabled()
  await fireEvent(screen.getByTestId('folha'), 'accessibilityEscape')
  expect(onRequestClose).not.toHaveBeenCalled()

  await rerender(draw(false))
  await fireEvent(screen.getByTestId('folha'), 'accessibilityEscape')
  expect(onRequestClose).toHaveBeenCalledTimes(1)
})
