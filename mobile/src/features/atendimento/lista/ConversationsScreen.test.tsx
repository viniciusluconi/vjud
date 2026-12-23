import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'
import { Dimensions, ScrollView, type ScrollViewInstance } from 'react-native'

import type { ConversationListItem } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { conversationPage, conversationRow } from '../../../../testes/conversas'
import { openOptions, renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { ConversationsScreen } from './ConversationsScreen'
import { chooseInbox, chooseList, useListChoice } from './lists'
import { useTyping } from './live'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/avisos/Bell', () => ({ Bell: () => null }))

const ALL = 'GET /api/v1/conversations/all'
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

test('leaves out the subject where the office chose not to show it', async () => {
  await open({
    [ALL]: conversationPage([person('a', 'Marcos', { subject: 'Entrada do acordo' })]),
    'GET /api/v1/settings/general': { 'app.show_conversation_subject': false }
  })
  await screen.findByRole('button', { name: /^Marcos/ })
  await waitFor(() => expect(screen.queryByText('Entrada do acordo')).toBeNull())
  expect(rowOf('Marcos')).not.toHaveAccessibleName(/Entrada do acordo/)
})

test("an assistant's row says who wrote last, and tells to touch instead of clicking", async () => {
  const thread = (id: number, name: string, author: 'ai' | 'agent', content: string) => ({
    assistant_id: id,
    name,
    avatar_url: null,
    unread: 0,
    pending: 0,
    last_read_id: 0,
    last: { author, content, created_at: '2026-12-22T12:00:00Z', meta: {} }
  })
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

test('asks only for a list the person may read', async () => {
  const mine = person('a', 'Marcos', { assigned_user_id: 7 })
  const asked = await open({ 'GET /api/v1/conversations/assigned': conversationPage([mine]) }, [
    'conversations:read',
    'conversations:read_assigned'
  ])
  expect(await screen.findByRole('button', { name: /^Marcos/ })).toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Minha caixa de entrada' })).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Nova conversa' })).toBeNull()
  const paths = asked.map((request) => request.what)
  expect(paths).not.toContain(ALL)
  expect(paths).not.toContain('GET /api/v1/ai/threads')
})

test('without permission for any list, asks for nothing and says so', async () => {
  const asked = await open({}, ['viajud:read'])
  expect(screen.getByText('Você não tem acesso às conversas')).toBeOnTheScreen()
  expect(asked.some((request) => request.what.includes('conversations'))).toBe(false)
})

test('the inbox chosen goes in the request, and its touch again takes it off', async () => {
  const asked = await open({ [ALL]: conversationPage([]) })
  await userEvent.press(await screen.findByRole('button', { name: 'E-mail' }))
  await waitFor(() =>
    expect(asked.filter(({ what }) => what === ALL).at(-1)?.query.filters).toBe(
      '[{"model":"conversations","field":"inbox_id","operator":"equals","value":"3"}]'
    )
  )
  await userEvent.press(screen.getByRole('button', { name: 'E-mail' }))
  expect(useListChoice.getState().inbox).toBeNull()
})

test('while the server answers, shows what is already known of the inbox', async () => {
  const byEmail = person('b', 'Maria', { inbox_name: 'E-mail', inbox_channel: 'email' })
  await open({
    [ALL]: ({ query }: Asked) =>
      query.filters ? new Promise(() => {}) : conversationPage([person('a', 'Marcos'), byEmail])
  })
  await screen.findByRole('button', { name: /^Marcos/ })
  await userEvent.press(screen.getByRole('button', { name: 'E-mail' }))
  expect(screen.queryByRole('button', { name: /^Marcos/ })).toBeNull()
  expect(rowOf('Maria')).toBeOnTheScreen()
  expect(screen.getByText('Carregando')).toBeOnTheScreen()
})

test('the inbox of the last time shows even when it is past the edge', async () => {
  const { scrollTo } = (ScrollView as unknown as { prototype: ScrollViewInstance }).prototype
  chooseInbox(3)
  await open({ [ALL]: conversationPage([]) })
  const chip = await screen.findByRole('button', { name: 'E-mail' })
  const place = (x: number) =>
    fireEvent(chip.parent!, 'layout', {
      nativeEvent: { layout: { x, y: 0, width: 100, height: 36 } }
    })
  await place(200)
  expect(scrollTo).not.toHaveBeenCalled()
  const { width } = Dimensions.get('window')
  await place(width)
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 112 })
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
  expect(await screen.findByRole('button', { name: 'E-mail' })).toBeSelected()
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
  await userEvent.press(await screen.findByRole('button', { name: 'Conversas' }))
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await userEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  await userEvent.press(await screen.findByRole('button', { name: 'Urgentes' }))
  expect(useListChoice.getState().list).toEqual({ kind: 'view', id: 4 })
})

test('the search looks at what is loaded, and takes the term to the full search', async () => {
  await open({ [ALL]: conversationPage([person('a', 'João'), person('b', 'Maria')]) })
  await screen.findByRole('button', { name: /^João/ })
  await userEvent.type(screen.getByLabelText('Pesquisar conversas'), 'joa')
  expect(screen.queryByRole('button', { name: /^Maria/ })).toBeNull()
  expect(rowOf('João')).toBeOnTheScreen()
  await userEvent.press(screen.getByRole('button', { name: /Pesquisar em todas/ }))
  expect(router.navigate).toHaveBeenCalledWith({ pathname: '/busca', params: { termo: 'joa' } })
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
    expect(openOptions()).toEqual(['Fixar conversa', 'Marcar como não lida'])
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
    expect(lastToast()).toBe('Sem resposta do Vjud. Confira a sua conexão.')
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
    expect(screen.getByText('2 selecionadas')).toBeOnTheScreen()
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

  test('a search or another list forgets what was marked', async () => {
    await open({ [ALL]: conversationPage(rows) })
    await select()
    await userEvent.type(screen.getByLabelText('Pesquisar conversas'), 'm')
    expect(screen.queryByText('2 selecionadas')).toBeNull()
  })
})
