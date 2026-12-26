import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { launchCameraAsync, launchImageLibraryAsync } from 'expo-image-picker'
import { useState } from 'react'
import { AccessibilityInfo, TextInput } from 'react-native'

import { queryClient } from '@/api/queries'
import type { Conversation, Draft, Message } from '@/api/types/atendimento'
import { sendTyping } from '@/realtime/socket'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { Refusal, serve } from '../../../../testes/server'
import { usePlayback } from '../conversa/player'
import { conversationKeys, draftsQuery } from '../queries'
import { Composer } from './Composer'
import { useDrafts } from './drafts'
import { useOutbox } from './outbox'

jest.mock('@/realtime/socket', () => ({ sendTyping: jest.fn() }))
// What only the iPhone has.
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  setAudioModeAsync: async () => undefined,
  useAudioRecorder: () => ({}),
  // The iPhone goes on asking the person.
  requestRecordingPermissionsAsync: () => new Promise(() => undefined)
}))
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: {},
  VideoExportPreset: {},
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  // The person gives up.
  launchCameraAsync: jest.fn(async () => ({ assets: null })),
  launchImageLibraryAsync: jest.fn(async () => ({ assets: null }))
}))
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => ({}) }))
jest.mock('../../../../modules/visualizador', () => ({
  ...jest.requireActual('../../../../modules/visualizador'),
  PdfReader: () => null,
  showEmoji: async () => true,
  hideEmoji: async () => undefined,
  onLetters: () => () => undefined
}))

/** Where the cursor was put. React Native's field for the tests does not have it. */
const setSelection = jest.fn()
Object.assign(TextInput.prototype, { setSelection })

const HOUR = 60 * 60_000
const ago = (time: number) => new Date(Date.now() - time).toISOString()
const ALL = ['messages:write', 'messages:write_private', 'conversations:update_tags']

const chat = (change: Partial<Conversation> = {}) =>
  ({
    uuid: 'c1',
    inbox_id: 1,
    inbox_channel: 'whatsapp',
    inbox_mail: '',
    inbox_reply_to: '',
    inbox_aliases: [],
    contact_last_inbound_at: ago(HOUR),
    tags: ['acordo'],
    contact: { first_name: 'Beatriz', last_name: 'Nogueira', email: 'beatriz@cliente.invalid' },
    ...change
  }) as unknown as Conversation

const received = {
  uuid: 'm1',
  type: 'incoming',
  private: false,
  content: 'Quando é a audiência?',
  content_type: 'text',
  created_at: ago(HOUR),
  sender_id: 9,
  attachments: [],
  meta: {}
} as unknown as Message

const SEND = 'POST /api/v1/conversations/c1/messages'
const routes = {
  'GET /api/v1/drafts': [],
  'POST /api/v1/conversations/c1/draft': true,
  'DELETE /api/v1/conversations/c1/draft': true,
  'GET /api/v1/conversations/c1/messages': { results: [], total: 0, page: 1, per_page: 30 },
  'GET /api/v1/inboxes': [],
  'GET /api/v1/settings/general': {},
  'GET /api/v1/whatsapp/linked-device/1/ready': { ready: false, allowed: false, code: 'unlinked' },
  [SEND]: ({ body }: { body: Record<string, unknown> }) => ({
    ...received,
    uuid: `m-${String(body.message).length}`,
    type: 'outgoing',
    content: body.message,
    private: body.private,
    meta: { echo_id: body.echo_id }
  })
}

const toasts = () => useToasts.getState().items.map(({ text }) => text)
// The full editor, when it is open, has the words that WhatsApp's own field does not.
const field = () =>
  screen.queryByPlaceholderText(/^(Mensagem|Nota)$/) ??
  screen.getByLabelText(/^(Mensagem|Nota privada)$/)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
