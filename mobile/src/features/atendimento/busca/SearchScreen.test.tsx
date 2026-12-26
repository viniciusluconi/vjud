import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type {
  ContactSearchResult,
  ConversationListItem,
  ConversationResult,
  MessageResult
} from '@/api/types/atendimento'
import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { conversationPage, conversationRow } from '../../../../testes/conversas'
import { answer } from '../../../../testes/juno'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { listKey, type ListData } from '../lista/listData'
import { useRecents } from './recents'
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
  status: 'received',
  provider_status: '',
  contact_last_seen_at: null,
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

/** What the rows show besides what was found. */
const OFFICE = {
  'GET /api/v1/drafts': [],
  'GET /api/v1/settings/general': {},
  'GET /api/v1/teams/compact': [{ id: 9, name: 'Cível', emoji: null }]
}

async function open(
  permissions: string[],
  routesOf: Parameters<typeof serve>[0] = {},
  { typed, loaded = [] }: { typed?: string; loaded?: ConversationListItem[] } = {}
) {
  signInAs(permissions)
  openWith(typed ? { termo: typed } : {})
  const asked = serve({ ...OFFICE, ...routesOf })
  if (loaded.length)
    queryClient.setQueryData<ListData>(listKey({ list: { kind: 'all' }, inbox: null }), {
      pages: [conversationPage(loaded)],
      pageParams: [1]
    })
  await renderUi(<SearchScreen />)
  return {
    asked,
    /** Which searches the server was asked for. */
    searches: () => new Set(asked.map(({ what }) => what).filter((what) => /search/.test(what)))
  }
}

const type = (text: string) => userEvent.type(screen.getByLabelText('Pesquisar'), text)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
/** Opens the filters and changes some, each by its line and what is chosen there. */
async function changeFilters(changes: Record<string, string>) {
  await userEvent.press(button('Filtros'))
  for (const [line, option] of Object.entries(changes)) {
    // A line waits for its list to be read.
    await waitFor(() => expect(button(line)).toBeEnabled())
    await userEvent.press(button(line))
    await userEvent.press(await screen.findByRole('button', { name: option }))
    await waitFor(() => expect(button(line)).toHaveAccessibilityValue({ text: option }))
  }
  await userEvent.press(button('Aplicar'))
}
/** The titles of the kinds of result that are on the screen. */
const titles = () => screen.queryAllByRole('header').map(({ children }) => children.join(''))
const reachEnd = () =>
  fireEvent(screen.container.queryAll((item) => 'onEndReached' in item.props)[0]!, 'endReached')

const listed = (uuid: string, name: string, change: Partial<ConversationListItem> = {}) => {
  const row = conversationRow(uuid, change)
  return { ...row, contact: { ...row.contact, first_name: name, last_name: '' } }
}

beforeEach(() => useRecents.setState({ uuids: [] }))

describe('before three characters', () => {
  test('asks for no search, and says what is missing', async () => {
    const { searches } = await open(EVERYTHING)
    expect(screen.getByText(/^Pesquise pelo nome/)).toBeOnTheScreen()
    await type('ab')
    expect(screen.getByText('Insira pelo menos 3 caracteres para pesquisar.')).toBeOnTheScreen()
    expect(searches()).toEqual(new Set())
  })

  test('looks at what the lists already have, by name and without accents', async () => {
    const { searches } = await open(
      EVERYTHING,
      {},
      {
        loaded: [listed('a', 'João'), listed('b', 'Maria')]
      }
    )
    // Without a term there is nothing to find.
    expect(screen.queryByRole('button', { name: /^João/ })).toBeNull()
    await type('jo')
    expect(button(/^João/)).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: /^Maria/ })).toBeNull()
    expect(screen.getByText('Digite 3 letras ou mais para pesquisar em tudo.')).toBeOnTheScreen()
    expect(searches()).toEqual(new Set())
    await userEvent.press(button(/^João/))
    expect(router.navigate).toHaveBeenCalledWith(routes.conversation('a'))
  })
})

