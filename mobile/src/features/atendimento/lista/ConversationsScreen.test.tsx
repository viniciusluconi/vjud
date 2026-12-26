import { act, fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import { Dimensions, ScrollView, type ScrollViewInstance } from 'react-native'

import { queryClient } from '@/api/queries'
import type { ConversationListItem, Inbox } from '@/api/types/atendimento'
import { watchJuno } from '@/features/juno/chat'
import { routes } from '@/navigation/routes'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { conversationPage, conversationRow } from '../../../../testes/conversas'
import { answer, question } from '../../../../testes/juno'
import { openOptions, renderUi, signInAs } from '../../../../testes/render'
import { cover, openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { inboxesQuery } from '../queries'
import { ConversationsScreen } from './ConversationsScreen'
import { chooseInbox, chooseList, useListChoice } from './lists'
import { applyRead, useTyping } from './live'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/avisos/Bell', () => ({ Bell: () => null }))

const ALL = 'GET /api/v1/conversations/all'
const COUNTS = 'GET /api/v1/conversations/sidebar-counts'
const EVERYTHING = [
  'conversations:read',
  'conversations:read_all',
  'conversations:write',
  'conversations:delete',
  'conversations:update_tags',
  'conversations:update_user_assignee',
  'conversations:update_team_assignee'
]

const person = (uuid: string, name: string, change: Partial<ConversationListItem> = {}) => {
  const row = conversationRow(uuid, change)
  return { ...row, contact: { ...row.contact, first_name: name, last_name: '' } }
}
const inbox = (id: number, name: string, channel: string) => ({ id, name, channel, enabled: true })
const rafael = {
  id: 8,
  type: 'agent' as const,
  first_name: 'Rafael',
  last_name: 'Moreira',
  avatar_url: null,
  availability_status: 'away_manual' as const
}

/** What the screen reads besides the list. */
const OFFICE = {
  'GET /api/v1/ai/threads': [],
  'GET /api/v1/conversations/marks': [],
  [COUNTS]: { unread: 0 },
  'GET /api/v1/drafts': [],
  'GET /api/v1/settings/general': {},
  'GET /api/v1/teams/compact': [{ id: 2, name: 'Cobrança', emoji: null }],
  'GET /api/v1/views/shared': [],
  'GET /api/v1/inboxes': [
    inbox(1, 'WhatsApp do escritório', 'whatsapp'),
    inbox(3, 'E-mail', 'email')
  ]
}

async function open(routes: Parameters<typeof serve>[0], permissions = EVERYTHING) {
  signInAs(permissions)
  openWith()
  const asked = serve({ ...OFFICE, ...routes })
  await renderUi(<ConversationsScreen />)
  return asked
}

const rowOf = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const holdRow = async (name: string) => {
  await fireEvent(rowOf(name), 'longPress')
}
const choose = (name: string) => userEvent.press(screen.getByRole('button', { name }))
/** Straight to the list: the gesture around each row does not let the event of a test through. */
const reachEnd = () =>
  fireEvent(screen.container.queryAll((item) => 'onEndReached' in item.props)[0]!, 'endReached')
const lastToast = () => useToasts.getState().items.at(-1)?.text

beforeEach(() => useListChoice.setState({ list: null, inbox: null, ready: true }))
afterEach(() => {
  useToasts.setState({ items: [] })
  useTyping.setState({ typing: {} })
})

test('shows each conversation with what matters about it', async () => {
  await open({
    [ALL]: conversationPage([
      person('a', 'Marcos', {
        subject: 'Entrada do acordo',
        last_message: 'Segue\no comprovante',
        last_message_sender: 'agent',
        last_interaction_at: '2026-12-22T12:00:00Z',
        unread_message_count: 2,
        tags: ['acordo', 'urgente'],
        assigned_team_id: 2,
        pinned: true
      }),
      person('b', 'Maria', { assigned_user_id: 8, assignee: rafael })
    ])
  })
  expect(
    await screen.findByRole('button', {
      name: /^Marcos, .*2 mensagens não lidas, Entrada do acordo, Agente: Segue o comprovante, Etiquetas: acordo, urgente, Equipe: Cobrança, Conversa fixada$/
    })
  ).toBeOnTheScreen()
  expect(
    screen.getByRole('button', { name: /^Maria, .*, Mensagem de b, Responsável: Rafael Moreira$/ })
  ).toBeOnTheScreen()
})

test('what was written on WhatsApp has its look, and not its marks', async () => {
  await open({
    [ALL]: conversationPage([
      person('a', 'Marcos', { last_message: '*Pago*, segue o _recibo_' }),
      person('b', 'Maria', { last_message: '2 *3*', inbox_channel: 'email' })
    ])
  })
  expect(
    await screen.findByRole('button', { name: /^Marcos, .*, Pago, segue o recibo$/ })
  ).toBeOnTheScreen()
  expect(screen.getByText('Pago')).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: /^Maria, .*, 2 \*3\*$/ })).toBeOnTheScreen()
})

