import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import type { LinkedReady, WhatsAppContact } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { useListChoice } from '../lista/lists'
import { discardDraft, useNewConversation } from './draft'
import { forgetNewChat, useNewChat, type ChatTarget } from './newChat'
import { NewChatScreen } from './NewChatScreen'
import { NewConversationScreen } from './NewConversationScreen'

// "Nova conversa" by the phone linked to an inbox: who is in its WhatsApp, and the empty chat with who was chosen.

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => ({})
}))

const CREATE = 'POST /api/v1/conversations'
const PEOPLE = 'GET /api/v1/whatsapp/contacts'
const OPEN = 'GET /api/v1/whatsapp/contacts/6/open-conversation'
const READY = 'GET /api/v1/whatsapp/linked-device/1/ready'
const LOOKUP = 'POST /api/v1/whatsapp/linked-device/1/lookup'

const inbox = {
  id: 1,
  name: 'WhatsApp do escritório',
  channel: 'whatsapp',
  enabled: true,
  from: ''
}
const email = { ...inbox, id: 3, name: 'E-mail do escritório', channel: 'email', aliases: [] }

const person = (id: number, first: string, last = '', change: Partial<WhatsAppContact> = {}) => ({
  id,
  first_name: first,
  last_name: last,
  avatar_url: null,
  phone_number: `119000001${String(id).padStart(2, '0')}`,
  phone_number_country_code: 'BR',
  ...change
})
const marcos = person(6, 'Marcos', 'Antunes')
const people = [person(4, 'Álvaro', 'Reis'), person(5, 'Ana', 'Souza'), marcos]

const READY_NOW: LinkedReady = { ready: true, allowed: true, auto_resume: false }
const STOPPED: LinkedReady = {
  ready: false,
  allowed: true,
  code: 'rate_limited',
  auto_resume: true
}

const page = (results: WhatsAppContact[], has_more = false) => ({ results, has_more })
const common = {
  'GET /api/v1/inboxes': [email, inbox],
  'GET /api/v1/settings/general': {},
  'GET /api/v1/agents/compact': [],
  'GET /api/v1/teams/compact': [],
  'GET /api/v1/whatsapp/templates': [],
  [READY]: READY_NOW,
  [PEOPLE]: ({ query }: Asked) =>
    page(
      people.filter(({ first_name: name }) =>
        name.toLowerCase().startsWith(query.query!.toLowerCase())
      )
    ),
  [OPEN]: { exists: false, uuid: '' }
}

const EVERYTHING = ['conversations:write', 'contacts:read', 'contacts:read_all', 'contacts:write']
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => userEvent.press(button(name))
const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text)
const SEARCH = 'Pesquisar nome ou número'
const search = (text: string) => type(SEARCH, text)
const toasts = () => useToasts.getState().items.map(({ text }) => text)
const askedFor = (asked: Asked[], what: string) => asked.filter((request) => request.what === what)
const headers = () => screen.queryAllByRole('header').map(({ children }) => children.join(''))

beforeEach(() => {
  discardDraft()
  forgetNewChat()
  useListChoice.setState({ inbox: null })
  useToasts.setState({ items: [] })
})