describe('the conversations opened last', () => {
  test('are offered before anything is typed, and only leave after the question', async () => {
    useRecents.setState({ uuids: ['b', 'a'] })
    await open(EVERYTHING, {}, { loaded: [listed('a', 'João'), listed('b', 'Maria')] })
    expect(titles()).toEqual(['Conversas recentes'])
    await userEvent.press(button('João'))
    expect(router.navigate).toHaveBeenCalledWith(routes.conversation('a'))

    await userEvent.press(button('Limpar tudo'))
    expect(await screen.findByText(/Nenhuma conversa é apagada/)).toBeOnTheScreen()
    expect(useRecents.getState().uuids).toEqual(['b', 'a'])
    await userEvent.press(button('Limpar'))
    await waitFor(() => expect(screen.queryByText('Conversas recentes')).toBeNull())
    expect(useRecents.getState().uuids).toEqual([])
  })

  test('one that is not in the lists is read, and one that no longer exists is forgotten', async () => {
    useRecents.setState({ uuids: ['apagada', 'a'] })
    await open(EVERYTHING, { 'GET /api/v1/conversations/a': listed('a', 'João') })
    expect(await screen.findByRole('button', { name: 'João' })).toBeOnTheScreen()
    await waitFor(() => expect(useRecents.getState().uuids).toEqual(['a']))
  })

  test('give their place to the results', async () => {
    useRecents.setState({ uuids: ['a'] })
    await open(EVERYTHING, {}, { loaded: [listed('a', 'João')] })
    await type('xy')
    expect(screen.queryByText('Conversas recentes')).toBeNull()
  })
})

test('shows only the kinds with something, and opens a message at its place', async () => {
  await open(
    EVERYTHING,
    { [CONVERSATIONS]: page([]), [MESSAGES]: page([message]), [CONTACTS]: [] },
    { typed: 'acordo' }
  )
  expect(await screen.findByRole('button', { name: 'Mensagens, 1' })).not.toBeSelected()
  await waitFor(() => expect(titles()).toEqual(['Mensagens']))
  for (const kind of [/^Conversas/, /^Contatos/])
    expect(screen.queryByRole('button', { name: kind })).toBeNull()
  await userEvent.press(button(/Quer fazer o acordo/))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'conversa-105', mensagem: 'mensagem-1' }
  })
})

test('a contact opens its own screen', async () => {
  await open(['contacts:read'], { [CONTACTS]: [person] }, { typed: 'marcos' })
  await userEvent.press(
    await screen.findByRole('button', {
      name: 'Marcos Antunes, +55 11 90000 0101, marcos@exemplo.invalid'
    })
  )
  expect(router.navigate).toHaveBeenCalledWith(routes.contact(6))
})

describe('a whole phone number', () => {
  const WRITER = [...EVERYTHING, 'conversations:write', 'contacts:write']
  const PEOPLE = 'GET /api/v1/whatsapp/contacts'
  const LOOKUP = 'POST /api/v1/whatsapp/linked-device/1/lookup'
  const TYPED = '(11) 98888-7777'
  const inbox = (id: number, name: string) => ({ id, name, channel: 'whatsapp', enabled: true })
  const nothing = { [CONVERSATIONS]: page([]), [MESSAGES]: page([]), [CONTACTS]: [] }
  const linked = {
    ...nothing,
    'GET /api/v1/inboxes': [inbox(1, 'Escritório')],
    'GET /api/v1/whatsapp/linked-device/1/ready': { ready: true, allowed: true },
    [PEOPLE]: { results: [], has_more: false }
  }

  test('that is nobody’s can be written to from there', async () => {
    const { asked } = await open(
      WRITER,
      { ...linked, [LOOKUP]: { phone_number: '5511988887777', contact: null } },
      { typed: TYPED }
    )
    const row = await screen.findByRole('button', { name: /^\+55 11 98888 7777/ })
    expect(titles()).toEqual(['Não está nos contatos'])
    // There is somebody to write to: the search did find something.
    expect(screen.queryByText(/^Nenhum resultado/)).toBeNull()
    expect(asked.find(({ what }) => what === PEOPLE)?.query).toEqual({
      query: '+5511988887777',
      page: '1',
      page_size: '5'
    })
    await userEvent.press(row)
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith(routes.newChat()))
  })

  test('shows the contacts who have it, and opens the conversation there already is', async () => {
    await open(
      WRITER,
      {
        ...linked,
        'GET /api/v1/inboxes': [inbox(1, 'Escritório'), inbox(2, 'Plantão')],
        'GET /api/v1/whatsapp/linked-device/2/ready': { ready: true, allowed: true },
        [PEOPLE]: { results: [person], has_more: false },
        'GET /api/v1/whatsapp/contacts/6/open-conversation': { exists: true, uuid: 'antiga' }
      },
      { typed: TYPED }
    )
    // With more than one phone, says which one it would leave from.
    expect(await screen.findByText('+55 11 90000 0101 · Enviar por Escritório')).toBeOnTheScreen()
    expect(titles()).toEqual(['Contatos no WhatsApp'])
    await userEvent.press(button(/^Marcos Antunes/))
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith(routes.conversation('antiga')))
  })

  test('is only a text to look for without a linked phone, or for who may not write', async () => {
    const { asked } = await open(
      WRITER,
      {
        ...linked,
        'GET /api/v1/whatsapp/linked-device/1/ready': { ready: false, code: 'unlinked' }
      },
      { typed: TYPED }
    )
    expect(await screen.findByText(/^Nenhum resultado/)).toBeOnTheScreen()
    expect(asked.map(({ what }) => what)).not.toContain(PEOPLE)
    await screen.unmount()

    const other = await open(EVERYTHING, linked, { typed: TYPED })
    expect(await screen.findByText(/^Nenhum resultado/)).toBeOnTheScreen()
    expect(other.asked.map(({ what }) => what)).not.toContain(PEOPLE)
  })
})