test('what is only for the office is not taken for an answer', async () => {
  await open({
    [ALL]: conversationPage([
      person('a', 'Marcos', {
        last_message_sender: 'agent',
        last_interaction_at: '2026-12-21T12:00:00Z'
      })
    ])
  })
  expect(
    await screen.findByRole('button', { name: /^Marcos, [^,]+, Mensagem de a$/ })
  ).toBeOnTheScreen()
})

test('leaves out the subject where the office chose not to show it', async () => {
  await open({
    [ALL]: conversationPage([person('a', 'Marcos', { subject: 'Entrada do acordo' })]),
    'GET /api/v1/settings/general': { 'app.show_conversation_subject': false }
  })
  await screen.findByRole('button', { name: /^Marcos/ })
  await waitFor(() => expect(screen.queryByText('Entrada do acordo')).toBeNull())
  expect(rowOf('Marcos')).not.toHaveAccessibleName(/Entrada do acordo/)
})

const thread = (id: number, name: string, author: 'ai' | 'agent', content: string, unread = 0) => ({
  assistant_id: id,
  name,
  avatar_url: null,
  unread,
  pending: 0,
  last_read_id: 0,
  last: { author, content, created_at: '2026-12-22T12:00:00Z', meta: {} }
})

test("an assistant's row says who wrote last, and tells to touch instead of clicking", async () => {
  await open({
    [ALL]: conversationPage([]),
    'GET /api/v1/ai/threads': [
      thread(1, 'Íris', 'ai', 'Clique com o botão direito no balão do pedido.'),
      thread(2, 'Lia', 'agent', 'Pode enviar')
    ]
  })
  expect(
    await screen.findByRole('button', { name: /, toque e segure o balão do pedido., Fixada$/i })
  ).toBeOnTheScreen()
  expect(
    screen.getByRole('button', { name: /^Lia, .*, Agente: Pode enviar, Fixada$/ })
  ).toBeOnTheScreen()
})

const JUNO = '/api/v1/juno/messages'
/** The names of the rows, from the top. */
const names = () =>
  screen
    .getAllByRole('button', { name: /^(Ana|Marcos|Maria|Juno), / })
    .map(({ props }) => props.accessibilityLabel.split(',')[0])

test('the conversation with Juno is a row like the others, until it is deleted', async () => {
  const asked = await open({
    [ALL]: conversationPage([
      person('a', 'Ana', { pinned: true, last_message_at: '2026-12-01T12:00:00Z' }),
      person('b', 'Marcos', { last_message_at: '2026-12-22T12:00:00Z' }),
      person('c', 'Maria', { last_message_at: '2026-12-10T12:00:00Z' })
    ]),
    [`GET ${JUNO}`]: {
      messages: [question(901), answer(902, { html: '<p>São <strong>duas</strong></p>' })],
      has_more: false
    },
    [`DELETE ${JUNO}`]: { ids: [901, 902] }
  })
  const row = await screen.findByRole('button', { name: /^Juno, Assistente do VJud, .*São duas$/ })
  // The pinned ones stay on top, and it is in its place by time.
  expect(names()).toEqual(['Ana', 'Marcos', 'Juno', 'Maria'])
  await fireEvent.press(row)
  expect(router.navigate).toHaveBeenLastCalledWith('/juno')

  await holdRow('Juno')
  expect(openOptions()).toEqual(['Apagar conversa'])
  await choose('Apagar conversa')
  expect(await screen.findByText('Apagar esta conversa?')).toBeOnTheScreen()
  await userEvent.press(screen.getAllByRole('button', { name: 'Apagar conversa' }).at(-1)!)
  await waitFor(() => expect(names()).toEqual(['Ana', 'Marcos', 'Maria']))
  expect(asked.at(-1)).toMatchObject({ what: `DELETE ${JUNO}`, body: { all: true } })
  // The way back to it stays.
  expect(screen.getByRole('button', { name: 'Perguntar ao Juno' })).toBeOnTheScreen()
})

