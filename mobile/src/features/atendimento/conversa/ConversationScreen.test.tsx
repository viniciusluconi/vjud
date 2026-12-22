import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'
import { AppState, Text as MockText } from 'react-native'

import type { Message } from '@/api/types/atendimento'
import { shareFile } from '@/features/arquivos/files'
import { clockTime } from '@/lib/dates'
import { routes } from '@/navigation/routes'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { useOutbox, type OutgoingMessage } from '../compositor/outbox'
import { ConversationScreen } from './ConversationScreen'
import { answer, conversation, CONVERSATION, ME, message } from './testMessages'

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))
jest.mock('@/features/arquivos/files', () => ({
  ...jest.requireActual('@/features/arquivos/files'),
  shareFile: jest.fn(async () => undefined)
}))
jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
// The field belongs to another part of the app. Here it only tells what it was given.
jest.mock('../compositor/Composer', () => ({
  Composer: ({ quoted }: { quoted: Message | null }) => (
    <MockText>{quoted ? `Responde a ${quoted.uuid}` : 'Campo'}</MockText>
  )
}))

const { default: phone } = jest.requireActual<{ default: { measureInWindow: jest.Mock } }>(
  '@react-native/jest-preset/jest/MockNativeMethods'
)

const PATH = `/api/v1/conversations/${CONVERSATION}`
const DETAIL = `GET ${PATH}`
const MESSAGES = `GET ${PATH}/messages`
const SEEN = `PUT ${PATH}/last-seen`

/** pages answers with the newest first, as many as were asked. */
const pages =
  (messages: Message[]) =>
  ({ query }: Asked) => {
    const page = Number(query.page)
    const size = Number(query.page_size)
    return {
      results: messages.slice((page - 1) * size, page * size),
      total: messages.length,
      page,
      per_page: size,
      total_pages: Math.ceil(messages.length / size)
    }
  }

async function open(
  messages: Message[],
  {
    routes: more = {},
    permissions = ME.permissions,
    params = {}
  }: {
    routes?: Parameters<typeof serve>[0]
    permissions?: string[]
    params?: Record<string, string>
  } = {}
) {
  signInAs(permissions)
  openWith({ uuid: CONVERSATION, ...params })
  const asked = serve({
    [DETAIL]: conversation(),
    [MESSAGES]: pages(messages),
    [SEEN]: { uuid: CONVERSATION },
    'GET /api/v1/ai/transcription/status': { enabled: false },
    'GET /api/v1/agents/compact': [],
    ...more
  })
  await renderUi(<ConversationScreen />)
  return asked
}

const askedFor = (asked: Asked[], what: string) => asked.filter((request) => request.what === what)
const lastToast = () => useToasts.getState().items.at(-1)?.text
/** Opens the menu of a message as a screen reader does. */
const openMenuOf = (time: string | RegExp) =>
  fireEvent(screen.getByLabelText(time), 'accessibilityAction', {
    nativeEvent: { actionName: 'menu' }
  })
const choose = async (name: string) =>
  userEvent.press(await screen.findByRole('menuitem', { name }))

beforeEach(() => {
  AppState.currentState = 'active'
  phone.measureInWindow.mockImplementation((tell: (...box: number[]) => void) =>
    tell(16, 300, 200, 60)
  )
})
afterEach(() => {
  useToasts.setState({ items: [] })
  useOutbox.setState({ messages: [] })
})

test('shows who it is with and what was said, and tells once that it was read', async () => {
  const asked = await open([
    answer({ id: 2, content: '<p>Bom dia, Marcos</p>' }),
    message({ id: 1 })
  ])
  expect(await screen.findByText(/Bom dia, Marcos/)).toBeOnTheScreen()
  expect(screen.getByText(/Mensagem 1/)).toBeOnTheScreen()
  expect(
    screen.getByRole('button', { name: 'Marcos Antunes, +55 11 90000 0101' })
  ).toBeOnTheScreen()
  await waitFor(() =>
    expect(askedFor(asked, SEEN)).toMatchObject([{ body: { message_uuid: 'm2' } }])
  )
})

test('a conversation without messages says so', async () => {
  await open([])
  expect(await screen.findByText('Nenhuma mensagem ainda')).toBeOnTheScreen()
})

test('is not read while the app is behind another one', async () => {
  AppState.currentState = 'background'
  const asked = await open([message({ id: 1 })])
  await screen.findByText(/Mensagem 1/)
  expect(askedFor(asked, SEEN)).toHaveLength(0)
})

test('is not read when it opens at an old message, with the end out of sight', async () => {
  const asked = await open([message({ id: 2 }), message({ id: 1 })], { params: { mensagem: 'm1' } })
  await screen.findByText(/Mensagem 1/)
  expect(askedFor(asked, SEEN)).toHaveLength(0)
})