test('what was answered on the office’s own phone does not go by the name of the system', async () => {
  const answered = {
    ...message,
    type: 'outgoing' as const,
    sender: { first_name: 'System', last_name: '' }
  }
  await open(['messages:read'], { [MESSAGES]: page([answered]) }, { typed: 'acordo' })
  expect(
    await screen.findByRole('button', { name: /WhatsApp Business: Quer fazer o acordo$/ })
  ).toBeOnTheScreen()
})

test('a message says how far it got, without the marks, and the term is found whatever its accents', async () => {
  const answered: MessageResult = {
    ...message,
    type: 'outgoing',
    status: 'sent',
    provider_status: 'read',
    snippet: '*Aviso*:\nainda não recebi a _intimação_',
    sender: { first_name: 'Rafael', last_name: 'Moreira' }
  }
  await open(['messages:read'], { [MESSAGES]: page([answered]) }, { typed: 'nao' })
  expect(
    await screen.findByRole('button', {
      name: 'Marcos Antunes, 02/12/2026, Lida, Rafael Moreira: Aviso: ainda não recebi a intimação'
    })
  ).toBeOnTheScreen()
  expect(screen.getByText('não')).toBeOnTheScreen()
})

test('one kind that fails does not take the others with it', async () => {
  let broken = true
  await open(
    EVERYTHING,
    {
      [CONVERSATIONS]: () => {
        if (broken) throw new Refusal(500, 'Algo deu errado')
        return page([conversation('105')])
      },
      [MESSAGES]: page([message]),
      [CONTACTS]: [person]
    },
    { typed: 'marcos' }
  )
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  await waitFor(() => expect(titles()).toEqual(['Conversas', 'Contatos', 'Mensagens']))
  expect(button(/^Marcos Antunes, \+55 11 90000 0101/)).toBeOnTheScreen()
  expect(button(/Quer fazer o acordo/)).toBeOnTheScreen()
  broken = false
  await userEvent.press(button('Tentar novamente'))
  expect(await screen.findByRole('button', { name: /Segue o acordo/ })).toBeOnTheScreen()
  expect(screen.queryByText('Algo deu errado')).toBeNull()
})

test('when nothing can be read it is said once, and what the lists have still shows', async () => {
  const failing = () => {
    throw new Refusal(500, 'Algo deu errado')
  }
  const broken = { [CONVERSATIONS]: failing, [MESSAGES]: failing, [CONTACTS]: failing }
  await open(EVERYTHING, broken, { typed: 'joao', loaded: [listed('a', 'João')] })
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  expect(button(/^João/)).toBeOnTheScreen()
  await screen.unmount()

  await open(EVERYTHING, broken, { typed: 'joao' })
  expect(await screen.findByText('Não foi possível carregar')).toBeOnTheScreen()
  expect(screen.getByText('Algo deu errado')).toBeOnTheScreen()
})

test('without a connection says that the results are only what was loaded', async () => {
  useNetwork.setState({ online: false })
  const dropping = () => {
    throw new Dropped()
  }
  await open(
    EVERYTHING,
    { [CONVERSATIONS]: dropping, [MESSAGES]: page([message]), [CONTACTS]: dropping },
    { typed: 'joao', loaded: [listed('a', 'João')] }
  )
  expect(
    await screen.findByText('Sem conexão, só aparece o que já foi carregado.')
  ).toBeOnTheScreen()
  expect(button(/^João/)).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  await act(async () => useNetwork.setState({ online: true }))
  expect(screen.getAllByRole('button', { name: 'Tentar novamente' })).toHaveLength(2)
})