test('the conversation with Juno is of no inbox, and has no row before its first message', async () => {
  await open({
    [ALL]: conversationPage([person('a', 'Marcos')]),
    [`GET ${JUNO}`]: { messages: [question(911)], has_more: false }
  })
  await screen.findByRole('button', { name: /^Juno, / })
  await chooseInMenu('Caixa de entrada: Todas', 'E-mail')
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Juno, / })).toBeNull())
  await screen.unmount()

  useListChoice.setState({ list: null, inbox: null, ready: true })
  await open({
    [ALL]: conversationPage([person('a', 'Marcos')]),
    [`GET ${JUNO}`]: { messages: [], has_more: false }
  })
  await screen.findByRole('button', { name: /^Marcos/ })
  expect(screen.queryByRole('button', { name: /^Juno, / })).toBeNull()
  await userEvent.press(screen.getByRole('button', { name: 'Perguntar ao Juno' }))
  expect(router.navigate).toHaveBeenLastCalledWith('/juno')
})

describe('what was not read', () => {
  const marcos = person('a', 'Marcos', { unread_message_count: 2 })
  const office = (count: number, unread: ConversationListItem[]) => ({
    [ALL]: ({ query }: Asked) =>
      conversationPage(query.unread ? unread : [marcos, person('b', 'Maria')]),
    [COUNTS]: { unread: count }
  })

  test('is a list of its own, which says how many there are and which a second touch leaves', async () => {
    const asked = await open(office(100, [marcos]))
    const chip = await screen.findByRole('button', { name: 'Não lidas, 99+' })
    await userEvent.press(chip)
    expect(chip).toBeSelected()
    expect(names()).toEqual(['Marcos'])
    await waitFor(() =>
      expect(asked.filter(({ what }) => what === ALL).at(-1)?.query.unread).toBe('true')
    )
    await userEvent.press(chip)
    expect(screen.getByRole('button', { name: 'Tudo' })).toBeSelected()
    expect(names()).toEqual(['Marcos', 'Maria'])
  })

  test('says when there is nothing, and leads to every conversation', async () => {
    chooseList({ kind: 'unread' })
    await open(office(0, []))
    expect(await screen.findByText('Nenhuma conversa não lida')).toBeOnTheScreen()
    // Nothing is counted aloud either.
    expect(screen.getByRole('button', { name: 'Não lidas' })).toBeSelected()
    await userEvent.press(screen.getByRole('button', { name: 'Ver todas as conversas' }))
    expect(await screen.findByRole('button', { name: /^Maria/ })).toBeOnTheScreen()
  })

  test('the conversation that is opened stays there after it is read, until it is closed', async () => {
    chooseList({ kind: 'unread' })
    const unread = [marcos]
    await open(office(1, unread))
    await userEvent.press(await screen.findByRole('button', { name: /^Marcos/ }))
    await act(async () => cover(true))
    unread.pop()
    await act(async () =>
      applyRead({ conversation_uuid: 'a', last_seen_at: '2026-12-31T12:00:00Z', read_version: 1 })
    )
    expect(names()).toEqual(['Marcos'])
    await act(async () => cover(false))
    expect(await screen.findByText('Nenhuma conversa não lida')).toBeOnTheScreen()
  })

  test('Juno and the assistants are there only with something not read', async () => {
    const stop = watchJuno()
    chooseList({ kind: 'unread' })
    await open({
      ...office(0, []),
      'GET /api/v1/ai/threads': [
        thread(1, 'Íris', 'ai', 'Bom dia', 1),
        thread(2, 'Lia', 'agent', 'Pode enviar')
      ],
      [`GET ${JUNO}`]: { messages: [question(921)], has_more: false }
    })
    expect(await screen.findByRole('button', { name: /^Íris, / })).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: /^Lia, / })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Juno, / })).toBeNull()
    // It would deny the row that is there.
    expect(screen.queryByText('Nenhuma conversa não lida')).toBeNull()
    await act(async () => events.emit('juno_message', answer(922)))
    expect(await screen.findByRole('button', { name: /^Juno, / })).toBeOnTheScreen()
    stop()
  })
})

