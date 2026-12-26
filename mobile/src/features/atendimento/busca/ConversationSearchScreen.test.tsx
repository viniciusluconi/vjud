import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import type { MessageResult } from '@/api/types/atendimento'
import { routes } from '@/navigation/routes'
import { conversationOf } from '../../../../testes/contatos'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Refusal, serve, type Asked } from '../../../../testes/server'
import { ConversationSearchScreen } from './ConversationSearchScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const SEARCH = 'GET /api/v1/search/messages'
const FIELD = 'Pesquisar mensagens'

const found = (uuid: string, change: Partial<MessageResult> = {}): MessageResult => ({
  uuid,
  created_at: '2026-12-02T12:00:00Z',
  type: 'incoming',
  private: false,
  status: 'received',
  provider_status: '',
  contact_last_seen_at: null,
  text_content: 'Quer fazer o acordo',
  snippet: 'Quer fazer o acordo',
  sender: { first_name: 'Marcos', last_name: 'Antunes' },
  conversation_created_at: '2026-12-01T12:00:00Z',
  conversation_uuid: 'do-marcos',
  conversation_reference_number: '105',
  conversation_subject: null,
  conversation_status: 'Open',
  assigned_user_id: null,
  assigned_team_id: null,
  assignee: { first_name: null, last_name: null, avatar_url: null },
  team_name: null,
  priority: null,
  inbox_name: 'WhatsApp do escritório',
  inbox_channel: 'whatsapp',
  contact: { first_name: 'Marcos', last_name: 'Antunes', email: null, avatar_url: null },
  ...change
})
const page = (results: MessageResult[], next = '') => ({
  results,
  per_page: 30,
  has_more: next !== '',
  next_cursor: next
})

async function open(reply: unknown) {
  signInAs(['conversations:read', 'messages:read'])
  openWith({ uuid: 'do-marcos' })
  const asked = serve({
    'GET /api/v1/conversations/do-marcos': conversationOf('do-marcos'),
    [SEARCH]: reply
  })
  await renderUi(<ConversationSearchScreen />)
  return asked.filter.bind(asked, ({ what }: Asked) => what === SEARCH) as () => Asked[]
}
const type = (text: string) => fireEvent.changeText(screen.getByLabelText(FIELD), text)
const rows = () =>
  screen
    .getAllByRole('button', { name: /02\/12\/2026/ })
    .map(({ props }) => props.accessibilityLabel)

test('says whose messages it looks in, and one letter is enough', async () => {
  const searches = await open(page([found('m1')]))
  expect(await screen.findByText(/Marcos Antunes/)).toBeOnTheScreen()
  expect(searches()).toEqual([])

  await type('a')
  await userEvent.press(await screen.findByRole('button', { name: /Quer fazer o acordo$/ }))
  expect(searches().map(({ query }) => query)).toEqual([
    { query: 'a', conversation_uuid: 'do-marcos', page_size: '30' }
  ])
  // Back to the conversation under it, at the message.
  expect(router.dismissTo).toHaveBeenCalledWith(routes.conversation('do-marcos', 'm1'))
})

test('says who wrote each one, how far it got and which are only for the team', async () => {
  await open(
    page([
      found('m1'),
      found('m2', {
        type: 'outgoing',
        status: 'sent',
        provider_status: 'read',
        sender: { first_name: 'Bruno', last_name: 'Alves' }
      }),
      found('m3', {
        type: 'outgoing',
        status: 'sent',
        provider_status: 'delivered',
        sender: { first_name: 'System', last_name: '' }
      }),
      found('m4', {
        type: 'outgoing',
        private: true,
        status: 'sent',
        sender: { first_name: 'Bruno', last_name: '' }
      })
    ])
  )
  await type('acordo')
  await screen.findByRole('button', { name: /^Bruno Alves/ })
  expect(rows()).toEqual([
    'Marcos Antunes, 02/12/2026, Quer fazer o acordo',
    'Bruno Alves, 02/12/2026, Lida, Quer fazer o acordo',
    'WhatsApp Business, 02/12/2026, Entregue, Quer fazer o acordo',
    'Bruno, 02/12/2026, Nota privada, Quer fazer o acordo'
  ])
})

test('the next ones come at the end, and none is said', async () => {
  const searches = await open(({ query }: Asked) =>
    query.query === 'nada'
      ? page([])
      : query.cursor
        ? page([found('m2')])
        : page([found('m1')], 'seguinte')
  )
  await type('acordo')
  await waitFor(() => expect(rows()).toHaveLength(1))
  await fireEvent(screen.getByTestId('mensagens-encontradas'), 'endReached')
  await waitFor(() => expect(rows()).toHaveLength(2))
  expect(searches().at(-1)!.query.cursor).toBe('seguinte')

  await type('nada')
  expect(await screen.findByText('Nenhuma mensagem encontrada')).toBeOnTheScreen()
})

test('a failure is said once, and can be tried again', async () => {
  let works = false
  await open(() => {
    if (!works) throw new Refusal(500, 'O banco de dados não respondeu')
    return page([found('m1')])
  })
  await type('acordo')
  expect(await screen.findByText('O banco de dados não respondeu')).toBeOnTheScreen()
  works = true
  await userEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  await waitFor(() => expect(rows()).toHaveLength(1))
  expect(screen.queryByText('O banco de dados não respondeu')).toBeNull()
})
