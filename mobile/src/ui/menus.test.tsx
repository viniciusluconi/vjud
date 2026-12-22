import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { View } from 'react-native'

import { renderUi } from '../../testes/render'
import { confirm, confirmWithText, pickMany, showMenu } from './menus'

test('a question answers what was chosen, after leaving the screen', async () => {
  await renderUi(<View />)
  const answer = jest.fn()
  await act(async () => {
    void confirm({ title: 'Assumir?', action: 'Assumir' }).then(answer)
  })
  expect(answer).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Assumir' }))
  await waitFor(() => expect(answer).toHaveBeenCalledWith(true))
  expect(screen.queryByText('Assumir?')).toBeNull()
})

test('a question that asks for a text waits for it', async () => {
  await renderUi(<View />)
  const answer = jest.fn()
  await act(async () => {
    void confirmWithText({ title: 'Recibo', action: 'Registrar', field: { label: 'Número' } }).then(
      answer
    )
  })
  await fireEvent.press(screen.getByRole('button', { name: 'Registrar' }))
  expect(answer).not.toHaveBeenCalled()
  await fireEvent.changeText(screen.getByDisplayValue(''), ' 12345 ')
  await fireEvent.press(screen.getByRole('button', { name: 'Registrar' }))
  await waitFor(() => expect(answer).toHaveBeenCalledWith('12345'))
})

test('a menu runs the entry only once it has closed', async () => {
  await renderUi(<View />)
  const open = jest.fn()
  await act(async () => {
    void showMenu({ items: [false, { label: 'Abrir', onPress: open }] })
  })
  await fireEvent.press(screen.getByRole('menuitem', { name: 'Abrir' }))
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('Abrir')).toBeNull()
})

test('giving up on a list changes nothing', async () => {
  await renderUi(<View />)
  const answer = jest.fn()
  await act(async () => {
    void pickMany({
      title: 'Etiquetas',
      options: [{ value: 'a', label: 'Cobrança' }],
      selected: []
    }).then(answer)
  })
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Cobrança' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Fechar' }))
  await waitFor(() => expect(answer).toHaveBeenCalledWith(undefined))
})
