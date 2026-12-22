import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { AppFrame } from '../../testes/render'
import { confirm } from './menus'
import { closeOverlays, OverlayHost, present } from './overlay'

const Screens = ({ second }: { second: boolean }) => (
  <AppFrame>
    <OverlayHost active={!second} />
    {second ? <OverlayHost /> : null}
  </AppFrame>
)

const ask = (action = 'Sair') => confirm({ title: 'Sair?', action })

test('without a screen to show it, a question answers at once that nobody chose', async () => {
  await expect(ask()).resolves.toBe(false)
})

test('a question of a screen that closed ends without an answer', async () => {
  const { rerender } = await render(<Screens second />)
  const answer = jest.fn()
  await act(async () => void ask().then(answer))
  expect(screen.getByText('Sair?')).toBeTruthy()
  await rerender(<Screens second={false} />)
  await waitFor(() => expect(answer).toHaveBeenCalledWith(false))
  expect(screen.queryByText('Sair?')).toBeNull()
})

test('one question can follow another', async () => {
  await render(<Screens second={false} />)
  const answer = jest.fn()
  await act(async () => {
    void ask()
      .then((sure) => sure && ask('Sair mesmo'))
      .then(answer)
  })
  await fireEvent.press(screen.getByRole('button', { name: 'Sair' }))
  await fireEvent.press(await screen.findByRole('button', { name: 'Sair mesmo' }))
  await waitFor(() => expect(answer).toHaveBeenCalledWith(true))
})

test('when the session ends, whatever was open closes', async () => {
  await render(<Screens second={false} />)
  const answer = jest.fn()
  await act(async () => {
    void present(({ visible, onClosed }) => {
      if (!visible) queueMicrotask(onClosed)
      return <></>
    }).then(answer)
  })
  await act(async () => closeOverlays())
  await waitFor(() => expect(answer).toHaveBeenCalledWith(undefined))
})
