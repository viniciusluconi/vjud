import { act, fireEvent, screen } from '@testing-library/react-native'

import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { RegisterCaseScreen } from './RegisterCaseScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const REGISTER = 'POST /api/v1/viajud/processos/cadastrar'
const NUMBER = '0001234-56.2024.8.16.0021'

let asked: Asked[]
let answer: (reply: () => unknown) => Promise<void>

const toasts = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)
const field = () => screen.getByLabelText('Número do processo (CNJ)')
const button = () => screen.getByRole('button', { name: 'Cadastrar' })
const type = (text: string) => fireEvent.changeText(field(), text)

beforeEach(() => {
  jest.useFakeTimers()
  openWith()
  signInAs(['viajud:read', 'viajud:write'])
  useToasts.setState({ items: [] })
  asked = serve({
    // The court answers when the test says so.
    [REGISTER]: () =>
      new Promise((resolve, reject) => {
        answer = (reply) =>
          act(async () => {
            try {
              resolve(reply())
            } catch (error) {
              reject(error)
            }
          })
      })
  })
})
afterEach(() => jest.useRealTimers())

const refuse = (error: unknown) => () => {
  throw error
}

test('only a complete number can be looked up, written with its punctuation', async () => {
  await renderUi(<RegisterCaseScreen />)
  expect(button()).toBeDisabled()
  await type('0001234562024816')
  expect(field().props.value).toBe('0001234-56.2024.8.16')
  expect(button()).toBeDisabled()
  await type('Autos 0001234-56.2024.8.16.0021')
  expect(field().props.value).toBe(NUMBER)
  expect(button()).toBeEnabled()
  // One digit too many is shown, not cut: it would be another case.
  await type(`${NUMBER}9`)
  expect(field().props.value).toBe(`${NUMBER}9`)
  expect(button()).toBeDisabled()
  expect(asked).toEqual([])
})

test('the case found opens in the place of the sheet', async () => {
  await renderUi(<RegisterCaseScreen />)
  await type(NUMBER)
  await fireEvent.press(button())
  await fireEvent(field(), 'submitEditing')
  expect(asked.map(({ body }) => body)).toEqual([{ numero: NUMBER }])
  expect(screen.getByText(/^Pesquisando no tribunal/)).toBeVisible()
  await answer(() => ({ id: 84, numero: NUMBER, novo: true }))
  expect(toasts()).toEqual([`success: Processo ${NUMBER} cadastrado.`])
  expect(router.replace).toHaveBeenCalledWith({
    pathname: '/processo/[id]',
    params: { id: '84', aba: undefined }
  })
})

test('a case already here opens too, with its own notice', async () => {
  await renderUi(<RegisterCaseScreen />)
  await type(NUMBER)
  await fireEvent.press(button())
  await answer(() => ({ id: 5, numero: NUMBER, novo: false }))
  expect(toasts()).toEqual([`success: O processo ${NUMBER} já estava no Viajud.`])
  expect(router.replace).toHaveBeenCalledTimes(1)
})

test('a refusal is told in the sheet, and the number stays to be corrected', async () => {
  await renderUi(<RegisterCaseScreen />)
  await type(NUMBER)
  await fireEvent.press(button())
  await answer(refuse(new Refusal(409, 'O processo não foi encontrado no eproc (TJPR).')))
  expect(screen.getByText('O processo não foi encontrado no eproc (TJPR).')).toBeVisible()
  expect(field().props.value).toBe(NUMBER)
  expect(button()).toBeEnabled()
  expect(router.replace).not.toHaveBeenCalled()
})

test('without an answer it says that the search may have gone on, and does not repeat it', async () => {
  await renderUi(<RegisterCaseScreen />)
  await type(NUMBER)
  await fireEvent.press(button())
  await answer(refuse(new Dropped()))
  expect(screen.getByText(/A pesquisa pode ter terminado no servidor/)).toBeVisible()
  expect(asked).toHaveLength(1)
})

test('closed while it searches, the sheet finds the search when it opens again', async () => {
  const first = await renderUi(<RegisterCaseScreen />)
  await type(NUMBER)
  await fireEvent.press(button())
  await first.unmount()

  const second = await renderUi(<RegisterCaseScreen />)
  expect(field().props.value).toBe(NUMBER)
  expect(screen.getByText(/^Pesquisando no tribunal/)).toBeVisible()
  await second.unmount()

  // The person has moved on: nothing opens over what they are doing, but the notice leads to the case.
  await answer(() => ({ id: 84, numero: NUMBER, novo: true }))
  expect(toasts()).toEqual([`success: Processo ${NUMBER} cadastrado.`])
  expect(router.replace).not.toHaveBeenCalled()
  expect(router.navigate).not.toHaveBeenCalled()
  const { action } = useToasts.getState().items[0]!
  expect(action!.label).toBe('Ver')
  action!.onPress()
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/processo/[id]',
    params: { id: '84', aba: undefined }
  })

  await renderUi(<RegisterCaseScreen />)
  expect(field().props.value).toBe('')
})