describe('the people of the phone', () => {
  async function openPeople(routes: Parameters<typeof serve>[0] = {}, permissions = EVERYTHING) {
    signInAs(permissions)
    openWith()
    const asked = serve({ ...common, ...routes })
    await renderUi(<NewConversationScreen />)
    await screen.findByLabelText(SEARCH)
    return asked
  }

  test('come first, by the letter of their names', async () => {
    const asked = await openPeople()
    expect(await screen.findByRole('button', { name: /Marcos Antunes/ })).toBeOnTheScreen()
    expect(headers()).toEqual(expect.arrayContaining(['Contatos no WhatsApp', 'A', 'M']))
    expect(screen.getByText('+55 11 90000 0106')).toBeOnTheScreen()
    expect(askedFor(asked, PEOPLE)[0]!.query).toEqual({ query: '', page: '1', page_size: '60' })
    // The other kind is still a touch away.
    await press('E-mail')
    expect(await screen.findByLabelText('Para')).toBeOnTheScreen()
  })

  test('without a linked phone it is the form, as before', async () => {
    signInAs(EVERYTHING)
    openWith()
    serve({ ...common, [READY]: { ready: false, allowed: true, code: 'unlinked' } })
    await renderUi(<NewConversationScreen />)
    expect(await screen.findByLabelText('Para')).toBeOnTheScreen()
    await press('WhatsApp')
    expect(screen.getByLabelText('Número de telefone')).toBeOnTheScreen()
    expect(screen.queryByLabelText(SEARCH)).toBeNull()
  })

  test('one who already has a conversation goes to it, and the others to an empty chat', async () => {
    let open = { exists: true, uuid: 'antiga' }
    const asked = await openPeople({ [OPEN]: () => open })
    await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/conversa/[uuid]',
        params: { uuid: 'antiga', mensagem: undefined }
      })
    )
    expect(askedFor(asked, OPEN)[0]!.query).toEqual({ inbox_id: '1' })

    open = { exists: false, uuid: '' }
    await press(/Marcos Antunes/)
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/conversa/nova'))
    expect(useNewChat.getState().target).toMatchObject({ inbox: 1, contact: { id: 6 } })
  })

  test('a conversation somebody else has is said, and nothing opens', async () => {
    await openPeople({ [OPEN]: { exists: true, uuid: '' } })
    await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
    await waitFor(() => expect(toasts()).toEqual([expect.stringMatching(/não consegue acessar/)]))
    expect(router.replace).not.toHaveBeenCalled()
    expect(useNewChat.getState().target).toBeNull()
  })

  test('are looked for by name, and a whole number that is nobody’s can be written to', async () => {
    const asked = await openPeople({
      [LOOKUP]: { phone_number: '5511988887777', contact: null }
    })
    await screen.findByRole('button', { name: /Marcos Antunes/ })
    await search('mar')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Ana Souza/ })).toBeNull())
    expect(button(/Marcos Antunes/)).toBeOnTheScreen()
    // The letters are only for the whole list, and so is who is not in it.
    expect(headers()).not.toContain('M')
    expect(screen.queryByRole('button', { name: 'Novo contato' })).toBeNull()

    await search('zzz')
    expect(await screen.findByText('Nenhum resultado para “zzz”')).toBeOnTheScreen()

    await search('(11) 98888-7777')
    expect(await screen.findByText('Não está nos contatos')).toBeOnTheScreen()
    expect(button('Novo contato')).toBeOnTheScreen()
    await press(/\+55 11 98888 7777/)
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/conversa/nova'))
    expect(askedFor(asked, LOOKUP)[0]!.body).toEqual({
      phone_number: '+5511988887777',
      phone_number_country_code: 'BR'
    })
    expect(useNewChat.getState().target).toMatchObject({ contact: null, number: '+5511988887777' })
  })

  test('a number WhatsApp does not know is said, and another can be tried', async () => {
    await openPeople({
      [LOOKUP]: () => {
        throw new Refusal(400, 'Este número não está no WhatsApp')
      }
    })
    await search('11988887777')
    await userEvent.press(await screen.findByRole('button', { name: /\+55 11 98888 7777/ }))
    await waitFor(() => expect(toasts()).toEqual(['Este número não está no WhatsApp']))
    expect(router.replace).not.toHaveBeenCalled()
    expect(button(/\+55 11 98888 7777/)).toBeEnabled()
  })

  test('who may not list everyone has to look for somebody', async () => {
    const asked = await openPeople({ [PEOPLE]: page([]) }, ['conversations:write', 'contacts:read'])
    expect(
      await screen.findByText('Digite ao menos 3 caracteres para buscar um contato.')
    ).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Novo contato' })).toBeNull()
    // Nor register the number that was typed.
    await search('11988887777')
    expect(await screen.findByText(/^Nenhum resultado para/)).toBeOnTheScreen()
    expect(askedFor(asked, LOOKUP)).toEqual([])
  })

  test('the next page comes at the end, and a failure can be tried again', async () => {
    let works = false
    const asked = await openPeople({
      [PEOPLE]: ({ query }: Asked) => {
        if (query.page === '1') return page(people, true)
        if (!works) throw new Refusal(500, 'O banco de dados não respondeu')
        // One moved to the next page while they were being read.
        return page([marcos, person(7, 'Tereza')])
      }
    })
    await screen.findByRole('button', { name: /Marcos Antunes/ })
    await fireEvent(screen.getByTestId('pessoas'), 'endReached')
    expect(await screen.findByText('O banco de dados não respondeu')).toBeOnTheScreen()
    works = true
    await press('Tentar novamente')
    expect(await screen.findByRole('button', { name: /Tereza/ })).toBeOnTheScreen()
    expect(screen.getAllByRole('button', { name: /Marcos Antunes/ })).toHaveLength(1)
    expect(askedFor(asked, PEOPLE).map(({ query }) => query.page)).toEqual(['1', '2', '2'])
  })

  test('with more than one phone, chooses which one the message leaves from', async () => {
    useListChoice.setState({ inbox: 2 })
    const asked = await openPeople({
      'GET /api/v1/inboxes': [inbox, { ...inbox, id: 2, name: 'Plantão' }],
      'GET /api/v1/whatsapp/linked-device/2/ready': READY_NOW
    })
    // The one the list is showing.
    expect(button('Enviar por Plantão')).toBeSelected()
    await press('Enviar por WhatsApp do escritório')
    await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
    await waitFor(() => expect(router.replace).toHaveBeenCalled())
    expect(askedFor(asked, OPEN).map(({ query }) => query.inbox_id)).toEqual(['1'])
  })

  test('a phone that is stopped says why, and a template still goes', async () => {
    await openPeople({ [READY]: STOPPED })
    expect(await screen.findByRole('button', { name: 'Enviar modelo' })).toBeOnTheScreen()
    await press('Enviar modelo')
    expect(await screen.findByLabelText('Número de telefone')).toBeOnTheScreen()
    expect(screen.queryByLabelText(SEARCH)).toBeNull()
  })

  test('a message by template already begun is not lost behind them', async () => {
    useNewConversation.setState(({ whatsapp }) => ({
      channel: 'whatsapp',
      whatsapp: { ...whatsapp, number: '11988887777', firstName: 'Tereza' }
    }))
    signInAs(EVERYTHING)
    openWith()
    serve(common)
    await renderUi(<NewConversationScreen />)
    expect(await screen.findByDisplayValue('Tereza')).toBeOnTheScreen()
    expect(screen.queryByLabelText(SEARCH)).toBeNull()
  })

  describe('somebody new', () => {
    const write = () => button('Conversar')

    test('is asked a name and a whole number before the chat opens', async () => {
      const asked = await openPeople({
        [LOOKUP]: { phone_number: '5511988887777', contact: null }
      })
      await press('Novo contato')
      await screen.findByTestId('folha')
      expect(write()).toBeDisabled()
      await type('Nome', 'Tereza')
      await type('Número de telefone', '988887777')
      // There is no area code.
      expect(write()).toBeDisabled()
      await type('Número de telefone', '11988887777')
      await userEvent.press(write())
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/conversa/nova'))
      expect(useNewChat.getState().target).toMatchObject({
        contact: null,
        number: '+5511988887777',
        country: 'BR',
        firstName: 'Tereza'
      })
      // Nobody is registered before the first message.
      expect(asked.filter(({ what }) => what.startsWith('POST'))).toHaveLength(1)
    })

    test('begins with the number that was typed, and stays open when WhatsApp refuses it', async () => {
      await openPeople({
        [LOOKUP]: () => {
          throw new Refusal(400, 'Este número não está no WhatsApp')
        }
      })
      await search('11988887777')
      await screen.findByText('Não está nos contatos')
      await press('Novo contato')
      await screen.findByTestId('folha')
      expect(screen.getByLabelText('Número de telefone')).toHaveProp('value', '11988887777')
      await type('Nome', 'Tereza')
      await userEvent.press(write())
      await waitFor(() => expect(toasts()).toEqual(['Este número não está no WhatsApp']))
      expect(screen.getByDisplayValue('Tereza')).toBeOnTheScreen()
      expect(router.replace).not.toHaveBeenCalled()
    })
  })
})