/** Writes with the cursor at the end, as a keyboard does. */
async function type(text: string) {
  await fireEvent.changeText(field(), text)
  await fireEvent(field(), 'selectionChange', {
    nativeEvent: { selection: { start: text.length, end: text.length } }
  })
}
const choose = async (name: string) => {
  await press('Mais')
  await fireEvent.press(await screen.findByRole('button', { name }))
}

interface Options {
  permissions?: string[]
  conversation?: Conversation
  quoted?: Message
  more?: Parameters<typeof serve>[0]
  drafts?: Partial<Draft>[]
}

async function open({
  permissions = ALL,
  conversation = chat(),
  quoted,
  more,
  drafts
}: Options = {}) {
  signInAs(permissions)
  const asked = serve({ ...routes, ...more })
  queryClient.setQueryData(draftsQuery.queryKey, (drafts ?? []) as Draft[])
  queryClient.setQueryData(conversationKeys.messages('c1'), { messages: [received], total: 1 })
  function Screen() {
    const [quote, setQuote] = useState(quoted ?? null)
    return <Composer conversation={conversation} quoted={quote} onQuoteEnd={() => setQuote(null)} />
  }
  await renderUi(<Screen />)
  const sent = () => asked.filter(({ what }) => what === SEND).map(({ body }) => body!)
  return { asked, sent }
}

beforeEach(() => jest.useFakeTimers({ advanceTimers: true }))
afterEach(() => {
  jest.useRealTimers()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
  useOutbox.setState({ messages: [] })
  useToasts.setState({ items: [] })
  jest.mocked(sendTyping).mockClear()
  setSelection.mockClear()
})

