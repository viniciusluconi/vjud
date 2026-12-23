import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import type {
  ContactSearchResult,
  ConversationResult,
  MessageResult
} from '@/api/types/atendimento'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Refusal, serve, type Asked } from '../../../../testes/server'
import { SearchScreen } from './SearchScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const contact = { first_name: 'Marcos', last_name: 'Antunes', email: null, avatar_url: null }
const nobody = { first_name: null, last_name: null, avatar_url: null }

const conversation = (reference: string): ConversationResult => ({
  created_at: '2026-12-01T12:00:00Z',
  uuid: `conversa-${reference}`,
  reference_number: reference,
  subject: null,
  last_message: 'Segue o acordo',
  last_message_at: '2026-12-02T12:00:00Z',
  assigned_user_id: null,
  assigned_team_id: null,
  assignee: nobody,
  team_name: null,
  status: 'Open',
  priority: 'High',
  inbox_name: 'WhatsApp do escritório',
  inbox_channel: 'whatsapp',
  contact,
  tags: ['acordo']
})

const message: MessageResult = {
  uuid: 'mensagem-1',
  created_at: '2026-12-02T12:00:00Z',
  type: 'incoming',
  private: false,
  text_content: 'Quer fazer o acordo',
  snippet: 'Quer fazer o acordo',
  sender: { first_name: 'Marcos', last_name: 'Antunes' },
  conversation_created_at: '2026-12-01T12:00:00Z',
  conversation_uuid: 'conversa-105',
  conversation_reference_number: '105',
  conversation_subject: null,
  conversation_status: 'Open',
  assigned_user_id: null,
  assigned_team_id: null,
  assignee: nobody,
  team_name: null,
  priority: null,
  inbox_name: 'WhatsApp do escritório',
  inbox_channel: 'whatsapp',
  contact
}

const person: ContactSearchResult = {
  id: 6,
  created_at: '2026-12-01T12:00:00Z',
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: 'marcos@exemplo.invalid',
  phone_number: '11900000101',
  phone_number_country_code: 'BR',
  external_user_id: null
}

const page = <T,>(results: T[], next = '') => ({
  results,
  per_page: 30,
  has_more: next !== '',
  next_cursor: next
})

const EVERYTHING = ['conversations:read', 'messages:read', 'contacts:read']
const CONVERSATIONS = 'GET /api/v1/search/conversations'
const MESSAGES = 'GET /api/v1/search/messages'
const CONTACTS = 'GET /api/v1/contacts/search'

test('asks nothing before three characters', async () => {
  signInAs(EVERYTHING)
  openWith()
  const asked = serve({})
  await renderUi(<SearchScreen />)
  await userEvent.type(screen.getByLabelText('Pesquisar'), 'ab')
  expect(screen.getByText('Insira pelo menos 3 caracteres para pesquisar.')).toBeOnTheScreen()
  expect(asked).toEqual([])
})

test('opens the first kind with something to show, and a message at its place', async () => {
  signInAs(EVERYTHING)
  openWith({ termo: 'acordo' })
  serve({ [CONVERSATIONS]: page([]), [MESSAGES]: page([message]), [CONTACTS]: [] })
  await renderUi(<SearchScreen />)
  expect(await screen.findByText(/Quer fazer o/)).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Mensagens, 1' })).toBeSelected()
  await userEvent.press(screen.getByRole('button', { name: /Quer fazer o/ }))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'conversa-105', mensagem: 'mensagem-1' }
  })
})

test('one kind that fails does not take the others with it', async () => {
  signInAs(EVERYTHING)
  openWith({ termo: 'marcos' })
  serve({
    [CONVERSATIONS]: () => {
      throw new Refusal(500, 'Algo deu errado')
    },
    [MESSAGES]: page([message]),
    [CONTACTS]: [person]
  })
  await renderUi(<SearchScreen />)
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  await userEvent.press(screen.getByRole('button', { name: 'Contatos, 1' }))
  expect(screen.getByText('+55 11 90000 0101')).toBeOnTheScreen()
})

test('what the person may not read is not asked nor shown', async () => {
  signInAs(['conversations:read'])
  openWith({ termo: 'marcos' })
  const asked = serve({ [CONVERSATIONS]: page([conversation('105')]) })
  await renderUi(<SearchScreen />)
  expect(await screen.findByText('#105')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: /^Contatos/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Mensagens/ })).toBeNull()
  expect(new Set(asked.map((request) => request.what))).toEqual(new Set([CONVERSATIONS]))
})

test('a result says in words what its drawings mean', async () => {
  signInAs(['conversations:read'])
  openWith({ termo: 'marcos' })
  serve({ [CONVERSATIONS]: page([{ ...conversation('105'), team_name: 'Cível' }]) })
  await renderUi(<SearchScreen />)
  await screen.findByText('#105')
  for (const label of ['Prioridade: Alta', 'Responsável: Não atribuída', 'Equipe: Cível'])
    expect(screen.getByLabelText(label)).toBeOnTheScreen()
  expect(screen.getByLabelText('Etiqueta: acordo')).toBeOnTheScreen()
})