test('says what is happening there now before the last message', async () => {
  const draft = {
    conversation_uuid: 'a',
    type: 'reply',
    content: '<p>Bom dia, Marcos!</p>',
    meta: {}
  }
  await open({
    [ALL]: conversationPage([person('a', 'Marcos'), person('b', 'Maria')]),
    'GET /api/v1/drafts': [draft]
  })
  expect(
    await screen.findByRole('button', { name: /^Marcos, .*Rascunho: Bom dia, Marcos!$/ })
  ).toBeOnTheScreen()
  await act(async () => useTyping.setState({ typing: { a: true } }))
  expect(screen.getByRole('button', { name: /^Marcos, .*Digitando\.\.\.$/ })).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: /^Maria, .*Mensagem de b$/ })).toBeOnTheScreen()
})

test('offers and asks only for what the person may read', async () => {
  const mine = person('a', 'Marcos', { assigned_user_id: 7 })
  const asked = await open({ [ALL]: conversationPage([mine]) }, [
    'conversations:read',
    'conversations:read_assigned'
  ])
  expect(await screen.findByRole('button', { name: /^Marcos/ })).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Tudo' })).toBeSelected()
  expect(screen.getByRole('button', { name: 'Minha caixa de entrada' })).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Não atribuídas' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Nova conversa' })).toBeNull()
  // Only who reads every conversation talks to the assistants.
  expect(asked.map((request) => request.what)).not.toContain('GET /api/v1/ai/threads')
})

test('without permission for any list, asks for nothing and says so', async () => {
  const asked = await open({}, ['viajud:read'])
  expect(screen.getByText('Você não tem acesso às conversas')).toBeOnTheScreen()
  expect(asked.some((request) => request.what.includes('conversations'))).toBe(false)
})

const chooseInMenu = async (button: string, option: string) => {
  await userEvent.press(await screen.findByRole('button', { name: button }))
  const menu = within(await screen.findByTestId('folha'))
  await userEvent.press(menu.getByRole('button', { name: option }))
}

test('the inbox chosen goes in the request, and the same menu takes it off', async () => {
  const asked = await open({ [ALL]: conversationPage([]) })
  await chooseInMenu('Caixa de entrada: Todas', 'E-mail')
  await waitFor(() =>
    expect(asked.filter(({ what }) => what === ALL).at(-1)?.query.filters).toBe(
      '[{"model":"conversations","field":"inbox_id","operator":"equals","value":"3"}]'
    )
  )
  await chooseInMenu('Caixa de entrada: E-mail', 'Todas')
  expect(useListChoice.getState().inbox).toBeNull()
})

test('there is nothing to filter by in a saved view, nor with a single inbox', async () => {
  const filter = () => screen.queryByRole('button', { name: /^Caixa de entrada: / })
  await open({
    [ALL]: conversationPage([]),
    'GET /api/v1/views/shared': [{ id: 4, name: 'Urgentes' }],
    'GET /api/v1/views/4/conversations': conversationPage([])
  })
  await screen.findByRole('button', { name: 'Caixa de entrada: Todas' })
  await userEvent.press(await screen.findByRole('button', { name: 'Visualização: Urgentes' }))
  expect(filter()).toBeNull()
  await userEvent.press(screen.getByRole('button', { name: 'Tudo' }))
  expect(filter()).toBeOnTheScreen()
  queryClient.setQueryData(inboxesQuery.queryKey, [inbox(3, 'E-mail', 'email') as Inbox])
  await waitFor(() => expect(filter()).toBeNull())
})

