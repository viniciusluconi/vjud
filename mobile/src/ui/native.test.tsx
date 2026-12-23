import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as ImagePicker from 'expo-image-picker'
import { View } from 'react-native'

import { ask, openMenu, takeQuestionBack, whenMenusLeave } from '../../modules/visualizador'
import { renderUi } from '../../testes/render'
import { lastTouched } from './anchor'
import { confirm, Select, showMenu, WithMenu } from './menus'
import { closeOverlays } from './overlay'
import { choosePhoto } from './photo'
import { Text } from './Text'

// As on an iPhone, where menus and questions are the system's.
jest.mock('../../modules/visualizador', () => {
  const { createElement } = jest.requireActual('react')
  return {
    ...jest.requireActual('../../modules/visualizador'),
    hasNativeViews: true,
    hasMenus: true,
    openMenu: jest.fn(),
    ask: jest.fn(),
    takeQuestionBack: jest.fn(async () => undefined),
    closeMenu: jest.fn(async () => undefined),
    whenMenusLeave: jest.fn(async () => undefined),
    ContextMenu: (props: object) =>
      createElement(jest.requireActual('react-native').View, { testID: 'segurar', ...props })
  }
})
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }))
jest.mock('./anchor', () => ({ touched: jest.fn(), lastTouched: jest.fn(() => 12) }))

const open = jest.mocked(openMenu)
const question = jest.mocked(ask)

beforeEach(() => jest.clearAllMocks())

test('a question is the alert of the iPhone, and answers what was chosen', async () => {
  await renderUi(<View />)
  question.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  const answers: boolean[] = []
  await act(async () => {
    answers.push(
      await confirm({ title: 'Apagar?', action: 'Apagar', variant: 'destructive' }),
      await confirm({ title: 'Assumir?', action: 'Assumir' })
    )
  })
  expect(answers).toEqual([true, false])
  expect(question.mock.calls.map(([text]) => text)).toEqual([
    expect.objectContaining({ title: 'Apagar?', cancel: 'Cancelar', isDestructive: true }),
    expect.objectContaining({ title: 'Assumir?', isDestructive: false })
  ])
  expect(takeQuestionBack).not.toHaveBeenCalled()
})

test('a question is taken back when the session ends, and nobody went ahead', async () => {
  await renderUi(<View />)
  question.mockReturnValueOnce(new Promise(() => undefined))
  const answer = jest.fn()
  await act(async () => void confirm({ title: 'Sair?', action: 'Sair' }).then(answer))
  expect(answer).not.toHaveBeenCalled()
  await act(async () => closeOverlays())
  await waitFor(() => expect(answer).toHaveBeenCalledWith(false))
  expect(takeQuestionBack).toHaveBeenCalledTimes(1)
})

const entries = (chosen: () => void) => [
  { label: 'Copiar', icon: 'content-copy-outline-rounded' as const, onPress: () => undefined },
  false as const,
  { heading: 'Cuidado' },
  { label: 'Apagar', destructive: true, onPress: chosen }
]

test('a menu comes out of the button that was pressed, and runs what was chosen', async () => {
  const chosen = jest.fn()
  open.mockResolvedValueOnce(1)
  await showMenu({ title: 'Mensagem', items: entries(chosen) })
  expect(open).toHaveBeenCalledWith(12, 'Mensagem', [
    expect.objectContaining({ label: 'Copiar', symbol: 'doc.on.doc', group: 0 }),
    expect.objectContaining({
      label: 'Apagar',
      isDestructive: true,
      group: 1,
      heading: 'Cuidado'
    })
  ])
  expect(chosen).toHaveBeenCalledTimes(1)
  // Closed without a choice.
  open.mockResolvedValueOnce(-1)
  await showMenu({ items: entries(chosen) })
  expect(chosen).toHaveBeenCalledTimes(1)
})

test('a menu the iPhone does not open is a sheet', async () => {
  await renderUi(<View />)
  open.mockResolvedValueOnce(undefined)
  const chosen = jest.fn()
  await act(async () => void showMenu({ items: entries(chosen) }))
  expect(screen.getByRole('header', { name: 'Cuidado' })).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Apagar' }))
  await waitFor(() => expect(chosen).toHaveBeenCalledTimes(1))
})

test('a menu that no button opened is a sheet, and so is one with drawings', async () => {
  await renderUi(<View />)
  jest.mocked(lastTouched).mockReturnValueOnce(undefined)
  const chosen = jest.fn()
  await act(async () => void showMenu({ items: entries(chosen) }))
  await fireEvent.press(screen.getByRole('button', { name: 'Apagar' }))
  await waitFor(() => expect(chosen).toHaveBeenCalledTimes(1))
  await act(
    async () => void showMenu({ items: [{ label: 'Rafael', leading: <View />, onPress: chosen }] })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Rafael' }))
  await waitFor(() => expect(chosen).toHaveBeenCalledTimes(2))
  expect(open).not.toHaveBeenCalled()
})

test('what is held gives its entries to the iPhone, and runs the one chosen', async () => {
  const chosen = jest.fn()
  await renderUi(
    <WithMenu items={entries(chosen)}>
      {(onLongPress) => <Text>{onLongPress ? 'folha' : 'do iPhone'}</Text>}
    </WithMenu>
  )
  expect(screen.getByText('do iPhone')).toBeTruthy()
  // The entries may have changed while the menu was open: it answers with what was read on it.
  await fireEvent(screen.getByTestId('segurar'), 'choose', 'Apagar')
  expect(chosen).toHaveBeenCalledTimes(1)
})

test('a field with a few options opens the menu with the one in use marked', async () => {
  const onChange = jest.fn()
  const options = [
    { value: 'a', label: 'Mais recentes' },
    { value: 'b', label: 'Mais antigas' }
  ]
  await renderUi(<Select title="Ordem" value="a" options={options} onChange={onChange} />)
  open.mockResolvedValueOnce(1)
  await fireEvent.press(screen.getByRole('button', { name: 'Ordem' }))
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('b'))
  expect(open.mock.calls[0]![2].map(({ isChecked }) => isChecked)).toEqual([true, false])
})

test('the photos open once the menu they were chosen in has left', async () => {
  let leave = () => {}
  jest
    .mocked(whenMenusLeave)
    .mockReturnValueOnce(new Promise<void>((resolve) => (leave = () => resolve())))
  const photos = jest.mocked(ImagePicker.launchImageLibraryAsync)
  photos.mockResolvedValueOnce({ canceled: true, assets: null })
  const chosen = choosePhoto('library')
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
  expect(photos).not.toHaveBeenCalled()
  leave()
  expect(await chosen).toBeUndefined()
  expect(photos).toHaveBeenCalledTimes(1)
})