test('the end of the list brings the next results, with the count open until the last', async () => {
  signInAs(['conversations:read'])
  openWith({ termo: 'marcos' })
  serve({
    [CONVERSATIONS]: ({ query }: Asked) =>
      query.cursor === 'seguinte'
        ? page([conversation('100')])
        : page([conversation('105')], 'seguinte')
  })
  await renderUi(<SearchScreen />)
  expect(await screen.findByText('1+')).toBeOnTheScreen()
  await fireEvent(screen.getByText('#105'), 'endReached')
  await waitFor(() => expect(screen.getByText('#100')).toBeOnTheScreen())
  expect(screen.getByText('2')).toBeOnTheScreen()
})

test('with as many contacts as the server gives, says that there may be others', async () => {
  signInAs(['contacts:read'])
  openWith({ termo: 'marcos' })
  const people = Array.from({ length: 15 }, (_, index) => ({ ...person, id: index + 1 }))
  const asked = serve({
    [CONTACTS]: ({ query }: Asked) => (query.query === 'marcos' ? people : people.slice(1))
  })
  await renderUi(<SearchScreen />)
  expect(await screen.findByRole('button', { name: 'Contatos, 15+' })).toBeOnTheScreen()
  expect(screen.getByText(/^A pesquisa mostra até 15 contatos/)).toBeOnTheScreen()
  await fireEvent(screen.getAllByText('Marcos Antunes')[0]!, 'endReached')
  expect(asked).toHaveLength(1)

  await userEvent.type(screen.getByLabelText('Pesquisar'), ' antunes')
  expect(await screen.findByRole('button', { name: 'Contatos, 14' })).toBeOnTheScreen()
  expect(screen.queryByText(/^A pesquisa mostra/)).toBeNull()
})

describe('the filters', () => {
  const OFFICE = {
    'GET /api/v1/inboxes': [{ id: 3, name: 'E-mail', channel: 'email', enabled: true }],
    'GET /api/v1/agents/compact': [],
    'GET /api/v1/priorities': [],
    'GET /api/v1/teams/compact': [],
    'GET /api/v1/tags': [{ id: 2, name: 'acordo' }]
  }
  const button = (name: string) => screen.getByRole('button', { name })

  test('that leave nothing are still on the screen, and contacts do not take their place', async () => {
    signInAs(EVERYTHING)
    openWith({ termo: 'marcos' })
    const unfiltered =
      <T,>(result: T) =>
      ({ query }: Asked) =>
        page(query.filters ? [] : [result])
    serve({
      ...OFFICE,
      [CONVERSATIONS]: unfiltered(conversation('105')),
      [MESSAGES]: unfiltered(message),
      [CONTACTS]: [person]
    })
    await renderUi(<SearchScreen />)
    await screen.findByText('#105')
    await userEvent.press(button('Filtros'))
    await userEvent.press(await screen.findByRole('button', { name: 'Caixa de entrada' }))
    await userEvent.press(await screen.findByRole('button', { name: 'E-mail' }))
    await userEvent.press(await screen.findByRole('button', { name: 'Aplicar' }))
    expect(await screen.findByRole('button', { name: 'Mensagens, 0' })).toBeOnTheScreen()
    expect(button('Conversas, 0')).toBeSelected()
    expect(screen.getByText('Nenhum resultado encontrado')).toBeOnTheScreen()
    await userEvent.press(button('Remover E-mail'))
    expect(await screen.findByText('#105')).toBeOnTheScreen()
  })

  test('say which list could not be read, and ask for it again', async () => {
    signInAs(EVERYTHING)
    openWith({ termo: 'marcos' })
    let broken = true
    const failing = (list: unknown) => () => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return list
    }
    serve({
      ...OFFICE,
      'GET /api/v1/inboxes': failing(OFFICE['GET /api/v1/inboxes']),
      'GET /api/v1/tags': failing(OFFICE['GET /api/v1/tags']),
      [CONVERSATIONS]: page([conversation('105')]),
      [MESSAGES]: page([]),
      [CONTACTS]: []
    })
    await renderUi(<SearchScreen />)
    await userEvent.press(await screen.findByRole('button', { name: 'Filtros' }))
    await waitFor(() => expect(screen.getAllByText('Algo deu errado')).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'Caixa de entrada' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Selecionar etiquetas' })).toBeNull()
    expect(button('Equipe')).toBeEnabled()

    broken = false
    for (const retry of screen.getAllByRole('button', { name: 'Tentar novamente' }))
      await userEvent.press(retry)
    await userEvent.press(await screen.findByRole('button', { name: 'Selecionar etiquetas' }))
    expect(await screen.findByRole('checkbox', { name: 'acordo' })).toBeOnTheScreen()
    expect(screen.queryByText('Algo deu errado')).toBeNull()
  })
})

test('without permission for any of them, says so', async () => {
  signInAs(['viajud:read'])
  openWith({ termo: 'marcos' })
  const asked = serve({})
  await renderUi(<SearchScreen />)
  expect(screen.getByText('Permissão negada')).toBeOnTheScreen()
  expect(asked).toEqual([])
})