test('what the person may not read is not asked nor shown', async () => {
  const { searches } = await open(
    ['conversations:read'],
    { [CONVERSATIONS]: page([conversation('105')]) },
    { typed: 'marcos' }
  )
  expect(await screen.findByRole('button', { name: /^Marcos Antunes/ })).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: /^Contatos/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Mensagens/ })).toBeNull()
  expect(searches()).toEqual(new Set([CONVERSATIONS]))
})

test('who may read the lists and not search in the server finds what the lists have', async () => {
  const { searches } = await open(
    ['conversations:read_assigned'],
    {},
    { typed: 'joao', loaded: [listed('a', 'João'), listed('b', 'Maria')] }
  )
  expect(button(/^João/)).toBeOnTheScreen()
  await type(' x')
  expect(await screen.findByText('Nenhum resultado para “joao x”')).toBeOnTheScreen()
  expect(searches()).toEqual(new Set())
})

test('a result says in words what its drawings mean, and why it was found', async () => {
  const found = { ...conversation('105'), assigned_team_id: 9 }
  await open(['conversations:read'], { [CONVERSATIONS]: page([found]) }, { typed: '105' })
  expect(
    await screen.findByRole('button', {
      name: 'Marcos Antunes, 02/12/2026, #105, Segue o acordo, Etiqueta: acordo, Equipe: Cível'
    })
  ).toBeOnTheScreen()
  await screen.unmount()

  await open(
    ['messages:read'],
    { [MESSAGES]: page([{ ...message, private: true }]) },
    {
      typed: 'acordo'
    }
  )
  expect(
    await screen.findByRole('button', {
      name: 'Marcos Antunes, 02/12/2026, Nota privada, Quer fazer o acordo'
    })
  ).toBeOnTheScreen()
})