test('while the server answers, shows what is already known of the inbox', async () => {
  const byEmail = person('b', 'Maria', { inbox_name: 'E-mail', inbox_channel: 'email' })
  await open({
    [ALL]: ({ query }: Asked) =>
      query.filters ? new Promise(() => {}) : conversationPage([person('a', 'Marcos'), byEmail])
  })
  await screen.findByRole('button', { name: /^Marcos/ })
  await chooseInMenu('Caixa de entrada: Todas', 'E-mail')
  expect(screen.queryByRole('button', { name: /^Marcos/ })).toBeNull()
  expect(rowOf('Maria')).toBeOnTheScreen()
  expect(screen.getByRole('progressbar', { name: 'Carregando' })).toBeOnTheScreen()
})

test('the inbox of the last time is said by the button', async () => {
  chooseInbox(3)
  await open({ [ALL]: conversationPage([]) })
  expect(await screen.findByRole('button', { name: 'Caixa de entrada: E-mail' })).toBeOnTheScreen()
})

test('the list that is open shows even when it is past the edge', async () => {
  const { scrollTo } = (ScrollView as unknown as { prototype: ScrollViewInstance }).prototype
  chooseList({ kind: 'view', id: 4 })
  await open({
    'GET /api/v1/views/shared': [{ id: 4, name: 'Urgentes' }],
    'GET /api/v1/views/4/conversations': conversationPage([])
  })
  const chip = await screen.findByRole('button', { name: 'Visualização: Urgentes' })
  const { width } = Dimensions.get('window')
  await fireEvent(chip.parent!, 'layout', {
    nativeEvent: { layout: { x: width, y: 0, width: 100, height: 32 } }
  })
  // With the margin of the page after it.
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 118, animated: false })
})

test('a list filtered by an inbox says that the inboxes could not be read', async () => {
  chooseInbox(3)
  let broken = true
  await open({
    [ALL]: conversationPage([]),
    'GET /api/v1/inboxes': () => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return OFFICE['GET /api/v1/inboxes']
    }
  })
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await userEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByRole('button', { name: 'Caixa de entrada: E-mail' })).toBeOnTheScreen()
})

test('an inbox that no longer exists is not chosen any more', async () => {
  chooseInbox(9)
  await open({ [ALL]: conversationPage([]) })
  await waitFor(() => expect(useListChoice.getState().inbox).toBeNull())
})

test('a list that fails says why, and asks again when the person wants', async () => {
  let broken = true
  await open({
    [ALL]: () => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return conversationPage([person('a', 'Marcos')])
    }
  })
  expect(await screen.findByText('Não foi possível carregar as conversas')).toBeOnTheScreen()
  expect(screen.getByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await userEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByRole('button', { name: /^Marcos/ })).toBeOnTheScreen()
})

test('the views the office shares, when they fail, are asked for again where they would be', async () => {
  let broken = true
  await open({
    [ALL]: conversationPage([]),
    'GET /api/v1/views/shared': () => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return [{ id: 4, name: 'Urgentes' }]
    }
  })
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await userEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  await userEvent.press(await screen.findByRole('button', { name: 'Visualização: Urgentes' }))
  expect(useListChoice.getState().list).toEqual({ kind: 'view', id: 4 })
})

test('an empty list that is filtered leads to every conversation', async () => {
  chooseInbox(3)
  await open({
    [ALL]: ({ query }: Asked) => conversationPage(query.filters ? [] : [person('a', 'Marcos')])
  })
  expect(await screen.findByText('Nenhuma conversa encontrada')).toBeOnTheScreen()
  await userEvent.press(screen.getByRole('button', { name: 'Ver todas as conversas' }))
  expect(await screen.findByRole('button', { name: /^Marcos/ })).toBeOnTheScreen()
})

test('the field over the list opens the search', async () => {
  await open({ [ALL]: conversationPage([]) })
  await userEvent.press(await screen.findByRole('button', { name: 'Pesquisar' }))
  expect(router.navigate).toHaveBeenCalledWith(routes.search())
})