describe('the empty chat', () => {
  const NOTICE = /^A primeira mensagem sai pelo WhatsApp do celular conectado/
  const FIELD = 'Digite uma mensagem'
  const known: ChatTarget = {
    inbox: 1,
    contact: marcos,
    number: marcos.phone_number!,
    country: 'BR',
    firstName: 'Marcos',
    lastName: 'Antunes'
  }
  const somebody: ChatTarget = {
    inbox: 1,
    contact: null,
    number: '+5511988887777',
    country: 'BR',
    firstName: 'Tereza',
    lastName: ''
  }

  async function openChat(target: ChatTarget, routes: Parameters<typeof serve>[0] = {}) {
    signInAs(EVERYTHING)
    openWith()
    useNewChat.setState({ target, text: '', doubt: null })
    const asked = serve({ ...common, ...routes })
    await renderUi(<NewChatScreen />)
    return asked
  }
  const conversation = (uuid: string) => ({
    pathname: '/conversa/[uuid]',
    params: { uuid, mensagem: undefined }
  })

  test('says which phone the first message leaves from, and sends it once', async () => {
    const asked = await openChat(known, { [CREATE]: { uuid: 'nova' } })
    expect(screen.getByText('Marcos Antunes')).toBeOnTheScreen()
    expect(screen.getByText('+55 11 90000 0106')).toBeOnTheScreen()
    expect(await screen.findByText(NOTICE)).toHaveTextContent(/WhatsApp do escritório/)
    // Neither a voice message nor a file begins a conversation.
    expect(screen.queryByRole('button', { name: /voz/i })).toBeNull()
    expect(button('Enviar')).toBeDisabled()

    await type(FIELD, ' Bom dia ')
    await press('Enviar')
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(conversation('nova')))
    expect(askedFor(asked, CREATE).map(({ body }) => body)).toEqual([
      { inbox_id: 1, agent_id: 7, whatsapp_text: 'Bom dia', contact_id: 6 }
    ])
    expect(useNewChat.getState()).toMatchObject({ target: null, text: '' })
  })

  test('somebody new is registered with the first message', async () => {
    const asked = await openChat(somebody, { [CREATE]: { uuid: 'nova' } })
    await type(FIELD, 'Bom dia')
    await press('Enviar')
    await waitFor(() => expect(router.replace).toHaveBeenCalled())
    expect(askedFor(asked, CREATE)[0]!.body).toMatchObject({
      first_name: 'Tereza',
      last_name: '',
      phone_number: '+5511988887777',
      phone_number_country_code: 'BR'
    })
  })

  test('what is refused stays written, and one that already exists is opened', async () => {
    let refusal = new Refusal(400, 'O WhatsApp recusou a mensagem')
    await openChat(known, {
      [CREATE]: () => {
        throw refusal
      }
    })
    await type(FIELD, 'Bom dia')
    await press('Enviar')
    await waitFor(() => expect(toasts()).toEqual(['O WhatsApp recusou a mensagem']))
    expect(screen.getByLabelText(FIELD)).toHaveProp('value', 'Bom dia')
    expect(useNewChat.getState().doubt).toBeNull()

    refusal = new Refusal(409, 'Este contato já tem uma conversa aberta', {
      conversation_uuid: 'antiga'
    })
    await press('Enviar')
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(conversation('antiga')))
  })

  test('when the answer is lost it looks for the conversation, and never sends by itself again', async () => {
    let created = false
    const asked = await openChat(known, {
      [CREATE]: () => {
        throw new Dropped()
      },
      [OPEN]: () => ({ exists: created, uuid: created ? 'criada' : '' })
    })
    await type(FIELD, 'Bom dia')
    await press('Enviar')
    const check = await screen.findByRole('button', { name: 'Conferir' }, { timeout: 8000 })
    expect(askedFor(asked, CREATE)).toHaveLength(1)
    created = true
    await userEvent.press(check)
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(conversation('criada')))
    expect(askedFor(asked, CREATE)).toHaveLength(1)
  }, 15_000)

  test('a phone that is stopped says why, and leads to a template for the same person', async () => {
    await openChat(somebody, { [READY]: STOPPED })
    await userEvent.press(await screen.findByRole('button', { name: /Enviar modelo/ }))
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/nova-conversa',
      params: { contato: undefined, por: 'modelo' }
    })
    expect(useNewConversation.getState()).toMatchObject({
      channel: 'whatsapp',
      whatsapp: { contact: null, number: '+5511988887777', firstName: 'Tereza' }
    })
  })

  test('a template goes also while the phone sends', async () => {
    await openChat(known)
    await screen.findByText(NOTICE)
    await press('Mais')
    await userEvent.press(await screen.findByRole('button', { name: 'Enviar modelo' }))
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/nova-conversa',
        params: { contato: '6', por: 'modelo' }
      })
    )
  })

  test('closed before the answer, it says when the conversation was created', async () => {
    let answer = (_: unknown) => {}
    await openChat(known, { [CREATE]: () => new Promise((resolve) => (answer = resolve)) })
    await type(FIELD, 'Bom dia')
    await press('Enviar')
    await waitFor(() => expect(useNewChat.getState().doubt).not.toBeNull())
    await screen.unmount()
    await act(async () => answer({ uuid: 'nova' }))
    await waitFor(() => expect(toasts()).toEqual(['A conversa foi criada.']))
    expect(router.replace).not.toHaveBeenCalled()
    expect(useNewChat.getState().target).toBeNull()
  })
})
