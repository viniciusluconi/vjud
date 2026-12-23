import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'
import { AppState } from 'react-native'

import type { AIThread, AIThreadMessage } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { AssistantScreen } from './AssistantScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))

const THREADS = 'GET /api/v1/ai/threads'
const MESSAGES = '/api/v1/ai/threads/1/messages'
const OPEN = 'GET /api/v1/ai/threads/1/open'
const READ = 'PUT /api/v1/ai/threads/1/read'
const SEND = `POST ${MESSAGES}`
const ACCEPT = `POST ${MESSAGES}/pedido/action`

const thread: AIThread = {
  assistant_id: 1,
  name: 'Íris',
  avatar_url: null,
  unread: 0,
  pending: 1,
  last_read_id: 20,
  last: null
}

const message = (id: number, change: Partial<AIThreadMessage> = {}): AIThreadMessage => ({
  id,
  uuid: `m${id}`,
  assistant_id: 1,
  author: 'ai',
  author_id: null,
  author_name: '',
  conversation_id: null,
  conversation_uuid: null,
  kind: 'message',
  status: '',
  due_at: null,
  content: `Mensagem ${id}`,
  meta: {},
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:00:00Z',
  ...change
})

const request = message(20, {
  uuid: 'pedido',
  kind: 'request',
  status: 'pending',
  conversation_uuid: 'conversa-do-marcos',
  meta: {
    note_kind: 'decisao',
    contact: { name: 'Marcos Antunes', phone: '(11) 90000-0101' },
    lines: [{ label: 'Pedido', text: 'Parcelar em 10 vezes' }],
    suggestion: [{ texto: 'Aceitar o parcelamento' }]
  }
})

const common = {
  [THREADS]: [thread],
  [`GET ${MESSAGES}`]: [message(19, { content: 'Bom dia, equipe' }), request],
  [OPEN]: [request],
  [READ]: true
}

const EVERYTHING = ['conversations:read_all', 'messages:write']

