import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { AppFrame } from '../../testes/render'
import { confirm } from './menus'
import { closeOverlays, OverlayHost, present, type OverlayProps } from './overlay'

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

/** An overlay that only closes when the test says so. */
function show() {
  const shown: { props?: OverlayProps<string> } = {}
  const answer = jest.fn()
  void present<string>((props) => {
    shown.props = props
    return <></>
  }).then(answer)
  return { shown, answer }
}

test('the first answer counts, even with a second touch while it closes', async () => {
  await render(<Screens second={false} />)
  let first!: ReturnType<typeof show>
  await act(async () => void (first = show()))
  await act(async () => {
    first.shown.props?.close('não')
    first.shown.props?.close('sim')
  })
  expect(first.answer).not.toHaveBeenCalled()
  await act(async () => first.shown.props?.onClosed())
  expect(first.answer).toHaveBeenCalledWith('não')
})

test('a question asked while another is closing waits for it to leave', async () => {
  await render(<Screens second={false} />)
  let first!: ReturnType<typeof show>
  let second!: ReturnType<typeof show>
  await act(async () => void (first = show()))
  await act(async () => {
    first.shown.props?.close()
    second = show()
  })
  expect(second.shown.props).toBeUndefined()
  await act(async () => first.shown.props?.onClosed())
  expect(second.shown.props?.visible).toBe(true)
})

test('when the session ends, whatever was open closes', async () => {
  await render(<Screens second={false} />)
  const answer = jest.fn()
  await act(async () => void present(() => <></>).then(answer))
  await act(async () => closeOverlays())
  await waitFor(() => expect(answer).toHaveBeenCalledWith(undefined))
})
