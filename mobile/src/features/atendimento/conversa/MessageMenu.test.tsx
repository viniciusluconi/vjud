import { act, screen, userEvent } from '@testing-library/react-native'

import { renderUi } from '../../../../testes/render'
import type { Capabilities } from './messageActions'
import { placeMenu, showMessageMenu } from './MessageMenu'

const EVERYTHING: Capabilities = {
  replyAndReact: 'on',
  blocked: null,
  forward: true,
  copy: true,
  deleteNote: false
}

async function open(capabilities: Partial<Capabilities> = {}, current?: string) {
  const chosen = jest.fn()
  await renderUi(<></>)
  await act(() => {
    void showMessageMenu({
      frame: { x: 16, y: 300, width: 200, height: 60 },
      sent: false,
      capabilities: { ...EVERYTHING, ...capabilities },
      current
    }).then(chosen)
  })
  return chosen
}

const options = () => screen.getAllByRole('menuitem').map(({ props }) => props.accessibilityLabel)
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)))

test('has what can be done to the message, and the quick reactions', async () => {
  const chosen = await open()
  expect(options()).toEqual(['Responder', 'Copiar', 'Reagir', 'Encaminhar'])
  await userEvent.press(screen.getByRole('button', { name: 'Reagir ❤️' }))
  await settle()
  expect(chosen).toHaveBeenCalledWith({ emoji: '❤️' })
})

test('the reaction that is there is taken back when it is touched again', async () => {
  const chosen = await open({}, '👍')
  await userEvent.press(screen.getByRole('button', { name: 'Reagir 👍', selected: true }))
  await settle()
  expect(chosen).toHaveBeenCalledWith({ emoji: '' })
})

test('what WhatsApp does not take now is off, with the reason', async () => {
  await open({ replyAndReact: 'off', blocked: 'conversation.forward.windowClosed' })
  expect(screen.getByRole('menuitem', { name: 'Responder' })).toBeDisabled()
  expect(screen.getByText('Janela de 24 horas fechada')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Reagir 👍' })).toBeNull()
})

test('a note only has its own options', async () => {
  await open({ replyAndReact: 'hidden', forward: false, deleteNote: true })
  expect(options()).toEqual(['Copiar', 'Excluir nota'])
})

describe('where the menu goes', () => {
  const area = { top: 60, bottom: 800 }

  test('under the bubble, with the reactions over it', () => {
    expect(placeMenu({ y: 300, height: 60 }, area, 200, 50)).toEqual({ menu: 368, bar: 242 })
  })

  test('over the bubble when it does not fit under it', () => {
    expect(placeMenu({ y: 700, height: 60 }, area, 200, 50)).toEqual({ menu: 492, bar: 434 })
  })

  test('inside the screen, whatever the size of the bubble', () => {
    for (const y of [-900, 0, 60]) {
      const { menu, bar } = placeMenu({ y, height: 1500 }, area, 200, 50)
      expect(bar).toBeGreaterThanOrEqual(area.top)
      expect(menu).toBeGreaterThanOrEqual(bar + 50)
      expect(menu + 200).toBeLessThanOrEqual(area.bottom)
    }
  })
})
