import { act, screen, userEvent, waitFor } from '@testing-library/react-native'

import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { guard, openWith, router } from '../../../../testes/router'
import { Refusal, serve } from '../../../../testes/server'
import { useListChoice } from '../lista/lists'
import { ViewScreen } from './ViewScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const OFFICE = {
  'GET /api/v1/priorities': [
    { id: 1, name: 'Low' },
    { id: 3, name: 'High' }
  ]
}
const stored = {
  id: 4,
  name: 'Urgentes',
  visibility: 'user',
  filters: {
    logic: 'AND',
    rules: [{ field: 'priority_id', model: 'conversations', operator: 'equals', value: '3' }]
  }
}

async function open(routes: Parameters<typeof serve>[0], params: Record<string, string> = {}) {
  signInAs(['conversations:read', 'view:manage'])
  openWith(params)
  const asked = serve({ ...OFFICE, ...routes })
  await renderUi(<ViewScreen />)
  return asked
}

const press = (name: string) => userEvent.press(screen.getByRole('button', { name }))
/** Every condition has fields with the same names: `at` says which one, from the top. */
const pick = async (field: string, option: string, at = 0) => {
  await userEvent.press(screen.getAllByRole('button', { name: field })[at]!)
  await userEvent.press(await screen.findByRole('button', { name: option }))
  await waitFor(() => expect(screen.queryByTestId('folha')).toBeNull())
}
const save = () => press('Salvar')

beforeEach(() => {
  useToasts.setState({ items: [] })
  useListChoice.setState({ list: null })
})

test('says what is missing and sends nothing until it is complete', async () => {
  const asked = await open({})
  await save()
  expect(screen.getByText('Falta preencher Nome')).toBeOnTheScreen()
  expect(screen.getByText('Selecione pelo menos um filtro.')).toBeOnTheScreen()

  await userEvent.type(screen.getByLabelText('Nome'), 'U')
  expect(
    screen.getByText('O nome da visualização deve ter entre 2 e 140 caracteres.')
  ).toBeOnTheScreen()
  await pick('Selecionar campo', 'Prioridade')
  expect(screen.getByText('Complete os filtros destacados.')).toBeOnTheScreen()
  await save()
  expect(asked.filter((request) => request.what.startsWith('POST'))).toEqual([])
})

test('creates the view a step at a time, and opens it', async () => {
  const asked = await open({ 'POST /api/v1/views/me': { ...stored, id: 9 } })
  await userEvent.type(screen.getByLabelText('Nome'), ' Urgentes ')
  await pick('Selecionar campo', 'Prioridade')
  await pick('Selecionar operador', 'é igual a')
  await pick('Selecionar valor', 'Alta')
  await save()
  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1))
  expect(asked.filter((request) => request.what.startsWith('POST'))).toEqual([
    expect.objectContaining({
      body: {
        name: 'Urgentes',
        filters: {
          logic: 'AND',
          rules: [
            {
              logic: 'AND',
              rules: [
                { model: 'conversations', field: 'priority_id', operator: 'equals', value: '3' }
              ]
            }
          ]
        }
      }
    })
  ])
  expect(useListChoice.getState().list).toEqual({ kind: 'view', id: 9 })
  expect(guard).toBeNull()
})

test('a text to compare with has a field named for what it is', async () => {
  const asked = await open({ 'POST /api/v1/views/me': { ...stored, id: 9 } })
  await userEvent.type(screen.getByLabelText('Nome'), 'Empresas')
  await press('Selecionar campo')
  await userEvent.type(await screen.findByLabelText('Pesquisar'), 'e-mail')
  await press('E-mail de contato')
  await pick('Selecionar operador', 'contém')
  await userEvent.type(screen.getByLabelText('Valor'), ' empresa.invalid ')
  await save()
  await waitFor(() => expect(router.back).toHaveBeenCalled())
  expect(asked.at(-1)?.body).toMatchObject({
    filters: {
      rules: [
        {
          rules: [
            { model: 'users', field: 'email', operator: 'contains', value: 'empresa.invalid' }
          ]
        }
      ]
    }
  })
})

test('changes a stored view, keeping what was not touched', async () => {
  const asked = await open(
    { 'GET /api/v1/views/me': [stored], 'PUT /api/v1/views/me/4': stored },
    { id: '4' }
  )
  await userEvent.type(await screen.findByDisplayValue('Urgentes'), ' de hoje')
  await press('Adicionar grupo')
  await pick('Selecionar campo', 'Etiquetas', 1)
  await pick('Selecionar operador', 'não está preenchido', 1)
  await userEvent.press(screen.getByRole('button', { name: 'OU' }))
  await save()
  await waitFor(() => expect(router.back).toHaveBeenCalled())
  expect(asked.find((request) => request.what.startsWith('PUT'))?.body).toEqual({
    name: 'Urgentes de hoje',
    filters: {
      logic: 'OR',
      rules: [
        { logic: 'AND', rules: stored.filters.rules },
        {
          logic: 'AND',
          rules: [{ model: 'conversations', field: 'tags', operator: 'not set', value: '' }]
        }
      ]
    }
  })
})

test('refused by the server, stays open with what was typed', async () => {
  await open(
    {
      'GET /api/v1/views/me': [stored],
      'PUT /api/v1/views/me/4': () => {
        throw new Refusal(400, 'Filtros inválidos.')
      }
    },
    { id: '4' }
  )
  await userEvent.type(await screen.findByDisplayValue('Urgentes'), ' de hoje')
  await save()
  await waitFor(() => expect(useToasts.getState().items.at(-1)?.text).toBe('Filtros inválidos.'))
  expect(router.back).not.toHaveBeenCalled()
  expect(screen.getByDisplayValue('Urgentes de hoje')).toBeOnTheScreen()
})

test('asks before throwing away what was typed', async () => {
  await open({})
  expect(guard).toBeNull()
  await userEvent.type(screen.getByLabelText('Nome'), 'Urgentes')
  const leave = jest.fn()
  await act(async () => {
    guard?.({ repeat: leave })
  })
  expect(leave).not.toHaveBeenCalled()
  await press('Descartar')
  await waitFor(() => expect(leave).toHaveBeenCalledTimes(1))
})

test('a view that is gone says so', async () => {
  await open({ 'GET /api/v1/views/me': [] }, { id: '4' })
  expect(await screen.findByText('Visualização não encontrada')).toBeOnTheScreen()
})
