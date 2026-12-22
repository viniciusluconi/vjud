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
  expect(screen.getByRole('tab', { name: 'Mensagens' })).toBeSelected()
  await userEvent.press(screen.getByRole('button', { name: /Quer fazer o/ }))
  expect(router.push).toHaveBeenCalledWith({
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
  await userEvent.press(screen.getByRole('tab', { name: 'Contatos' }))
  expect(screen.getByText('+55 11 90000 0101')).toBeOnTheScreen()
})

test('what the person may not read is not asked nor shown', async () => {
  signInAs(['conversations:read'])
  openWith({ termo: 'marcos' })
  const asked = serve({ [CONVERSATIONS]: page([conversation('105')]) })
  await renderUi(<SearchScreen />)
  expect(await screen.findByText('#105')).toBeOnTheScreen()
  expect(screen.queryByRole('tab', { name: 'Contatos' })).toBeNull()
  expect(screen.queryByRole('tab', { name: 'Mensagens' })).toBeNull()
  expect(new Set(asked.map((request) => request.what))).toEqual(new Set([CONVERSATIONS]))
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

test('without permission for any of them, says so', async () => {
  signInAs(['viajud:read'])
  openWith({ termo: 'marcos' })
  const asked = serve({})
  await renderUi(<SearchScreen />)
  expect(screen.getByText('Permissão negada')).toBeOnTheScreen()
  expect(asked).toEqual([])
})