test('the end of the list brings the next conversations', async () => {
  const rows = Array.from({ length: 30 }, (_, index) => person(`c${index}`, `Pessoa ${index}.`))
  await open({
    [ALL]: ({ query }: Asked) => {
      const from = (Number(query.page) - 1) * 25
      return conversationPage(rows.slice(from, from + 25), 30, Number(query.page))
    }
  })
  await screen.findByRole('button', { name: /^Pessoa 0\./ })
  await reachEnd()
  expect(await screen.findByText('Todas as conversas carregadas')).toBeOnTheScreen()
})

test('what could not be brought is asked again only by the person', async () => {
  const rows = Array.from({ length: 30 }, (_, index) => person(`c${index}`, `Pessoa ${index}.`))
  let broken = true
  const asked = await open({
    [ALL]: ({ query }: Asked) => {
      if (query.page === '2' && broken) throw new Refusal(500, 'Algo deu errado')
      return conversationPage(query.page === '2' ? rows.slice(25) : rows.slice(0, 25), 30)
    }
  })
  await screen.findByRole('button', { name: /^Pessoa 0\./ })
  await reachEnd()
  const again = await screen.findByRole('button', { name: 'Carregar mais' })
  await reachEnd()
  expect(asked.filter(({ query }) => query.page === '2')).toHaveLength(1)
  broken = false
  await userEvent.press(again)
  expect(await screen.findByText('Todas as conversas carregadas')).toBeOnTheScreen()
})

test('opens a mention at its message', async () => {
  chooseList({ kind: 'mentioned' })
  await open({
    'GET /api/v1/conversations/mentioned': conversationPage([
      person('a', 'Marcos', { mentioned_message_uuid: 'm1' })
    ])
  })
  await userEvent.press(await screen.findByRole('button', { name: /^Marcos/ }))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'a', mensagem: 'm1' }
  })
})

describe('the menu of a conversation', () => {
  test('only has what the person may do', async () => {
    await open({ [ALL]: conversationPage([person('a', 'Marcos')]) }, [
      'conversations:read',
      'conversations:read_all'
    ])
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    expect(openOptions()).toEqual([
      'Arquivar conversa',
      'Silenciar notificações',
      'Fixar conversa',
      'Marcar como não lida',
      'Adicionar aos favoritos'
    ])
  })

  test('does not offer the marks of a server that has none', async () => {
    await open(
      {
        [ALL]: conversationPage([person('a', 'Marcos')]),
        'GET /api/v1/conversations/marks': () => {
          throw new Refusal(404, 'Conversa não encontrada')
        }
      },
      ['conversations:read', 'conversations:read_all']
    )
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    expect(openOptions()).toEqual(['Fixar conversa', 'Marcar como não lida'])
  })

  test('archives and mutes for the person only', async () => {
    const marks = { conversation_uuid: 'a', favorite: false, archived: false, muted_until: null }
    const answers = [
      { ...marks, muted_until: '9999-01-01T00:00:00Z' },
      { ...marks, archived: true }
    ]
    const asked = await open({
      [ALL]: conversationPage([person('a', 'Marcos'), person('b', 'Maria')]),
      'PUT /api/v1/conversations/a/marks': () => answers.shift()
    })
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    await choose('Silenciar notificações')
    await userEvent.press(await screen.findByRole('button', { name: 'Sempre' }))
    await screen.findByRole('button', { name: /^Marcos.*Notificações silenciadas$/ })
    await holdRow('Marcos')
    await choose('Arquivar conversa')
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Marcos/ })).toBeNull())
    expect(rowOf('Maria')).toBeOnTheScreen()
    expect(asked.filter(({ what }) => what.endsWith('/a/marks')).map(({ body }) => body)).toEqual([
      { mute: 'always' },
      { archived: true }
    ])
    expect(screen.getByRole('button', { name: 'Arquivadas' })).toBeOnTheScreen()
  })

  test('pins at once, and takes it back when the server refuses', async () => {
    let answer = () => {}
    await open({
      [ALL]: conversationPage([person('a', 'Marcos')]),
      'PUT /api/v1/conversations/a/pin': () =>
        new Promise((_, refuse) => {
          answer = () => refuse(new Refusal(400, 'Você só pode fixar até 3 conversas.'))
        })
    })
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    await choose('Fixar conversa')
    expect(await screen.findByRole('button', { name: /Conversa fixada$/ })).toBeOnTheScreen()
    await act(async () => answer())
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Conversa fixada$/ })).toBeNull()
    )
    expect(lastToast()).toBe('Você só pode fixar até 3 conversas.')
  })

  test('says when the office has no tags yet', async () => {
    await open({ [ALL]: conversationPage([person('a', 'Marcos')]), 'GET /api/v1/tags': [] })
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    await choose('Etiquetar conversa')
    expect(await screen.findByText('Nenhuma etiqueta criada')).toBeOnTheScreen()
  })

  test('deletes only after the question', async () => {
    const asked = await open({
      [ALL]: conversationPage([person('a', 'Marcos')]),
      'DELETE /api/v1/conversations/a': true
    })
    const deleted = () => asked.filter((request) => request.what.startsWith('DELETE')).length
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    await choose('Apagar conversa')
    expect(await screen.findByText(/A conversa com Marcos/)).toBeOnTheScreen()
    expect(deleted()).toBe(0)
    await userEvent.press(screen.getByRole('button', { name: 'Apagar conversa' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Marcos/ })).toBeNull())
    expect(deleted()).toBe(1)
  })

  test('without an answer, does not ask again: reads how it is', async () => {
    const asked = await open({
      [ALL]: conversationPage([person('a', 'Marcos')]),
      'PUT /api/v1/conversations/a/mark-unread': () => {
        throw new Dropped()
      }
    })
    await screen.findByRole('button', { name: /^Marcos/ })
    const reads = () => asked.filter((request) => request.what === ALL).length
    const before = reads()
    await holdRow('Marcos')
    await choose('Marcar como não lida')
    await waitFor(() => expect(reads()).toBeGreaterThan(before))
    expect(asked.filter((request) => request.what.endsWith('mark-unread'))).toHaveLength(1)
    expect(lastToast()).toBe('Sem resposta do VJud. Confira a sua conexão.')
  })
})