test('a message that arrives is brought, shown and read', async () => {
  const asked = await open([message({ id: 1 })], {
    routes: { [`GET ${PATH}/messages/m2`]: message({ id: 2, content: 'Acabou de chegar' }) }
  })
  await screen.findByText(/Mensagem 1/)
  await act(() =>
    events.emit('new_message', { conversation_uuid: CONVERSATION, uuid: 'm2', type: 'incoming' })
  )
  expect(await screen.findByText(/Acabou de chegar/)).toBeOnTheScreen()
  await waitFor(() =>
    expect(askedFor(asked, SEEN).at(-1)).toMatchObject({ body: { message_uuid: 'm2' } })
  )
})

test('what was missed while the connection was down is read when it comes back', async () => {
  const known = [message({ id: 1 })]
  await open(known, { routes: { [MESSAGES]: (request: Asked) => pages(known)(request) } })
  await screen.findByText(/Mensagem 1/)
  known.unshift(message({ id: 2 }))
  await act(() => events.emit('reconnected'))
  expect(await screen.findByText(/Mensagem 2/)).toBeOnTheScreen()
})

test('says that the contact is writing, until the message comes', async () => {
  await open([message({ id: 1 })])
  await screen.findByText(/Mensagem 1/)
  await act(() => events.emit('typing', { conversation_uuid: CONVERSATION, is_typing: true }))
  expect(screen.getByText('digitando...')).toBeOnTheScreen()
  await act(() =>
    events.emit('new_message', { conversation_uuid: CONVERSATION, uuid: 'm1', type: 'incoming' })
  )
  expect(screen.queryByText('digitando...')).toBeNull()
})

test('a conversation deleted by someone else is left, saying why', async () => {
  await open([message({ id: 1 })])
  await screen.findByText(/Mensagem 1/)
  await act(() => events.emit('conversation_deleted', { uuid: CONVERSATION }))
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(lastToast()).toBe('Esta conversa foi excluída.')
})

test('without connection it says so, and tries again when asked', async () => {
  let online = false
  const answerIfOnline = (reply: unknown) => (request: Asked) => {
    if (!online) throw new Dropped()
    return typeof reply === 'function' ? reply(request) : reply
  }
  await open([], {
    routes: {
      [DETAIL]: answerIfOnline(conversation()),
      [MESSAGES]: answerIfOnline(pages([message({ id: 1 })]))
    }
  })
  // A dropped connection is tried once more by itself.
  const again = await screen.findByRole('button', { name: 'Tentar novamente' }, { timeout: 4000 })
  online = true
  await userEvent.press(again)
  expect(await screen.findByText(/Mensagem 1/)).toBeOnTheScreen()
})

test('a conversation the person cannot see gives the reason of the server', async () => {
  const refuse = () => {
    throw new Refusal(403, 'Você não tem acesso a esta conversa.')
  }
  await open([], { routes: { [DETAIL]: refuse, [MESSAGES]: refuse } })
  expect(await screen.findByText('Você não tem acesso a esta conversa.')).toBeOnTheScreen()
})

test('who only reads has no field to write in', async () => {
  await open([message({ id: 1 })], { permissions: ['messages:read'] })
  await screen.findByText(/Mensagem 1/)
  expect(screen.queryByText('Campo')).toBeNull()
})

describe('what is on its way', () => {
  const going = (fields: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
    echoId: 'pending-1',
    conversation: CONVERSATION,
    private: false,
    html: '<p>Já respondo</p>',
    text: 'Já respondo',
    files: [],
    createdAt: new Date().toISOString(),
    state: 'sending',
    ...fields
  })

  test('is in the thread until the message of the server takes its place', async () => {
    await open([message({ id: 1 })], {
      routes: {
        [`GET ${PATH}/messages/m2`]: answer({
          id: 2,
          content: '<p>Já respondo</p>',
          meta: { echo_id: 'pending-1' }
        })
      }
    })
    await screen.findByText(/Mensagem 1/)
    await act(() => useOutbox.setState({ messages: [going()] }))
    expect(screen.getAllByText(/Já respondo/)).toHaveLength(1)
    await act(() =>
      events.emit('new_message', { conversation_uuid: CONVERSATION, uuid: 'm2', type: 'outgoing' })
    )
    expect(screen.getAllByText(/Já respondo/)).toHaveLength(1)
  })

  test('of another conversation is not here', async () => {
    await open([message({ id: 1 })])
    await screen.findByText(/Mensagem 1/)
    await act(() => useOutbox.setState({ messages: [going({ conversation: 'outra' })] }))
    expect(screen.queryByText(/Já respondo/)).toBeNull()
  })

  test('that may have arrived is only sent again by the person, after being told', async () => {
    await open([message({ id: 1 })])
    await screen.findByText(/Mensagem 1/)
    await act(() => useOutbox.setState({ messages: [going({ state: 'uncertain' })] }))
    await userEvent.press(screen.getByRole('button', { name: /Mensagem não enviada/ }))
    expect(await screen.findByText('Envio não confirmado')).toBeOnTheScreen()
    await choose('Descartar')
    await waitFor(() => expect(screen.queryByText(/Já respondo/)).toBeNull())
  })
})