test('each conversation is there once, with what the list knows of it', async () => {
  const row = listed('conversa-105', 'Marcos', {
    reference_number: '105',
    last_message: 'Boa tarde',
    unread_message_count: 2,
    pinned: true
  })
  await open(
    EVERYTHING,
    { [CONVERSATIONS]: page([conversation('105')]) },
    {
      typed: '105',
      loaded: [row]
    }
  )
  expect(await screen.findByRole('button', { name: 'Conversas, 1' })).toBeOnTheScreen()
  expect(screen.getAllByRole('button', { name: /^Marcos/ })).toHaveLength(1)
  expect(button(/2 mensagens não lidas, #105, Boa tarde, Conversa fixada$/)).toBeOnTheScreen()
})

test('a kind with others after it only begins, and its touch shows it whole', async () => {
  const many = Array.from({ length: 7 }, (_, index) => conversation(`10${index}`))
  await open(
    EVERYTHING,
    { [CONVERSATIONS]: page(many), [MESSAGES]: page([message]), [CONTACTS]: [person] },
    { typed: 'marcos' }
  )
  const rows = () => screen.getAllByRole('button', { name: /Segue o acordo/ })
  await waitFor(() => expect(titles()).toEqual(['Conversas', 'Contatos', 'Mensagens']))
  expect(rows()).toHaveLength(5)
  expect(screen.queryByRole('button', { name: 'Mostrar mais: Contatos' })).toBeNull()

  await userEvent.press(button('Mostrar mais: Conversas'))
  expect(rows()).toHaveLength(7)
  expect(button('Conversas, 7')).toBeSelected()
  expect(titles()).toEqual([])
  expect(screen.queryByRole('button', { name: /Quer fazer o acordo/ })).toBeNull()

  await userEvent.press(button('Conversas, 7'))
  expect(titles()).toEqual(['Conversas', 'Contatos', 'Mensagens'])
})

test('the end of the list brings the next results, with the count open until the last', async () => {
  await open(
    ['conversations:read'],
    {
      [CONVERSATIONS]: ({ query }: Asked) =>
        query.cursor === 'seguinte'
          ? page([conversation('100')])
          : page([conversation('105')], 'seguinte')
    },
    { typed: 'marcos' }
  )
  expect(await screen.findByRole('button', { name: 'Conversas, 1+' })).toBeOnTheScreen()
  await reachEnd()
  expect(await screen.findByRole('button', { name: 'Conversas, 2' })).toBeOnTheScreen()
  expect(screen.getAllByRole('button', { name: /Segue o acordo/ })).toHaveLength(2)
})

test('with as many contacts as the server gives, says that there may be others', async () => {
  const people = Array.from({ length: 15 }, (_, index) => ({ ...person, id: index + 1 }))
  const { asked } = await open(
    ['contacts:read'],
    { [CONTACTS]: ({ query }: Asked) => (query.query === 'marcos' ? people : people.slice(1)) },
    { typed: 'marcos' }
  )
  const contactsAsked = () => asked.filter(({ what }) => what === CONTACTS).length
  expect(await screen.findByRole('button', { name: 'Contatos, 15+' })).toBeOnTheScreen()
  expect(screen.getByText(/^A pesquisa mostra até 15 contatos/)).toBeOnTheScreen()
  await reachEnd()
  expect(contactsAsked()).toBe(1)

  await type(' antunes')
  expect(await screen.findByRole('button', { name: 'Contatos, 14' })).toBeOnTheScreen()
  expect(screen.queryByText(/^A pesquisa mostra/)).toBeNull()
})

describe('the filters', () => {
  const CHOICES = {
    'GET /api/v1/inboxes': [{ id: 3, name: 'E-mail', channel: 'email', enabled: true }],
    'GET /api/v1/agents/compact': [],
    'GET /api/v1/priorities': [],
    'GET /api/v1/tags': [{ id: 2, name: 'acordo' }]
  }

  test('that leave nothing are still on the screen, and contacts do not take their place', async () => {
    const unfiltered =
      <T,>(result: T) =>
      ({ query }: Asked) =>
        page(query.filters ? [] : [result])
    await open(
      EVERYTHING,
      {
        ...CHOICES,
        [CONVERSATIONS]: unfiltered(conversation('105')),
        [MESSAGES]: unfiltered(message),
        [CONTACTS]: [person]
      },
      { typed: 'marcos' }
    )
    await screen.findByRole('button', { name: /Segue o acordo/ })
    await changeFilters({ 'Caixa de entrada': 'E-mail' })
    expect(await screen.findByText('Nenhum resultado para “marcos”')).toBeOnTheScreen()
    expect(button('Filtros, 1')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: /^Marcos Antunes/ })).toBeNull()
    await userEvent.press(button('Remover E-mail'))
    expect(await screen.findByRole('button', { name: /Segue o acordo/ })).toBeOnTheScreen()
    expect(titles()).toEqual(['Conversas', 'Contatos', 'Mensagens'])
  })

  test('what was found without them does not pass for what they find, while the server is asked', async () => {
    let answer = (_: unknown) => {}
    await open(
      EVERYTHING,
      {
        ...CHOICES,
        [CONVERSATIONS]: page([]),
        [MESSAGES]: ({ query }: Asked) =>
          query.filters ? new Promise((resolve) => (answer = resolve)) : page([message]),
        [CONTACTS]: []
      },
      { typed: 'acordo' }
    )
    await screen.findByRole('button', { name: /Quer fazer o/ })
    await changeFilters({ 'Caixa de entrada': 'E-mail' })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Quer fazer o/ })).toBeNull())
    await act(async () => answer(page([message])))
    expect(await screen.findByRole('button', { name: /Quer fazer o/ })).toBeOnTheScreen()
  })

  test('are the same for what the lists have, and so is the order', async () => {
    const loaded = [
      listed('a', 'João', { inbox_name: 'E-mail', inbox_channel: 'email' }),
      listed('b', 'Joana', { last_message_at: '2026-12-21T12:00:00Z' }),
      listed('c', 'Joaquim', { last_message_at: '2026-12-20T12:00:00Z' })
    ]
    const { asked } = await open(
      ['conversations:read', 'conversations:read_all'],
      {
        ...CHOICES,
        'GET /api/v1/inboxes': [
          ...CHOICES['GET /api/v1/inboxes'],
          { id: 1, name: 'WhatsApp do escritório', channel: 'whatsapp', enabled: true }
        ],
        [CONVERSATIONS]: page([])
      },
      { typed: 'joa', loaded }
    )
    const names = () =>
      screen
        .getAllByRole('button', { name: /^Jo[^,]+, / })
        .map(({ props }) => props.accessibilityLabel.split(',')[0])
    expect(names()).toEqual(['João', 'Joana', 'Joaquim'])
    await changeFilters({
      'Ordenar por': 'Atividade mais antiga',
      'Caixa de entrada': 'WhatsApp do escritório'
    })
    await waitFor(() => expect(names()).toEqual(['Joaquim', 'Joana']))
    expect(button('Filtros, 2')).toBeOnTheScreen()
    await waitFor(() =>
      expect(asked.filter(({ what }) => what === CONVERSATIONS).at(-1)?.query).toMatchObject({
        query: 'joa',
        sort: 'oldest',
        filters: '[{"model":"conversations","field":"inbox_id","operator":"equals","value":"1"}]'
      })
    )
    await userEvent.press(button('Remover Atividade mais antiga'))
    await waitFor(() => expect(names()).toEqual(['Joana', 'Joaquim']))
  })

  test('only offer the orders the server has for messages', async () => {
    await open(['messages:read'], { ...CHOICES, [MESSAGES]: page([]) }, { typed: 'acordo' })
    await userEvent.press(button('Filtros'))
    await userEvent.press(await screen.findByRole('button', { name: 'Ordenar por' }))
    expect(await screen.findByRole('button', { name: 'Atividade mais antiga' })).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Início mais antigo' })).toBeNull()
  })

  test('say which list could not be read, and ask for it again', async () => {
    let broken = true
    const failing = (list: unknown) => () => {
      if (broken) throw new Refusal(500, 'Algo deu errado')
      return list
    }
    await open(
      EVERYTHING,
      {
        ...CHOICES,
        'GET /api/v1/inboxes': failing(CHOICES['GET /api/v1/inboxes']),
        'GET /api/v1/tags': failing(CHOICES['GET /api/v1/tags']),
        [CONVERSATIONS]: page([conversation('105')]),
        [MESSAGES]: page([]),
        [CONTACTS]: []
      },
      { typed: 'marcos' }
    )
    await userEvent.press(await screen.findByRole('button', { name: 'Filtros' }))
    await waitFor(() => expect(screen.getAllByText('Algo deu errado')).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'Caixa de entrada' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Etiquetas' })).toBeNull()
    expect(button('Equipe')).toBeEnabled()

    broken = false
    for (const retry of screen.getAllByRole('button', { name: 'Tentar novamente' }))
      await userEvent.press(retry)
    await waitFor(() => expect(button('Etiquetas')).toBeEnabled())
    await userEvent.press(button('Etiquetas'))
    expect(await screen.findByRole('checkbox', { name: 'acordo' })).toBeOnTheScreen()
    expect(screen.queryByText('Algo deu errado')).toBeNull()
  })
})

