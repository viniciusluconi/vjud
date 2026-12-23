import { act, screen, userEvent, within } from '@testing-library/react-native'
import { Text } from 'react-native'
import { KeyboardController } from 'react-native-keyboard-controller'

import { renderUi } from '../../../../testes/render'
import type { Lifted } from './context'
import type { Capabilities } from './messageActions'
import { placeMenu, showMessageMenu } from './MessageMenu'

const EVERYTHING: Capabilities = {
  replyAndReact: 'on',
  blocked: null,
  forward: true,
  copy: true,
  deleteNote: false
}

const measure = jest.fn(async () => ({ x: 16, y: 300, width: 200, height: 60 }))

async function open(
  capabilities: Partial<Capabilities> = {},
  current?: string,
  copy: Lifted['copy'] = null
) {
  const chosen = jest.fn()
  await renderUi(<></>)
  await act(() => {
    void showMessageMenu({
      lifted: { uuid: 'm1', measure, copy },
      sent: false,
      capabilities: { ...EVERYTHING, ...capabilities },
      current
    }).then(chosen)
  })
  return chosen
}

const options = () =>
  within(screen.getByTestId('menu-da-mensagem'))
    .getAllByRole('button')
    .map(({ props }) => props.accessibilityLabel)
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)))

test('has what can be done to the message, and the quick reactions', async () => {
  const chosen = await open()
  expect(options()).toEqual(['Responder', 'Encaminhar', 'Copiar'])
  await userEvent.press(screen.getByRole('button', { name: 'Reagir ❤️' }))
  await settle()
  expect(chosen).toHaveBeenCalledWith({ emoji: '❤️' })
})

test('any other reaction is after the quick ones', async () => {
  const chosen = await open()
  await userEvent.press(screen.getByRole('button', { name: 'Mais reações' }))
  await settle()
  expect(chosen).toHaveBeenCalledWith({ action: 'react' })
})

test('the bubble that comes forward is only drawn, and not read again', async () => {
  await open({}, undefined, <Text>Pode ser na quinta?</Text>)
  expect(screen.queryByText('Pode ser na quinta?')).toBeNull()
  expect(screen.getByText('Pode ser na quinta?', { includeHiddenElements: true })).toBeOnTheScreen()
})

test('the reaction that is there is taken back when it is touched again', async () => {
  const chosen = await open({}, '👍')
  await userEvent.press(screen.getByRole('button', { name: 'Reagir 👍', selected: true }))
  await settle()
  expect(chosen).toHaveBeenCalledWith({ emoji: '' })
})

test('what WhatsApp does not take now is off, with the reason', async () => {
  await open({ replyAndReact: 'off', blocked: 'conversation.forward.windowClosed' })
  expect(screen.getByRole('button', { name: 'Responder' })).toBeDisabled()
  expect(screen.getByText('Janela de 24 horas fechada')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Reagir 👍' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Mais reações' })).toBeNull()
})

test('a note only has its own options', async () => {
  await open({ replyAndReact: 'hidden', forward: false, deleteNote: true })
  expect(options()).toEqual(['Copiar', 'Excluir nota'])
})

describe('while the person writes', () => {
  const { dismiss, isVisible, setFocusTo } = jest.mocked(KeyboardController)
  const choose = async (name: string) => {
    await userEvent.press(screen.getByRole('button', { name }))
    await settle()
  }
  beforeEach(() => {
    jest.clearAllMocks()
    isVisible.mockReturnValue(true)
  })
  afterEach(() => {
    isVisible.mockReturnValue(false)
  })

  test('the bubble is measured where the keyboard leaves it', async () => {
    let leave: () => void = () => undefined
    dismiss.mockReturnValueOnce(new Promise((resolve) => (leave = resolve)))
    await open()
    expect(measure).not.toHaveBeenCalled()
    await act(async () => leave())
    expect(measure).toHaveBeenCalledTimes(1)
    expect(options()).toContain('Copiar')
  })

  test('the keyboard comes back after what is done right there', async () => {
    await open()
    await choose('Copiar')
    expect(setFocusTo).toHaveBeenCalledWith('current')
  })

  test('the keyboard does not come over what opens next', async () => {
    await open()
    await choose('Encaminhar')
    expect(setFocusTo).not.toHaveBeenCalled()
  })
})

describe('where the menu goes', () => {
  const area = { top: 60, bottom: 800 }
  const place = (y: number, height = 60, bar = 50) => placeMenu({ y, height }, area, 200, bar)

  test('under a bubble that stays in its place, with the reactions over it', () => {
    expect(place(300)).toEqual({ bar: 243, bubble: 300, height: 60, menu: 367 })
  })

  test('the bubble goes up only as much as the menu needs', () => {
    expect(place(700)).toEqual({ bar: 476, bubble: 533, height: 60, menu: 600 })
  })

  test('the bubble comes down only as much as the reactions need, when there are any', () => {
    expect(place(20)).toEqual({ bar: 60, bubble: 117, height: 60, menu: 184 })
    expect(place(70, 60, 0)).toMatchObject({ bubble: 70, menu: 137 })
  })

  test('one taller than the room is cut, and everything is on the screen', () => {
    for (const y of [-900, 0, 60]) {
      expect(place(y, 1500)).toEqual({ bar: 60, bubble: 117, height: 476, menu: 600 })
    }
  })
})