describe('several conversations at once', () => {
  const rows = [
    person('a', 'Marcos'),
    person('b', 'Maria', { tags: ['acordo'] }),
    person('c', 'João')
  ]

  const select = async () => {
    await screen.findByRole('button', { name: /^Marcos/ })
    await holdRow('Marcos')
    await choose('Selecionar conversa')
    await userEvent.press(await screen.findByRole('checkbox', { name: /^Maria/ }))
  }

  test('a touch marks instead of opening, and only what is marked changes', async () => {
    const asked = await open({
      [ALL]: conversationPage(rows),
      'GET /api/v1/tags': [{ id: 1, name: 'urgente' }],
      'POST /api/v1/conversations/a/tags': true,
      'POST /api/v1/conversations/b/tags': true
    })
    await select()
    expect(screen.getAllByText('2 selecionadas')[0]).toBeOnTheScreen()
    expect(router.navigate).not.toHaveBeenCalled()
    await userEvent.press(screen.getByRole('button', { name: 'Adicionar etiquetas' }))
    await userEvent.press(await screen.findByRole('checkbox', { name: 'urgente' }))
    await userEvent.press(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(lastToast()).toBe('Conversas atualizadas'))
    expect(
      asked
        .filter((request) => request.what.startsWith('POST'))
        .map(({ what, body }) => [what, body])
    ).toEqual([
      ['POST /api/v1/conversations/a/tags', { action: 'add_tags', tags: ['urgente'] }],
      ['POST /api/v1/conversations/b/tags', { action: 'add_tags', tags: ['urgente'] }]
    ])
    expect(screen.queryByText('2 selecionadas')).toBeNull()
  })

  test('cannot be given up while the conversations are being changed, because the change goes on', async () => {
    let answer = (_: unknown) => {}
    await open({
      [ALL]: conversationPage(rows),
      'GET /api/v1/tags': [{ id: 1, name: 'urgente' }],
      'POST /api/v1/conversations/a/tags': () => new Promise((resolve) => (answer = resolve)),
      'POST /api/v1/conversations/b/tags': true
    })
    await select()
    await userEvent.press(screen.getByRole('button', { name: 'Adicionar etiquetas' }))
    await userEvent.press(await screen.findByRole('checkbox', { name: 'urgente' }))
    await userEvent.press(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled())
    await act(async () => answer(true))
    await waitFor(() => expect(lastToast()).toBe('Conversas atualizadas'))
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  test('says when some could not be changed', async () => {
    await open({
      [ALL]: conversationPage(rows),
      'POST /api/v1/conversations/a/tags': true,
      'POST /api/v1/conversations/b/tags': () => {
        throw new Refusal(403, 'Permissão negada')
      },
      'GET /api/v1/tags': [{ id: 1, name: 'urgente' }]
    })
    await select()
    await userEvent.press(screen.getByRole('button', { name: 'Adicionar etiquetas' }))
    await userEvent.press(await screen.findByRole('checkbox', { name: 'urgente' }))
    await userEvent.press(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(lastToast()).toBe('Não foi possível atualizar algumas conversas'))
  })

  test('the lists to choose from do not say that nobody takes care of them', async () => {
    await open({
      [ALL]: conversationPage(rows),
      'GET /api/v1/agents/compact': [{ ...rafael, enabled: true }]
    })
    await select()
    for (const name of ['Atribuir agente', 'Atribuir equipe']) {
      await userEvent.press(screen.getByRole('button', { name }))
      expect(await screen.findByRole('button', { name: 'Nenhum' })).not.toBeSelected()
      await userEvent.press(screen.getByRole('button', { name: 'Fechar' }))
    }
  })

  test('begins with nothing marked by the menu of the screen, marks everything and leaves', async () => {
    await open({ [ALL]: conversationPage(rows) })
    await screen.findByRole('button', { name: /^Marcos/ })
    await choose('Mais ações')
    await choose('Selecionar conversas')
    expect(screen.getAllByRole('checkbox', { checked: false })).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Atribuir agente' })).toBeDisabled()
    await choose('Selecionar todas as conversas')
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(3)
    await choose('Limpar seleção')
    expect(screen.getAllByRole('checkbox', { checked: false })).toHaveLength(3)
    await choose('Cancelar')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(rowOf('Marcos')).toBeOnTheScreen()
  })

  test('another list forgets what was marked', async () => {
    await open({
      [ALL]: conversationPage(rows),
      'GET /api/v1/conversations/mentioned': conversationPage([])
    })
    await select()
    await act(async () => chooseList({ kind: 'mentioned' }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByText('2 selecionadas')).toBeNull()
  })
})

describe('the menu of the screen', () => {
  const view = { id: 4, name: 'Urgentes', visibility: 'user', filters: [] }
  const inView = {
    [ALL]: conversationPage([]),
    'GET /api/v1/views/me': [view],
    'GET /api/v1/views/4/conversations': conversationPage([])
  }

  test('is not there for who has nothing in it', async () => {
    await open({ [ALL]: conversationPage([]) }, ['conversations:read', 'conversations:read_all'])
    await screen.findByText('Nenhuma conversa encontrada')
    expect(screen.queryByRole('button', { name: 'Mais ações' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova visualização' })).toBeNull()
  })

  test("changes the person's own view, or deletes it after the question", async () => {
    chooseList({ kind: 'view', id: 4 })
    const asked = await open({ ...inView, 'DELETE /api/v1/views/me/4': true }, [
      'conversations:read',
      'conversations:read_all',
      'view:manage'
    ])
    expect(await screen.findByRole('button', { name: 'Visualização: Urgentes' })).toBeSelected()
    await choose('Mais ações')
    expect(openOptions()).toEqual([
      'Nova visualização',
      'Editar visualização',
      'Apagar visualização'
    ])
    await choose('Editar visualização')
    expect(router.navigate).toHaveBeenCalledWith(routes.view(4))

    const deleted = () => asked.filter(({ what }) => what.startsWith('DELETE')).length
    await choose('Mais ações')
    await choose('Apagar visualização')
    expect(await screen.findByText(/a visualização/)).toBeOnTheScreen()
    expect(deleted()).toBe(0)
    await choose('Excluir')
    await waitFor(() => expect(deleted()).toBe(1))
    await waitFor(() => expect(useListChoice.getState().list).toBeNull())
  })
})