test('without permission for any of them, says so', async () => {
  const { asked } = await open(['viajud:read'], {}, { typed: 'marcos' })
  expect(screen.getByText('Permissão negada')).toBeOnTheScreen()
  expect(asked).toEqual([])
})

describe('the conversation with Juno', () => {
  const found = () => screen.queryByRole('button', { name: /^Juno, / })
  const answers = {
    'GET /api/v1/juno/messages': {
      messages: [answer(4, { html: '<p>O prazo da apelação vence amanhã</p>' })],
      has_more: false
    },
    'GET /api/v1/inboxes': [{ id: 3, name: 'E-mail', channel: 'email', enabled: true }],
    'GET /api/v1/agents/compact': [],
    'GET /api/v1/priorities': [],
    'GET /api/v1/tags': [],
    [CONVERSATIONS]: page([]),
    [MESSAGES]: page([]),
    [CONTACTS]: []
  }

  test('is found by its name, already at the first letters', async () => {
    await open(EVERYTHING, answers)
    expect(found()).toBeNull()
    await type('ju')
    await waitFor(() => expect(found()).toBeOnTheScreen())
    await userEvent.press(found()!)
    expect(router.navigate).toHaveBeenLastCalledWith(routes.junoChat())
  })

  test('is not found by what was said in it', async () => {
    await open(EVERYTHING, answers, { typed: 'apelação' })
    expect(await screen.findByText('Nenhum resultado para “apelação”')).toBeOnTheScreen()
    expect(found()).toBeNull()
  })

  test('is not there with a filter on, as none is about it', async () => {
    await open(EVERYTHING, answers, { typed: 'juno' })
    await waitFor(() => expect(found()).toBeOnTheScreen())
    await changeFilters({ 'Caixa de entrada': 'E-mail' })
    expect(await screen.findByText('Nenhum resultado para “juno”')).toBeOnTheScreen()
    expect(found()).toBeNull()
  })
})
