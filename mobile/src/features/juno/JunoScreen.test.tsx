import { act, fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import { AppState } from 'react-native'

import type { JunoMessage } from '@/api/types/juno'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { answer, question } from '../../../testes/juno'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { serve, type Asked } from '../../../testes/server'
import { watchJuno } from './chat'
import { discardDraft } from './draft'
import { JunoScreen } from './JunoScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: async () => undefined,
  useAudioRecorder: () => ({})
}))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }))

// What the iPhone answers when asked where a bubble is.
const { default: phone } = jest.requireActual<{ default: { measureInWindow: jest.Mock } }>(
  '@react-native/jest-preset/jest/MockNativeMethods'
)

const MESSAGES = '/api/v1/juno/messages'
const LIST = `GET ${MESSAGES}`
const SEND = `POST ${MESSAGES}`
const APPROVAL = 'POST /api/v1/juno/approval'

const page = (messages: JunoMessage[], has_more = false) => ({ messages, has_more })

const EVERYTHING = ['messages:read', 'messages:write', 'viajud:read', 'reports:manage']
async function openScreen(permissions = EVERYTHING) {
  signInAs(permissions)
  openWith()
  await renderUi(<JunoScreen />)
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const bodies = (asked: Asked[], what: string) =>
  asked.filter((item) => item.what === what).map(({ body }) => body)
const toasts = () => useToasts.getState().items.map(({ text }) => text)
const field = () => screen.getByLabelText('Digite uma mensagem')

/** Opens the menu of a message as a screen reader does, by the time that is read with who wrote it. */
async function openMenu(author: 'Juno' | 'Você') {
  const [time] = await screen.findAllByLabelText(new RegExp(`${author}.*, \\d\\d:\\d\\d`))
  await fireEvent(time!, 'accessibilityAction', { nativeEvent: { actionName: 'menu' } })
}
const choose = async (name: string) => userEvent.press(await screen.findByRole('button', { name }))
/** Goes ahead in the question that is over the screen, whose button may have the name of the one that asked. */
async function goAhead(question: string, name: string) {
  expect(await screen.findByText(question)).toBeOnTheScreen()
  await userEvent.press(screen.getAllByRole('button', { name }).at(-1)!)
}

let stopWatching: () => void
beforeEach(() => {
  AppState.currentState = 'active'
  phone.measureInWindow.mockImplementation((tell: (...box: number[]) => void) =>
    tell(16, 300, 200, 60)
  )
  useToasts.setState({ items: [] })
  discardDraft()
  stopWatching = watchJuno()
})
afterEach(() => stopWatching())

test('an empty conversation says what Juno is and suggests what to ask, by what the person may do', async () => {
  const asked = serve({
    [LIST]: page([]),
    [SEND]: [
      question(201, {
        content: 'O que você consegue fazer por mim no VJud? Dê exemplos de pedidos.'
      })
    ]
  })
  await openScreen(['viajud:read'])
  expect(await screen.findByText(/geradas por inteligência artificial/)).toBeOnTheScreen()
  expect(screen.queryByText('Enviar um modelo')).toBeNull()
  expect(screen.getByText('Novidades dos processos')).toBeOnTheScreen()
  await userEvent.press(screen.getByText('O que você faz?'))
  await waitFor(() =>
    expect(bodies(asked, SEND)).toEqual([
      {
        content: 'O que você consegue fazer por mim no VJud? Dê exemplos de pedidos.',
        attachments: [],
        reply_to: ''
      }
    ])
  )
  // With something said they give their place to the conversation.
  await waitFor(() => expect(screen.queryByText('Novidades dos processos')).toBeNull())
})

test('what is asked goes with the message it answers, and Juno can be interrupted while it writes', async () => {
  const asked = serve({
    [LIST]: page([
      question(211),
      answer(212, { content: 'Ana espera resposta', html: '<p>Ana espera resposta</p>' })
    ]),
    [SEND]: [
      question(213, { content: 'Responda por mim' }),
      answer(214, { status: 'queued', html: '', content: '' })
    ],
    'POST /api/v1/juno/stop': true
  })
  await openScreen()
  await screen.findByText(/Ana espera resposta/)
  await openMenu('Juno')
  await choose('Responder')
  await fireEvent.changeText(field(), ' Responda por mim ')
  await userEvent.press(button('Enviar'))
  expect(await screen.findByText(/Responda por mim/)).toBeOnTheScreen()
  expect(bodies(asked, SEND)).toEqual([
    { content: 'Responda por mim', attachments: [], reply_to: 'm212' }
  ])
  expect(field()).toHaveProp('value', '')
  expect(screen.getByRole('progressbar', { name: 'Pensando' })).toBeOnTheScreen()

  await userEvent.press(button('Parar'))
  expect(asked.at(-1)?.what).toBe('POST /api/v1/juno/stop')
  await act(async () =>
    events.emit(
      'juno_message',
      answer(214, { status: 'stopped', html: '', updated_at: '2026-12-15T10:00:09Z' })
    )
  )
  expect(await screen.findByText('Resposta interrompida')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Parar' })).toBeNull()
})

test('what needs a yes is shown as it will go out, and answered once', async () => {
  const waiting = answer(222, {
    status: 'waiting',
    html: '',
    approval: {
      id: 'pedido-1',
      reason: 'many',
      items: [
        { title: 'Enviar mensagem para Ana', text: 'Seu *boleto* venceu' },
        {
          title: 'Alterar a conversa com Bruno',
          fields: [{ label: 'Status', value: 'Resolvida' }]
        }
      ]
    }
  })
  const asked = serve({ [LIST]: page([question(221), waiting]), [APPROVAL]: true })
  await openScreen()
  expect(await screen.findByText('Confirme o envio para várias pessoas')).toBeOnTheScreen()
  expect(screen.getByText('Enviar mensagem para Ana')).toBeOnTheScreen()
  expect(screen.getByText('boleto')).toBeOnTheScreen()
  expect(screen.getByText(/Resolvida/)).toBeOnTheScreen()
  await userEvent.press(button('Confirmar'))
  expect(bodies(asked, APPROVAL)).toEqual([{ id: 'pedido-1', approved: true }])
  expect(button('Não fazer')).toBeDisabled()
})

test('an answer shows what was done, leads to it and keeps the details of the rest', async () => {
  const at = '2026-12-15T10:00:00Z'
  const done = answer(232, {
    html: '<p>Pronto</p>',
    steps: [
      {
        id: 'a',
        tool: 'read_conversation',
        label: 'Leu a conversa',
        detail: 'Ana Souza',
        status: 'done',
        action: false,
        at
      },
      {
        id: 'b',
        tool: 'send_message',
        label: 'Mensagem enviada para Ana',
        status: 'done',
        action: true,
        conversation_uuid: 'conversa-da-ana',
        at
      }
    ]
  })
  serve({ [LIST]: page([question(231), done]) })
  await openScreen()
  await userEvent.press(await screen.findByLabelText('Mensagem enviada para Ana'))
  expect(router.navigate).toHaveBeenLastCalledWith(
    expect.objectContaining({ params: expect.objectContaining({ uuid: 'conversa-da-ana' }) })
  )
  expect(screen.queryByText('Leu a conversa')).toBeNull()
  await userEvent.press(button('Mostrar detalhes'))
  expect(await screen.findByLabelText('Leu a conversa, Ana Souza')).toBeOnTheScreen()
})

test('the menu of an answer has an opinion, a star and a reaction, which a touch takes off', async () => {
  const asked = serve({
    [LIST]: page([question(241), answer(242)]),
    [`PUT ${MESSAGES}/m242/mark`]: true
  })
  await openScreen()
  await screen.findByText(/Resposta 242/)
  await openMenu('Juno')
  const menu = within(await screen.findByTestId('menu-da-mensagem'))
  expect(menu.getAllByRole('button').map(({ props }) => props.accessibilityLabel)).toEqual([
    'Responder',
    'Copiar',
    'Favoritar',
    'Resposta boa',
    'Resposta ruim',
    'Selecionar',
    'Excluir'
  ])
  await choose('Resposta boa')
  await openMenu('Juno')
  await choose('Reagir 👍')
  await userEvent.press(await screen.findByRole('button', { name: 'Tirar a reação 👍' }))
  expect(bodies(asked, `PUT ${MESSAGES}/m242/mark`)).toEqual([
    { feedback: 'good' },
    { reaction: '👍' },
    { reaction: '' }
  ])
})

test('several messages are chosen and deleted', async () => {
  const asked = serve({
    [LIST]: page([question(251), answer(252), question(253)]),
    [`DELETE ${MESSAGES}`]: { ids: [251, 252] }
  })
  await openScreen()
  await screen.findByText(/Pergunta 253/)
  await userEvent.press(button('Mais ações'))
  await choose('Selecionar mensagens')
  const row = (text: string) => screen.getByRole('checkbox', { name: text })
  await userEvent.press(row('Você: Pergunta 251'))
  await userEvent.press(row('Juno: Resposta 252'))
  await userEvent.press(row('Você: Pergunta 253'))
  await userEvent.press(row('Você: Pergunta 253'))
  expect(screen.getByText('2 selecionadas')).toBeOnTheScreen()
  expect(row('Juno: Resposta 252')).toBeChecked()

  await userEvent.press(button('Excluir'))
  await goAhead('Apagar 2 mensagens?', 'Excluir')
  await waitFor(() => expect(screen.queryByText(/Pergunta 251/)).toBeNull())
  expect(bodies(asked, `DELETE ${MESSAGES}`)).toEqual([{ uuids: ['m251', 'm252'] }])
  // It is done: the field is back.
  expect(field()).toBeOnTheScreen()
})

test('one message is copied as a text, without the marks of its formatting', async () => {
  serve({
    [LIST]: page([
      question(261, { content: 'Quem?' }),
      answer(262, { html: '<p>A <strong>Ana</strong></p>', content: 'A **Ana**' })
    ])
  })
  await openScreen()
  await screen.findByText(/Quem\?/)
  await openMenu('Juno')
  await choose('Copiar')
  await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('A Ana'))
  expect(toasts()).toEqual(['Copiado para a área de transferência'])
})

test('deleting the conversation leaves the screen, with what was being written', async () => {
  serve({
    [LIST]: page([question(271), answer(272)]),
    [`DELETE ${MESSAGES}`]: { ids: [271, 272] }
  })
  await openScreen()
  await screen.findByText(/Resposta 272/)
  await fireEvent.changeText(field(), 'Um rascunho')
  await userEvent.press(button('Mais ações'))
  await choose('Apagar conversa')
  await goAhead('Apagar esta conversa?', 'Apagar conversa')
  await waitFor(() => expect(router.back).toHaveBeenCalled())
  expect(field()).toHaveProp('value', '')
})

test('without the conversation there is only the reason, and a way to try again', async () => {
  serve({})
  await openScreen()
  expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeOnTheScreen()
  expect(screen.queryByLabelText('Digite uma mensagem')).toBeNull()
})