describe('who may write', () => {
  test('without permission to send anything there is no bar', async () => {
    await open({ permissions: ['messages:read'] })
    expect(screen.queryByLabelText('Mensagem')).toBeNull()
  })

  test('with only the notes there is only a note, and no way to answer the contact', async () => {
    await open({ permissions: ['messages:write_private'] })
    screen.getByText('Nota privada')
    expect(screen.queryByRole('button', { name: 'Resposta' })).toBeNull()
    await press('Mais')
    await screen.findByRole('button', { name: 'Respostas rápidas' })
    for (const name of ['Enviar modelo', 'Gerar resposta', 'Resposta']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  test('templates are only for WhatsApp', async () => {
    await open({ conversation: chat({ inbox_channel: 'livechat' }) })
    await press('Mais')
    await screen.findByRole('button', { name: 'Gerar resposta' })
    expect(screen.queryByRole('button', { name: 'Enviar modelo' })).toBeNull()
  })
})

describe('answer and private note', () => {
  test('a note is only written when the person asks, and goes as a note', async () => {
    const { sent } = await open()
    await type('Bom dia!')
    expect(screen.queryByText('Nota privada')).toBeNull()

    await choose('Nota privada')
    await waitFor(() => expect(field().props.value).toBe(''))
    expect(field().props.accessibilityLabel).toBe('Nota privada')
    await type('Ligar antes das 18h')
    await press('Enviar')
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0]).toMatchObject({ private: true, message: '<p>Ligar antes das 18h</p>' })
    // It goes on in the note, and the answer is where it was left.
    screen.getByText('Nota privada')
    await press('Resposta')
    expect(field().props.value).toBe('Bom dia!')
    expect(sent()).toHaveLength(1)
  })

  test('the camera and the microphone give their place to the send button once there is something to send', async () => {
    await open()
    button('Câmera')
    button('Gravar mensagem de voz')
    await type('Oi')
    button('Enviar')
    expect(screen.queryByRole('button', { name: 'Câmera' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gravar mensagem de voz' })).toBeNull()
  })

  test('the camera is a touch away, and the photos are a long one', async () => {
    await open()
    await press('Câmera')
    await waitFor(() => expect(launchCameraAsync).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(button('Mais').props.accessibilityState).toMatchObject({ busy: false })
    )
    await fireEvent(button('Mais'), 'longPress')
    await waitFor(() => expect(launchImageLibraryAsync).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Adicionar')).toBeNull()
  })

  test('what was being heard stops before the microphone opens', async () => {
    await open()
    usePlayback.setState({ key: 'audio', state: 'playing' })
    await press('Gravar mensagem de voz')
    expect(usePlayback.getState().state).toBe('paused')
  })

  test('what is being answered is shown, goes with the message, and can be given up', async () => {
    const { sent } = await open({ quoted: received })
    screen.getByText('Quando é a audiência?')
    await type('Dia 12')
    await press('Enviar')
    await waitFor(() => expect(sent()).toMatchObject([{ reply_to: 'm1' }]))
    expect(screen.queryByText('Quando é a audiência?')).toBeNull()
  })

  test('the button of the emoji says what it does while they are open', async () => {
    await open()
    await press('Adicionar emoji')
    expect(screen.queryByRole('button', { name: 'Adicionar emoji' })).toBeNull()
    await press('Teclado')
    button('Adicionar emoji')
  })

  test('giving up on the quote keeps the text', async () => {
    const { sent } = await open({ quoted: received })
    await type('Dia 12')
    await press('Cancelar resposta')
    await press('Enviar')
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0]).not.toHaveProperty('reply_to')
  })
})

describe('the 24 hours of WhatsApp', () => {
  test('with the window closed the bar says so, offers a template and keeps what was written', async () => {
    const { sent } = await open({ conversation: chat({ contact_last_inbound_at: ago(30 * HOUR) }) })
    await screen.findByText('Janela de resposta de 24 horas fechada')
    button('Enviar modelo')
    await type('Bom dia!')
    await press('Enviar')
    await waitFor(() =>
      expect(toasts()).toEqual([
        'A janela de resposta de 24 horas foi fechada. Envie um modelo aprovado.'
      ])
    )
    expect(field().props.value).toBe('Bom dia!')
    expect(sent()).toEqual([])
  })

  test('a note does not depend on it', async () => {
    const { sent } = await open({
      conversation: chat({ contact_last_inbound_at: ago(30 * HOUR) }),
      permissions: ['messages:write_private']
    })
    expect(screen.queryByText('Janela de resposta de 24 horas fechada')).toBeNull()
    await type('Sem resposta há dois dias')
    await press('Enviar')
    await waitFor(() => expect(sent()).toHaveLength(1))
  })

  test('near the end it says how long is left', async () => {
    await open({ conversation: chat({ contact_last_inbound_at: ago(20.8 * HOUR) }) })
    screen.getByText(/^A janela de resposta fecha em 3h 1[12]m/)
  })

  test('a template is filled in and sent', async () => {
    const template = {
      id: 4,
      name: 'lembrete',
      language: 'pt_BR',
      status: 'APPROVED',
      category: 'UTILITY',
      body_content: 'Olá {{1}}, até amanhã.',
      buttons: [],
      component_types: ['BODY']
    }
    const { sent } = await open({ more: { 'GET /api/v1/whatsapp/templates': [template] } })
    await choose('Enviar modelo')
    await fireEvent.press(await screen.findByText('lembrete'))
    expect(button('Enviar').props.accessibilityState).toMatchObject({ disabled: true })
    await fireEvent.changeText(screen.getByLabelText('{{1}} Corpo'), 'Beatriz')
    screen.getByText('Olá Beatriz, até amanhã.')
    await press('Enviar')
    await waitFor(() =>
      expect(sent()).toEqual([
        {
          sender_type: 'agent',
          private: false,
          message: '',
          whatsapp_template_id: 4,
          whatsapp_template_params: { 'body:1': 'Beatriz' },
          attachments: []
        }
      ])
    )
    expect(toasts()).toEqual(['Modelo na fila para entrega.'])
  })
})

test('a template on its way does not lose its sheet', async () => {
  const template = {
    id: 5,
    name: 'retomar',
    language: 'pt_BR',
    status: 'APPROVED',
    category: 'UTILITY',
    body_content: 'Podemos continuar?',
    buttons: [],
    component_types: ['BODY']
  }
  await open({
    more: {
      'GET /api/v1/whatsapp/templates': [template],
      [SEND]: () => new Promise(() => undefined)
    }
  })
  await choose('Enviar modelo')
  await fireEvent.press(await screen.findByText('retomar'))
  expect(button('Fechar').props.accessibilityState).toMatchObject({ disabled: false })
  await press('Enviar')
  await waitFor(() =>
    expect(button('Fechar').props.accessibilityState).toMatchObject({ disabled: true })
  )
})

/** A draft made elsewhere, with a file. */
const withContract: Partial<Draft> = {
  conversation_uuid: 'c1',
  type: 'reply',
  content: '<p>Segue o contrato</p>',
  meta: {
    attachments: [
      {
        id: 3,
        uuid: 'u3',
        url: '/uploads/u3',
        filename: 'contrato.pdf',
        size: 1000,
        content_type: 'application/pdf'
      }
    ]
  }
}

describe('what comes ready', () => {
  test('a draft made elsewhere is where it was left, with its files waiting', async () => {
    const { sent } = await open({ drafts: [withContract] })
    expect(field().props.value).toBe('Segue o contrato')
    await press('1 arquivo para enviar')
    await screen.findByText('contrato.pdf')
    await press('Enviar 1 item selecionado')
    await waitFor(() => expect(sent()).toMatchObject([{ attachments: [3] }]))
  })

  test('what is typed while a quick reply comes is kept', async () => {
    let answer: (macro: object) => void = () => undefined
    await open({
      more: {
        'GET /api/v1/macros/search': [
          { id: 1, name: 'Boas-vindas', actions: [], has_message_content: true }
        ],
        'GET /api/v1/macros/1': () => new Promise((resolve) => (answer = resolve))
      }
    })
    await type('Oi! /boas')
    await fireEvent.press(await screen.findByRole('button', { name: /^\/Boas-vindas/ }))
    await type('Oi! /boas Tudo bem?')
    await act(async () => answer({ message_content: '<p>Seja bem-vinda!</p>' }))
    await waitFor(() => expect(field().props.value).toBe('Oi! Seja bem-vinda! Tudo bem?'))
  })

  test('"/" lists the quick replies, and one takes the place of what was typed after it', async () => {
    await open({
      more: {
        'GET /api/v1/macros/search': [
          { id: 1, name: 'Boas-vindas', actions: [], has_message_content: true },
          { id: 2, name: 'Pagamento', actions: [], has_message_content: true }
        ],
        'GET /api/v1/macros/1': { message_content: '<p>Seja bem-vinda!</p>' },
        'GET /api/v1/macros/2': { message_content: '<p>Segue o boleto.</p>' }
      }
    })
    await type('Oi, Beatriz! /boas')
    await fireEvent.press(await screen.findByRole('button', { name: /^\/Boas-vindas/ }))
    await waitFor(() => expect(field().props.value).toBe('Oi, Beatriz! Seja bem-vinda!'))
    expect(screen.queryByText('/Pagamento')).toBeNull()
    // One goes on writing after it.
    expect(setSelection).toHaveBeenLastCalledWith(28, 28)
  })

  test('a macro asks before it takes the place of what was written, and shows what it will do', async () => {
    const { asked, sent } = await open({
      more: {
        'GET /api/v1/macros/search': [
          {
            id: 1,
            name: 'Encerrar',
            actions: [{ type: 'add_tags', value: ['encerrado'], display_value: [] }],
            has_message_content: true
          }
        ],
        'GET /api/v1/macros/1': { message_content: '<p>Até logo!</p>' },
        'POST /api/v1/conversations/c1/macros/1/apply': true
      }
    })
    await type('Rascunho meu')
    await choose('Respostas rápidas')
    await fireEvent.press(await screen.findByRole('button', { name: 'Encerrar' }))
    await screen.findByText('Adicionar etiquetas: encerrado')
    await waitFor(() =>
      expect(button('Aplicar macro').props.accessibilityState).toMatchObject({ disabled: false })
    )
    await press('Aplicar macro')
    await screen.findByText('Substituir a mensagem?')
    expect(field().props.value).toBe('Rascunho meu')
    await press('Substituir')
    await waitFor(() => expect(field().props.value).toBe('Até logo!'))
    screen.getByText('encerrado')

    await press('Enviar')
    await waitFor(() => expect(asked.at(-1)?.what).toMatch(/draft$|apply$/))
    expect(sent()).toHaveLength(1)
    await waitFor(() =>
      expect(asked.filter(({ what }) => what.endsWith('/apply'))).toMatchObject([
        { body: [{ type: 'add_tags' }] }
      ])
    )
  })
})

describe('the AI', () => {
  const GENERATE = 'POST /api/v1/ai/generate-reply'
  const approval = {
    status: 'approval_required',
    approval: { run_id: 'r1', tool_display_name: 'Consultar parcelas', arguments: '{"mes":12}' }
  }

  test('it writes from what was asked for, and nothing leaves by itself', async () => {
    const { asked, sent } = await open({
      more: { [GENERATE]: { status: 'completed', content: '<p>Pode pagar junto, sim.</p>' } }
    })
    await type('diga que pode')
    await choose('Gerar resposta')
    await waitFor(() => expect(field().props.value).toBe('Pode pagar junto, sim.'))
    expect(asked.find(({ what }) => what === GENERATE)?.body).toEqual({
      conversation_uuid: 'c1',
      instruction: 'diga que pode'
    })
    expect(sent()).toEqual([])
  })

  test('while it writes, the request to it cannot be sent to the contact, and it is said that it works', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility')
    await open({ more: { [GENERATE]: () => new Promise(() => undefined) } })
    await type('diga que pode')
    await choose('Gerar resposta')
    await waitFor(() =>
      expect(button('Enviar').props.accessibilityState).toMatchObject({ disabled: true })
    )
    expect(say).toHaveBeenLastCalledWith('Pensando…')
  })

  test('a tool only runs when the person approves it, seeing what it will do', async () => {
    const answered: string[] = []
    const answer = (how: string) => () => {
      answered.push(how)
      return { status: 'completed', content: '<p>Faltam 3 parcelas.</p>' }
    }
    await open({
      more: {
        [GENERATE]: approval,
        'POST /api/v1/ai/tool-runs/r1/approve': answer('approve'),
        'POST /api/v1/ai/tool-runs/r1/decline': answer('decline')
      }
    })
    await choose('Gerar resposta')
    await screen.findByText('Consultar parcelas')
    screen.getByText(/"mes": 12/)
    expect(answered).toEqual([])
    await press('Rejeitar')
    await waitFor(() => expect(field().props.value).toBe('Faltam 3 parcelas.'))
    expect(answered).toEqual(['decline'])
  })

  test('the whole message is written in another way, whatever is selected', async () => {
    const { asked, sent } = await open({
      more: {
        'GET /api/v1/ai/prompts': [{ id: 1, key: 'make_concise', title: 'Make Concise' }],
        'POST /api/v1/ai/completion': '<p>O boleto vence <strong>dia 12</strong>.</p>'
      }
    })
    await type('O boleto vence no dia 12 de janeiro. Obrigada!')
    await fireEvent(field(), 'selectionChange', {
      nativeEvent: { selection: { start: 9, end: 14 } }
    })
    await press('Reescrever com IA')
    // The server's own prompts come named in English.
    await fireEvent.press(await screen.findByRole('button', { name: 'Encurtar' }))
    await waitFor(() => expect(field().props.value).toBe('O boleto vence *dia 12*.'))
    expect(asked.find(({ what }) => what.endsWith('/completion'))?.body).toEqual({
      prompt_key: 'make_concise',
      content: '<p>O boleto vence no dia 12 de janeiro. Obrigada!</p>'
    })
    expect(sent()).toEqual([])
  })

  test('a failure says why and leaves the text alone', async () => {
    await open({
      more: {
        [GENERATE]: () => {
          throw new Refusal(400, 'Nenhum provedor de IA configurado')
        }
      }
    })
    await type('diga que pode')
    await choose('Gerar resposta')
    await waitFor(() => expect(toasts()).toEqual(['Nenhum provedor de IA configurado']))
    expect(field().props.value).toBe('diga que pode')
  })
})

describe('e-mail', () => {
  const mail = chat({
    inbox_channel: 'email',
    inbox_mail: 'Escritório <contato@escritorio.invalid>'
  } as Partial<Conversation>)

  test('it is written in the full editor, to who was in the conversation', async () => {
    const { sent } = await open({ conversation: mail })
    await press(/^Resposta/)
    expect((await screen.findByLabelText('Para')).props.value).toBe('beatriz@cliente.invalid')
    await type('Segue o parecer.')
    await press('Enviar')
    await waitFor(() =>
      expect(sent()).toMatchObject([
        {
          to: ['beatriz@cliente.invalid'],
          cc: [],
          bcc: [],
          send_from: 'contato@escritorio.invalid',
          message: '<p>Segue o parecer.</p>'
        }
      ])
    )
    // The editor closes by itself.
    await waitFor(() => expect(screen.queryByLabelText('Para')).toBeNull())
  })

  test('closed, it says what is written, its files and that something is being made', async () => {
    await open({
      conversation: mail,
      drafts: [withContract],
      more: { 'POST /api/v1/ai/generate-reply': () => new Promise(() => undefined) }
    })
    const closed = 'Resposta, Segue o contrato, 1 arquivo para enviar'
    expect(button(closed).props.accessibilityState).toMatchObject({ busy: false })
    await press(closed)
    await screen.findByLabelText('Para')
    await press('Gerar resposta')
    await press('Fechar')
    expect(button(closed).props.accessibilityState).toMatchObject({ busy: true })
  })

  test('closed, it also changes to a private note, and says so', async () => {
    await open({ conversation: mail })
    await press('Mais')
    await screen.findByRole('button', { name: 'Respostas rápidas' })
    // It is always written in the full editor, and no template goes by e-mail.
    for (const name of ['Enviar modelo', 'Expandir']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    await press('Nota privada')
    await screen.findByText('Nota privada')
    button('Nota privada')
    await press('Resposta')
    await waitFor(() => expect(screen.queryByText('Nota privada')).toBeNull())
    button('Resposta')
  })

  test('a wrong address is pointed out and nothing goes', async () => {
    const { sent } = await open({ conversation: mail })
    await press(/^Resposta/)
    await screen.findByLabelText('Para')
    await press('CC')
    await fireEvent.changeText(screen.getByLabelText('CC'), 'financeiro@')
    screen.getByText('E-mail inválido: financeiro@')
    await type('Segue o parecer.')
    await press('Enviar')
    await waitFor(() => expect(toasts()).toEqual(['Corrija os erros de e-mail']))
    expect(sent()).toEqual([])
    expect(field().props.value).toBe('Segue o parecer.')
  })
})

test('only the visitor of the chat is told that somebody is writing', async () => {
  await open()
  await type('Oi')
  expect(sendTyping).not.toHaveBeenCalled()

  await screen.unmount()
  await open({ conversation: chat({ inbox_channel: 'livechat' }) })
  await type('O')
  await type('Oi')
  expect(jest.mocked(sendTyping).mock.calls).toEqual([['c1', true, false]])
  await act(() => jest.advanceTimersByTimeAsync(2100))
  expect(jest.mocked(sendTyping).mock.calls.at(-1)).toEqual(['c1', false, false])
})