async function openScreen(permissions = EVERYTHING) {
  signInAs(permissions)
  openWith({ id: '1' })
  await renderUi(<AssistantScreen />)
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const asksOf = (asked: Asked[], what: string) => asked.filter((item) => item.what === what)
const toasts = () => useToasts.getState().items.map(({ text }) => text)

/** Opens the menu of the last message as a screen reader does. The newest one comes first. */
const openMenu = () =>
  fireEvent(screen.getAllByLabelText(/, \d\d:\d\d$/)[0]!, 'accessibilityAction', {
    nativeEvent: { actionName: 'menu' }
  })

async function chooseFromMenu(item: string) {
  await openMenu()
  await userEvent.press(await screen.findByRole('button', { name: item }))
}

beforeEach(() => {
  AppState.currentState = 'active'
  useToasts.setState({ items: [] })
})

test('a suggestion is accepted once, and the message shows what became of it', async () => {
  const accepted = {
    ...request,
    status: 'accepted',
    updated_at: '2026-12-15T10:05:00Z',
    meta: { ...request.meta, decided_by: 'Helena Duarte' }
  }
  const asked = serve({ ...common, [ACCEPT]: accepted })
  await openScreen()
  await screen.findByText('Aceitar o parcelamento')
  await userEvent.press(button('Aceitar sugestão'))
  expect(await screen.findByText('Sugestão aceita por Helena Duarte')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Aceitar sugestão' })).toBeNull()
  expect(asksOf(asked, ACCEPT).map(({ body }) => body)).toEqual([{ action: 'accept' }])
})

test('an answer goes with the message it answers, and leaves the field empty', async () => {
  const asked = serve({
    ...common,
    [SEND]: message(21, { author: 'agent', author_id: 7, content: 'Só em 6 vezes' })
  })
  await openScreen()
  await screen.findByText('Aceitar o parcelamento')
  await chooseFromMenu('Responder')
  const field = await screen.findByLabelText('Escreva sua resposta')
  await fireEvent.changeText(field, '  Só em 6 vezes  ')
  await userEvent.press(button('Enviar'))
  expect(await screen.findByText('Só em 6 vezes')).toBeOnTheScreen()
  expect(asksOf(asked, SEND).map(({ body }) => body)).toEqual([
    { content: 'Só em 6 vezes', reply_to: 'pedido' }
  ])
  expect(screen.getByLabelText('Escreva uma orientação para a IA')).toHaveProp('value', '')
})

test('what was not sent stays in the field, with the reason', async () => {
  serve({
    ...common,
    [SEND]: () => {
      throw new Refusal(500, 'Algo deu errado. Tente de novo.')
    }
  })
  await openScreen()
  const field = await screen.findByLabelText('Escreva uma orientação para a IA')
  await fireEvent.changeText(field, 'Atendemos até as 18 horas')
  await userEvent.press(button('Enviar'))
  await waitFor(() => expect(toasts()).toEqual(['Algo deu errado. Tente de novo.']))
  expect(field).toHaveProp('value', 'Atendemos até as 18 horas')
})

test('without permission to write, the thread is only read', async () => {
  serve(common)
  await openScreen(['conversations:read_all'])
  await screen.findByText('Aceitar o parcelamento')
  expect(screen.queryByRole('button', { name: 'Aceitar sugestão' })).toBeNull()
  expect(screen.queryByLabelText('Escreva uma orientação para a IA')).toBeNull()
  await openMenu()
  await screen.findByRole('button', { name: 'Copiar' })
  expect(screen.queryByRole('button', { name: 'Responder' })).toBeNull()
})

test('an assistant that was turned off is said to be unavailable', async () => {
  serve({
    ...common,
    [THREADS]: [],
    [`GET ${MESSAGES}`]: () => {
      throw new Refusal(404, 'Não encontrado')
    }
  })
  await openScreen()
  expect(await screen.findByText('Conversa indisponível')).toBeOnTheScreen()
})

test('without a connection it says so, and tries again when asked', async () => {
  let connected = false
  const whenConnected = (data: unknown) => () => {
    if (!connected) throw new Dropped()
    return data
  }
  serve({
    ...common,
    [THREADS]: whenConnected(common[THREADS]),
    [`GET ${MESSAGES}`]: whenConnected(common[`GET ${MESSAGES}`])
  })
  await openScreen()
  expect(
    await screen.findByText('Sem conexão com a internet', {}, { timeout: 4000 })
  ).toBeOnTheScreen()
  connected = true
  await userEvent.press(button('Tentar novamente'))
  expect(await screen.findByText('Bom dia, equipe')).toBeOnTheScreen()
  expect(await screen.findByText('Íris')).toBeOnTheScreen()
})

test('what is written while the thread is still on its way waits for it', async () => {
  let arrive: (messages: AIThreadMessage[]) => void = () => undefined
  serve({
    ...common,
    [`GET ${MESSAGES}`]: () => new Promise((resolve) => (arrive = resolve as typeof arrive))
  })
  await openScreen()
  await fireEvent.changeText(
    await screen.findByLabelText('Escreva uma orientação para a IA'),
    'Atendemos até as 18 horas'
  )
  expect(button('Enviar')).toBeDisabled()
  await act(async () => arrive([message(19)]))
  await screen.findByText(/Mensagem 19/)
  expect(button('Enviar')).toBeEnabled()
})

test('older messages that did not come say why, and come when asked again', async () => {
  const newest = Array.from({ length: 40 }, (_, index) => message(100 + index))
  let works = false
  serve({
    ...common,
    [`GET ${MESSAGES}`]: ({ query }: Asked) => {
      if (query.before_id !== '100') return newest
      if (!works) throw new Refusal(500, 'O banco de dados não respondeu')
      return [message(99)]
    }
  })
  await openScreen()
  await userEvent.press(
    await screen.findByRole('button', { name: 'Carregar mensagens anteriores' })
  )
  expect(await screen.findByText('O banco de dados não respondeu')).toBeOnTheScreen()
  works = true
  await userEvent.press(button('Tentar novamente'))
  expect(await screen.findByText(/Aqui a IA faz pedidos/)).toBeOnTheScreen()
  expect(screen.queryByText('O banco de dados não respondeu')).toBeNull()
})

test('what was not read is marked where it begins, and told to the server as read', async () => {
  const asked = serve({ ...common, [THREADS]: [{ ...thread, unread: 1, last_read_id: 19 }] })
  await openScreen()
  expect(await screen.findByText('1 mensagem não lida')).toBeOnTheScreen()
  await waitFor(() =>
    expect(asksOf(asked, READ).map(({ body }) => body)).toEqual([{ last_read_id: 20 }])
  )
})

test('the name of the client opens their conversation', async () => {
  serve(common)
  await openScreen()
  await userEvent.press(await screen.findByRole('link', { name: /Abrir a conversa com Marcos/ }))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'conversa-do-marcos', mensagem: undefined }
  })
})