describe('the menu of a message', () => {
  const said = message({ id: 1 })
  const time = clockTime(said.created_at)

  test('answers it', async () => {
    await open([said])
    await screen.findByText(/Mensagem 1/)
    await openMenuOf(time)
    await choose('Responder')
    expect(await screen.findByText('Responde a m1')).toBeOnTheScreen()
  })

  test('deletes a note only after asking', async () => {
    const note = answer({ id: 1, private: true })
    const asked = await open([note], {
      routes: { [`DELETE ${PATH}/messages/m1`]: { content: 'Esta nota foi excluída' } }
    })
    await screen.findByText(/Mensagem 1/)
    await openMenuOf(new RegExp(time))
    await choose('Excluir nota')
    expect(askedFor(asked, `DELETE ${PATH}/messages/m1`)).toHaveLength(0)
    await userEvent.press(await screen.findByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Esta nota foi excluída')).toBeOnTheScreen()
    expect(askedFor(asked, `DELETE ${PATH}/messages/m1`)).toHaveLength(1)
  })
})

describe('the actions of the conversation', () => {
  const openActions = async (permissions?: string[], more?: Parameters<typeof serve>[0]) => {
    const asked = await open([message({ id: 1 })], { permissions, routes: more })
    await screen.findByText(/Mensagem 1/)
    await userEvent.press(await screen.findByRole('button', { name: 'Mais ações' }))
    return asked
  }

  test('left as not read, it goes back to the list and is not read again', async () => {
    const asked = await openActions(undefined, {
      [`PUT ${PATH}/mark-unread`]: { uuid: CONVERSATION, unread_message_count: 1 }
    })
    await choose('Marcar como não lida')
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1))
    await act(() => events.emit('reconnected'))
    expect(askedFor(asked, SEEN)).toHaveLength(1)
  })

  test('the AI only summarizes for who can write notes', async () => {
    const asked = await openActions(undefined, { 'POST /api/v1/ai/summarize': true })
    await choose('Resumir com IA')
    await waitFor(() =>
      expect(askedFor(asked, 'POST /api/v1/ai/summarize')).toMatchObject([
        { body: { conversation_uuid: CONVERSATION } }
      ])
    )
  })

  test('who only reads gets the transcript and the link, and no summary', async () => {
    await openActions(['messages:read'])
    expect(await screen.findByRole('menuitem', { name: 'Copiar link' })).toBeOnTheScreen()
    expect(screen.queryByRole('menuitem', { name: 'Resumir com IA' })).toBeNull()
    await choose('Baixar transcrição')
    await waitFor(() =>
      expect(shareFile).toHaveBeenCalledWith({
        name: 'transcricao-105.txt',
        path: `${PATH}/transcript`
      })
    )
  })

  test('the name opens the details', async () => {
    await open([message({ id: 1 })])
    await userEvent.press(await screen.findByRole('button', { name: /^Marcos Antunes/ }))
    expect(router.push).toHaveBeenCalledWith(routes.conversationDetails(CONVERSATION))
  })
})

describe('a quote', () => {
  const history = Array.from({ length: 45 }, (_, index) => message({ id: 45 - index }))
  const quoting = (uuid: string) =>
    message({
      id: 50,
      content: 'Sobre isso',
      meta: { reply_to: { uuid, from: 'contact', text: 'Citada' } }
    })

  test('of a message that was not loaded brings the older ones until it', async () => {
    const asked = await open([quoting('m3'), ...history])
    await userEvent.press(await screen.findByText('Citada'))
    await waitFor(() =>
      expect(askedFor(asked, MESSAGES).map(({ query }) => query.page)).toEqual(['1', '2'])
    )
    expect(lastToast()).toBeUndefined()
  })

  test('of a message that is not here any more says so', async () => {
    await open([quoting('apagada'), ...history.slice(0, 5)])
    await userEvent.press(await screen.findByText('Citada'))
    await waitFor(() => expect(lastToast()).toMatch(/não/))
  })
})
