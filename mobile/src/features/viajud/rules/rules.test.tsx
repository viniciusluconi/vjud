import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import type { Rule } from '@/api/types/calculo'
import { shareFile } from '@/features/arquivos/files'
import { endSession } from '@/session'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith } from '../../../../testes/router'
import { Dropped, Refusal, serve } from '../../../../testes/server'
import { RulesScreen } from './RulesScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/arquivos/files', () => ({ shareFile: jest.fn() }))

const RULES = '/api/v1/viajud/regras'

const rule = (id: number, fields: Partial<Rule> = {}): Rule => ({
  id,
  texto: `Regra de número ${id}.`,
  escopo: 'Projudi',
  ativo: true,
  usuario_id: 7,
  autor: 'Ana Souza',
  origem: 'Gerada pela IA na tela Aprendizado',
  criado_em: '2025-12-01T12:05:00.123456Z',
  ...fields
})

/** open draws the screen over a server that keeps these rules. */
async function open(rules: Rule[], routes: Record<string, unknown> = {}, permissions?: string[]) {
  signInAs(permissions ?? ['viajud:read', 'viajud:write'])
  useToasts.setState({ items: [] })
  openWith()
  const asked = serve({
    [`GET ${RULES}`]: () => ({ regras: rules, escopos: [] }),
    ...routes
  })
  await renderUi(<RulesScreen />)
  await waitFor(() => expect(asked.length).toBeGreaterThan(0))
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const start = (element: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(element))
const notices = () => useToasts.getState().items.map(({ text }) => text)
const newText = () => screen.getByLabelText('Texto da nova regra')
/** The iPhone's own switch tells where it went. */
const turn = (toggle: Parameters<typeof fireEvent>[0], on: boolean) =>
  fireEvent(toggle, 'valueChange', on)

beforeEach(() => endSession())

test('each rule says where it applies, who made it and when, and how many are in use', async () => {
  await open([rule(1), rule(2, { ativo: false, escopo: '', origem: null })])
  expect(await screen.findByText('Regra de número 1.')).toBeOnTheScreen()
  expect(
    screen.getByText('Gerada pela IA na tela Aprendizado · Ana Souza · 01/12/2025 às 09:05')
  ).toBeOnTheScreen()
  expect(screen.getByText('Ana Souza · 01/12/2025 às 09:05')).toBeOnTheScreen()
  expect(screen.getByText('Geral')).toBeOnTheScreen()
  expect(screen.getByText('1 ativa de 2')).toBeOnTheScreen()
})

test('who only reads sees and exports the rules, and changes nothing', async () => {
  await open([rule(1)], {}, ['viajud:read'])
  expect(await screen.findByRole('switch')).toBeDisabled()
  expect(screen.queryByText('Nova regra')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Mais ações' })).toBeNull()
  await fireEvent.press(button('Exportar'))
  expect(shareFile).toHaveBeenCalledWith({
    name: 'regras-viajud.md',
    path: `${RULES}/exportar`
  })
})

test('the AI writes a rule from some words, and the new one is told and shown', async () => {
  const rules = [rule(1)]
  let answer: () => void = () => undefined
  const asked = await open(rules, {
    [`POST ${RULES}`]: () =>
      new Promise((resolve) => {
        answer = () => {
          rules[0] = rule(1, { ativo: false })
          rules.push(rule(2, { texto: 'Pedir a certidão para protesto.' }))
          resolve({
            regras: [{ id: 2, texto: 'x', escopo: 'Projudi' }],
            substituidas: [1],
            resumo: 'Ela substitui a regra anterior.'
          })
        }
      })
  })
  await fireEvent.changeText(newText(), 'abcd')
  expect(button('Gerar nova regra')).toBeDisabled()
  await fireEvent.changeText(newText(), 'pedir protesto')
  await start(button('Gerar nova regra'))
  expect(screen.getByText(/A IA está redigindo a regra/)).toBeOnTheScreen()

  // The person leaves and comes back while the AI works.
  await screen.unmount()
  await renderUi(<RulesScreen />)
  expect(await screen.findByText(/A IA está redigindo a regra/)).toBeOnTheScreen()
  expect(newText()).toHaveDisplayValue('pedir protesto')

  await act(async () => answer())
  expect(await screen.findByText('Pedir a certidão para protesto.')).toBeOnTheScreen()
  expect(notices()).toEqual(['Regra gerada e cadastrada. 1 regra anterior desativada.'])
  expect(screen.getByText('Ela substitui a regra anterior.')).toBeOnTheScreen()
  expect(newText()).toHaveDisplayValue('')
  expect(asked.filter(({ what }) => what === `POST ${RULES}`)).toMatchObject([
    { body: { texto: 'pedir protesto' } }
  ])
})

test('when the AI fails the words stay', async () => {
  await open([], {
    [`POST ${RULES}`]: () => {
      throw new Refusal(400, 'A IA não devolveu o texto da regra.')
    }
  })
  expect(await screen.findByText('Nenhuma regra cadastrada')).toBeOnTheScreen()
  await fireEvent.changeText(newText(), 'pedir protesto')
  await fireEvent.press(button('Gerar nova regra'))
  expect(notices()).toEqual(['A IA não devolveu o texto da regra.'])
  expect(newText()).toHaveDisplayValue('pedir protesto')
})

test('without an answer it says that the rule may be there, looks, and does not ask again', async () => {
  const rules: Rule[] = []
  const asked = await open(rules, {
    [`POST ${RULES}`]: () => {
      rules.push(rule(1))
      throw new Dropped()
    }
  })
  await fireEvent.changeText(newText(), 'pedir protesto')
  await fireEvent.press(button('Gerar nova regra'))
  expect(notices()[0]).toMatch(/A regra pode ter sido cadastrada mesmo assim/)
  expect(await screen.findByText('Regra de número 1.')).toBeOnTheScreen()
  expect(asked.filter(({ what }) => what === `POST ${RULES}`)).toHaveLength(1)
})

test('a rule is turned off at once, and back on when the server refuses', async () => {
  const rules = [rule(1)]
  let refuse = false
  const asked = await open(rules, {
    [`PUT ${RULES}/1`]: () => {
      if (refuse) throw new Refusal(403, 'Permissão negada')
      rules[0] = rule(1, { ativo: false })
      return true
    }
  })
  const toggle = () => screen.getByRole('switch', { name: 'Ativar regra Regra de número 1.' })
  await screen.findByRole('switch')
  await turn(toggle(), false)
  expect(asked.find(({ what }) => what === `PUT ${RULES}/1`)?.body).toEqual({ ativo: false })
  await waitFor(() => expect(toggle()).not.toBeChecked())
  refuse = true
  await turn(toggle(), true)
  expect(notices()).toEqual(['Permissão negada'])
  expect(toggle()).not.toBeChecked()
  expect(toggle()).toBeEnabled()
})

test('a rule is edited in its place', async () => {
  const rules = [rule(1)]
  const asked = await open(rules, {
    [`PUT ${RULES}/1`]: () => {
      rules[0] = rule(1, { texto: 'Texto novo.' })
      return true
    }
  })
  await start(await screen.findByRole('button', { name: 'Mais ações' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Editar' }))
  const field = await screen.findByLabelText('Texto da regra')
  expect(field).toHaveDisplayValue('Regra de número 1.')
  await fireEvent.changeText(field, 'Texto novo.')
  await fireEvent.press(button('Salvar'))
  expect(asked.find(({ what }) => what === `PUT ${RULES}/1`)?.body).toEqual({
    texto: 'Texto novo.'
  })
  expect(await screen.findByText('Texto novo.')).toBeOnTheScreen()
  expect(notices()).toEqual(['Regra atualizada.'])
})

test('deleting a rule asks first', async () => {
  const rules = [rule(1)]
  const asked = await open(rules, {
    [`DELETE ${RULES}/1`]: () => {
      rules.pop()
      return true
    }
  })
  const erase = async (answer: string) => {
    await start(await screen.findByRole('button', { name: 'Mais ações' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Excluir esta regra?')).toBeOnTheScreen()
    await fireEvent.press(button(answer))
    await waitFor(() => expect(screen.queryByText('Excluir esta regra?')).toBeNull())
  }
  await erase('Cancelar')
  expect(asked.map(({ what }) => what)).not.toContain(`DELETE ${RULES}/1`)
  await erase('Excluir')
  expect(await screen.findByText('Nenhuma regra cadastrada')).toBeOnTheScreen()
})

test('a list that could not be read again stays on the screen, with the reason', async () => {
  let failing = false
  await open([], {
    [`GET ${RULES}`]: () => {
      if (failing) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud.')
      return { regras: [rule(1)], escopos: [] }
    },
    [`PUT ${RULES}/1`]: true
  })
  await screen.findByRole('switch')
  failing = true
  await turn(screen.getByRole('switch'), false)
  expect(await screen.findByText('Não foi possível acessar os dados do Viajud.')).toBeOnTheScreen()
  expect(screen.getByText('Regra de número 1.')).toBeOnTheScreen()
})