test('who does not see the sides of the thread hears who wrote each message', async () => {
  serve({
    ...common,
    [`GET ${MESSAGES}`]: [
      message(18),
      message(19, { author: 'agent', author_id: 7 }),
      message(20, { author: 'agent', author_id: 9, author_name: 'Rafael Lima' })
    ]
  })
  await openScreen()
  await screen.findByText('Íris')
  const authors = screen
    .getAllByLabelText(/, \d\d:\d\d$/)
    .map(({ props }) => props.accessibilityLabel)
  // The newest comes first.
  expect(authors.map((label: string) => label.split(',')[0])).toEqual([
    'Rafael Lima',
    'Você',
    'Íris'
  ])
})

test('what is quoted speaks of the finger, and not of a mouse', async () => {
  const text = 'Clique com o botão direito no balão do pedido e escolha Responder.'
  serve({
    ...common,
    [`GET ${MESSAGES}`]: [
      message(18, { content: text }),
      message(19, {
        author: 'agent',
        author_id: 7,
        meta: { reply_to: { uuid: 'm18', from: 'ai', text } }
      }),
      message(20, { content: text })
    ]
  })
  await openScreen()
  await screen.findByText('Mensagem 19')
  await chooseFromMenu('Responder')
  await screen.findByLabelText('Escreva sua resposta')
  // Two messages, and the quote in the answer and over the field.
  expect(screen.getAllByText(/toque e segure o balão do pedido/)).toHaveLength(4)
  expect(screen.queryByText(/botão direito/)).toBeNull()
})

describe('going to something pending that is far back', () => {
  const newest = Array.from({ length: 40 }, (_, index) => message(100 + index))
  const old = { ...request, id: 50 }

  const older = (asked: Asked[]) =>
    asksOf(asked, `GET ${MESSAGES}`).filter(({ query }) => query.before_id === '100')

  async function goToPending(before: AIThreadMessage[]) {
    const asked = serve({
      ...common,
      [`GET ${MESSAGES}`]: ({ query }: Asked) => (query.before_id === '100' ? before : newest),
      [OPEN]: [old]
    })
    await openScreen()
    await screen.findByText('Mensagem 139')
    expect(older(asked)).toEqual([])
    await userEvent.press(await screen.findByRole('button', { name: 'Pendências: 1 pendente' }))
    await userEvent.press(await screen.findByRole('button', { name: /Pedido · decisão/ }))
    await waitFor(() => expect(older(asked)).toHaveLength(1))
    // The list draws what came before it goes there.
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  }

  test('older messages are read until it is there', async () => {
    await goToPending([old])
    expect(toasts()).toEqual([])
  })

  test('when it is not there any more, it says so', async () => {
    await goToPending([])
    expect(toasts()).toEqual(['Não encontrei essa mensagem na conversa.'])
  })
})
