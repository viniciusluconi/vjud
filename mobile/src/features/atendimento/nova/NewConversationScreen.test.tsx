import { act, fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native'
import * as DocumentPicker from 'expo-document-picker'
import { TextInput, type TextInputProps } from 'react-native'

import { ApiError } from '@/api/errors'
import type { Media } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { guard, openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { uploadFile } from '../compositor/upload'
import { discardDraft, editEmail, useNewConversation } from './draft'
import { NewConversationScreen } from './NewConversationScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('../compositor/upload', () => ({
  keepFile: jest.fn(async (file: object) => file),
  uploadFile: jest.fn()
}))
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))

/** The fields the person was taken to. React Native's field for the tests does not say which has the keyboard. */
const visited: string[] = []
Object.assign(TextInput.prototype, {
  setSelection: jest.fn(),
  focus(this: { props: TextInputProps }) {
    visited.push(this.props.accessibilityLabel!)
  }
})

const CREATE = 'POST /api/v1/conversations'
const SEARCH = 'GET /api/v1/search/conversations'
const OPEN = 'GET /api/v1/whatsapp/contacts/6/open-conversation'

const email = {
  id: 3,
  name: 'E-mail do escritório',
  channel: 'email',
  enabled: true,
  from: 'contato@exemplo.invalid',
  aliases: []
}
const whatsApp = { ...email, id: 1, name: 'WhatsApp do escritório', channel: 'whatsapp', from: '' }
const contact = {
  id: 6,
  first_name: 'Marcos',
  last_name: 'Antunes',
  email: 'marcos@exemplo.invalid',
  phone_number: '11900000101',
  phone_number_country_code: 'BR',
  external_user_id: null
}
const template = {
  id: 11,
  name: 'retomar_atendimento',
  language: 'pt_BR',
  status: 'APPROVED',
  category: 'UTILITY',
  component_types: ['BODY'],
  body_content: 'Olá, {{1}}!',
  buttons: []
}

const common = {
  'GET /api/v1/inboxes': [email, whatsApp],
  'GET /api/v1/settings/general': {},
  'GET /api/v1/agents/compact': [],
  'GET /api/v1/teams/compact': [],
  'GET /api/v1/contacts/6': contact,
  'GET /api/v1/contacts/search': [contact],
  'GET /api/v1/whatsapp/templates': [template],
  [OPEN]: { exists: false, uuid: '' }
}

const EVERYTHING = ['conversations:write', 'contacts:read', 'contacts:write']
const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text)
const press = (name: string | RegExp) => userEvent.press(screen.getByRole('button', { name }))
const creations = (asked: Asked[]) => asked.filter(({ what }) => what === CREATE)

async function openScreen(params: Record<string, string> = {}, permissions = EVERYTHING) {
  signInAs(permissions)
  openWith(params)
  await renderUi(<NewConversationScreen />)
}

/** Somebody who is not a contact yet, by the address typed in the search. */
async function chooseNew() {
  await screen.findByLabelText('Para')
  await type('Para', 'novo@exemplo.invalid')
  await userEvent.press(await screen.findByRole('button', { name: /Novo contato/ }))
}

async function writeEmail() {
  await chooseNew()
  await type('Primeiro nome', 'Tereza')
  await type('Assunto', 'Prazo')
  await type('Digite uma mensagem', 'Bom dia')
}

beforeEach(() => {
  discardDraft()
  useToasts.setState({ items: [] })
  visited.length = 0
})

afterEach(() => jest.useRealTimers())

test('sends an e-mail once, forgets the draft and opens the conversation', async () => {
  const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() => expect(router.replace).toHaveBeenCalled())
  expect(router.replace).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'nova', mensagem: undefined }
  })
  expect(creations(asked)).toHaveLength(1)
  expect(creations(asked)[0]!.body).toMatchObject({
    inbox_id: 3,
    contact_email: 'novo@exemplo.invalid',
    first_name: 'Tereza',
    agent_id: 7
  })
  expect(useNewConversation.getState().email.subject).toBe('')
})

test('what is missing is said in the fields, the first one is shown, and nothing is sent', async () => {
  const asked = serve(common)
  await openScreen()
  await chooseNew()
  await press('Enviar')
  expect(screen.getByText('Escreva o primeiro nome.')).toBeOnTheScreen()
  expect(screen.getByText('O assunto não pode estar vazio')).toBeOnTheScreen()
  expect(screen.getByText('A mensagem não pode estar vazia')).toBeOnTheScreen()
  expect(visited).toEqual(['Primeiro nome'])

  await type('Primeiro nome', 'Tereza')
  await press('Enviar')
  expect(visited).toEqual(['Primeiro nome', 'Assunto'])
  expect(creations(asked)).toEqual([])
})

test('who may not read contacts writes the address in the form', async () => {
  const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
  await openScreen({}, ['conversations:write'])
  await screen.findByLabelText('Para')
  await press('Enviar')
  expect(visited).toEqual(['Para'])
  await type('Para', 'novo@exemplo.invalid')
  await type('Primeiro nome', 'Tereza')
  await type('Assunto', 'Prazo')
  await type('Digite uma mensagem', 'Bom dia')
  await press('Enviar')
  await waitFor(() => expect(creations(asked)).toHaveLength(1))
  expect(creations(asked)[0]!.body).toMatchObject({ contact_email: 'novo@exemplo.invalid' })
})

test('somebody else can be chosen without losing what was written', async () => {
  serve(common)
  await openScreen()
  await writeEmail()
  await press('Para')
  expect(screen.getByLabelText('Para')).toHaveProp('value', 'novo@exemplo.invalid')
  await press('Cancelar')
  expect(screen.getByLabelText('Primeiro nome')).toHaveProp('value', 'Tereza')

  await press('Para')
  await type('Para', 'marcos')
  await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
  expect(screen.getByText('marcos@exemplo.invalid')).toBeOnTheScreen()
  expect(screen.queryByLabelText('Primeiro nome')).toBeNull()
  expect(screen.getByLabelText('Assunto')).toHaveProp('value', 'Prazo')
})

describe('a file of the e-mail', () => {
  const upload = jest.mocked(uploadFile)
  const contract = { name: 'contrato.pdf', uri: 'file:///contrato.pdf', size: 1000 }

  async function attach() {
    jest
      .mocked(DocumentPicker.getDocumentAsync)
      .mockResolvedValue({ canceled: false, assets: [contract] } as never)
    await press('Anexar arquivo')
    await userEvent.press(await screen.findByRole('button', { name: 'Documento' }))
  }
  const failed = () => screen.findByRole('button', { name: /^contrato.pdf, Tente novamente/ })

  test('the message does not go without one that did not get there, and takes it along when it does', async () => {
    upload.mockRejectedValue(new ApiError('offline', 'Sem conexão'))
    const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
    await openScreen()
    await writeEmail()
    await attach()
    await failed()
    await press('Enviar')
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2))
    await failed()
    expect(creations(asked)).toEqual([])

    upload.mockResolvedValue({ id: 41, filename: contract.name } as Media)
    await press('Enviar')
    await waitFor(() => expect(creations(asked)).toMatchObject([{ body: { attachments: [41] } }]))
  })

  test('one that did not get there can be taken out', async () => {
    upload.mockRejectedValue(new ApiError('offline', 'Sem conexão'))
    const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
    await openScreen()
    await writeEmail()
    await attach()
    await failed()
    await press('Remover anexo: contrato.pdf')
    await press('Enviar')
    await waitFor(() => expect(creations(asked)).toMatchObject([{ body: { attachments: [] } }]))
  })

  test('closed while it waits for one, the form does not send anything by itself', async () => {
    let arrive: (media: Media) => void = () => undefined
    upload.mockImplementation(() => new Promise((resolve) => (arrive = resolve)))
    const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
    await openScreen()
    await writeEmail()
    await attach()
    await screen.findByText('contrato.pdf')
    await press('Enviar')
    await screen.unmount()
    await act(async () => arrive({ id: 41, filename: contract.name } as Media))
    expect(creations(asked)).toEqual([])
    expect(useNewConversation.getState().email).toMatchObject({
      subject: 'Prazo',
      files: [{ media: { id: 41 } }]
    })
  })
})

test('a macro shows what it writes before it is used, and asks before it takes the place of the text', async () => {
  const asked = serve({
    ...common,
    'GET /api/v1/macros/search': [
      {
        id: 1,
        name: 'Boas-vindas',
        actions: [{ type: 'add_tags', value: ['novo'], display_value: [] }],
        has_message_content: true
      }
    ],
    'GET /api/v1/macros/1': { message_content: '<p>Seja bem-vinda!</p>' }
  })
  await openScreen({}, [...EVERYTHING, 'conversations:update_tags'])
  await writeEmail()
  await press('Aplicar macro')
  await userEvent.press(await screen.findByRole('button', { name: 'Boas-vindas' }))
  expect(await screen.findByText('Seja bem-vinda!')).toBeOnTheScreen()
  expect(asked.find(({ what }) => what.endsWith('/macros/search'))?.query).toEqual({
    view: 'starting_conversation'
  })
  const sheet = within(screen.getByTestId('folha'))
  await userEvent.press(sheet.getByRole('button', { name: 'Aplicar macro' }))
  await userEvent.press(await screen.findByRole('button', { name: 'Substituir' }))
  await waitFor(() =>
    expect(screen.getByLabelText('Digite uma mensagem')).toHaveProp('value', 'Seja bem-vinda!')
  )
  expect(screen.getByText('novo')).toBeOnTheScreen()
})

test('a search for contacts that failed says so, and can be made again', async () => {
  let works = false
  serve({
    ...common,
    'GET /api/v1/contacts/search': () => {
      if (!works) throw new Refusal(500, 'O banco de dados não respondeu')
      return [contact]
    }
  })
  await openScreen()
  await screen.findByLabelText('Para')
  await type('Para', 'marcos')
  expect(await screen.findByText('O banco de dados não respondeu')).toBeOnTheScreen()
  works = true
  await press('Tentar novamente')
  await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
  expect(screen.getByRole('button', { name: 'Para' })).toHaveAccessibilityValue({
    text: 'Marcos Antunes, marcos@exemplo.invalid'
  })
})

/** A conversation as the search finds it, about the same thing and begun just now. */
const theOne = (uuid: string) => ({
  uuid,
  inbox_name: email.name,
  subject: 'Prazo - #131',
  created_at: new Date().toISOString()
})

test('when the answer is lost, looks for the conversation and opens it instead of sending again', async () => {
  const asked: Asked[] = serve({
    ...common,
    [CREATE]: () => {
      throw new Dropped()
    },
    [SEARCH]: () => ({ results: creations(asked).length ? [theOne('criada')] : [] })
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() => expect(router.replace).toHaveBeenCalled(), { timeout: 4000 })
  expect(creations(asked)).toHaveLength(1)
  expect(useToasts.getState().items.map((item) => item.text)).toEqual([])
})

test('a conversation begun a moment before about the same thing is not taken for the one that was lost', async () => {
  const asked = serve({
    ...common,
    [CREATE]: () => {
      throw new Dropped()
    },
    [SEARCH]: { results: [theOne('anterior')] }
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  expect(
    await screen.findByText(/confira antes de enviar de novo/, {}, { timeout: 8000 })
  ).toBeOnTheScreen()
  expect(creations(asked)).toHaveLength(1)
  expect(router.replace).not.toHaveBeenCalled()
  // What was written is still there.
  expect(useNewConversation.getState().email).toMatchObject({ subject: 'Prazo' })
}, 15_000)

test('a conversation nobody finds is only sent again when the person insists', async () => {
  const asked = serve({
    ...common,
    [CREATE]: () => {
      throw new Dropped()
    },
    [SEARCH]: { results: [] }
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  expect(
    await screen.findByText(/confira antes de enviar de novo/, {}, { timeout: 8000 })
  ).toBeOnTheScreen()
  expect(creations(asked)).toHaveLength(1)

  await press('Enviar')
  expect(await screen.findByText('Enviar outra vez?')).toBeOnTheScreen()
  await press('Cancelar')
  expect(creations(asked)).toHaveLength(1)
}, 15_000)

test('while it is being sent nothing takes the form away: neither the search nor the other kind', async () => {
  let answer = (_: unknown) => {}
  const asked = serve({
    ...common,
    [CREATE]: () => new Promise((resolve) => (answer = resolve)),
    [SEARCH]: { results: [] }
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() => expect(creations(asked)).toHaveLength(1))
  expect(screen.getByRole('button', { name: 'Para' })).toBeDisabled()
  await userEvent.press(screen.getByRole('button', { name: 'WhatsApp' }))
  expect(useNewConversation.getState().channel).toBe('email')
  await act(async () => answer({ uuid: 'nova' }))
  await waitFor(() => expect(router.replace).toHaveBeenCalled())
})

test('closed before the answer, it opens again in doubt, and only goes when the person insists', async () => {
  let answer = (_: unknown) => {}
  const asked = serve({
    ...common,
    [CREATE]: () => new Promise((resolve) => (answer = resolve)),
    [SEARCH]: { results: [] }
  })
  const inDoubt = () => screen.queryByText(/confira antes de enviar de novo/)
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() => expect(creations(asked)).toHaveLength(1))
  expect(inDoubt()).toBeNull()
  await screen.unmount()

  await openScreen()
  await waitFor(() => expect(inDoubt()).toBeOnTheScreen())
  await press('Enviar')
  expect(await screen.findByText('Enviar outra vez?')).toBeOnTheScreen()
  expect(creations(asked)).toHaveLength(1)
  await act(async () => answer({ uuid: 'nova' }))
})

test('what the server refuses is not in doubt', async () => {
  const asked = serve({
    ...common,
    [CREATE]: () => {
      throw new Refusal(400, 'Endereço recusado')
    }
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() =>
    expect(useToasts.getState().items.map((item) => item.text)).toEqual(['Endereço recusado'])
  )
  expect(screen.queryByText(/confira antes de enviar de novo/)).toBeNull()
  expect(useNewConversation.getState().email).toMatchObject({ subject: 'Prazo', doubt: null })
  expect(creations(asked)).toHaveLength(1)
})

test('closed while it was being sent, the form says when the conversation was created', async () => {
  let answer = (_: unknown) => {}
  serve({ ...common, [CREATE]: () => new Promise((resolve) => (answer = resolve)) })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await screen.unmount()
  await act(async () => answer({ uuid: 'nova' }))
  await waitFor(() =>
    expect(useToasts.getState().items.map((item) => item.text)).toEqual(['A conversa foi criada.'])
  )
  expect(router.replace).not.toHaveBeenCalled()
})

test('a late answer does not erase what was begun after the one that was sent', async () => {
  let answer: (body: object) => void = () => undefined
  serve({ ...common, [CREATE]: () => new Promise((resolve) => (answer = resolve)) })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await screen.unmount()
  discardDraft()
  await act(async () => editEmail({ to: 'outro@exemplo.invalid', subject: 'Outro assunto' }))
  await act(async () => answer({ uuid: 'nova' }))
  await waitFor(() => expect(useToasts.getState().items).toHaveLength(1))
  expect(useNewConversation.getState().email.subject).toBe('Outro assunto')
})

test('writes by WhatsApp to a contact found by name, with the template filled in', async () => {
  const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
  await openScreen()
  await userEvent.press(await screen.findByRole('button', { name: 'WhatsApp' }))
  await type('Número de telefone', 'marcos')
  await userEvent.press(await screen.findByRole('button', { name: /Marcos Antunes/ }))
  await userEvent.press(await screen.findByRole('button', { name: /retomar_atendimento/ }))
  expect(screen.getByRole('button', { name: 'Enviar modelo' })).toBeDisabled()
  await type('{{1}} Corpo', 'Marcos')
  expect(screen.getByText('Olá, Marcos!')).toBeOnTheScreen()
  await press('Enviar modelo')
  await waitFor(() => expect(router.replace).toHaveBeenCalled())
  expect(creations(asked)[0]!.body).toEqual({
    inbox_id: 1,
    team_id: null,
    agent_id: 7,
    whatsapp_template_id: 11,
    whatsapp_template_params: { 'body:1': 'Marcos' },
    attachments: [],
    contact_id: 6
  })
})

test('a template with a PDF over the text asks for the file, and takes it along', async () => {
  const invoice = { name: 'fatura.pdf', uri: 'file:///fatura.pdf', size: 1000 }
  const pick = (asset: object | null) =>
    jest
      .mocked(DocumentPicker.getDocumentAsync)
      .mockResolvedValue({ canceled: !asset, assets: asset && [asset] } as never)
  const upload = jest.mocked(uploadFile)
  upload.mockResolvedValue({ id: 52, filename: invoice.name, size: invoice.size } as Media)
  const asked = serve({
    ...common,
    'GET /api/v1/whatsapp/templates': [{ ...template, header_type: 'DOCUMENT' }],
    [CREATE]: { uuid: 'nova' }
  })
  await openScreen({ contato: '6' })
  await userEvent.press(await screen.findByRole('button', { name: 'WhatsApp' }))
  await userEvent.press(await screen.findByRole('button', { name: /retomar_atendimento/ }))
  await type('{{1}} Corpo', 'Marcos')
  expect(screen.getByRole('button', { name: 'Enviar modelo' })).toBeDisabled()

  // Neither giving up nor something else puts a file there.
  pick(null)
  await press('Anexar arquivo (PDF)')
  pick({ ...invoice, name: 'casa.jpg' })
  await press('Anexar arquivo (PDF)')
  await waitFor(() =>
    expect(useToasts.getState().items.map((item) => item.text)).toEqual([
      'Tipo de arquivo não permitido'
    ])
  )
  expect(upload).not.toHaveBeenCalled()

  pick(invoice)
  await press('Anexar arquivo (PDF)')
  await userEvent.press(await screen.findByRole('button', { name: 'Remover anexo: fatura.pdf' }))
  expect(screen.getByRole('button', { name: 'Enviar modelo' })).toBeDisabled()
  await press('Anexar arquivo (PDF)')
  await screen.findByRole('button', { name: 'Remover anexo: fatura.pdf' })
  await press('Enviar modelo')
  await waitFor(() => expect(creations(asked)).toHaveLength(1))
  expect(creations(asked)[0]!.body).toMatchObject({
    whatsapp_template_id: 11,
    whatsapp_template_params: { 'body:1': 'Marcos' },
    attachments: [52]
  })
})

test('a contact who already talks in the inbox leads to that conversation', async () => {
  serve({ ...common, [OPEN]: { exists: true, uuid: 'antiga' } })
  await openScreen({ contato: '6' })
  await userEvent.press(await screen.findByRole('button', { name: 'WhatsApp' }))
  expect(await screen.findByText(/já tem uma conversa aberta/)).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Enviar modelo' })).toBeNull()
  await press('Abrir conversa')
  expect(router.replace).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'antiga', mensagem: undefined }
  })
})

test('a conversation the server refuses to repeat is opened', async () => {
  serve({
    ...common,
    [CREATE]: () => {
      throw new Refusal(409, 'Este contato já tem uma conversa aberta', {
        conversation_uuid: 'antiga'
      })
    }
  })
  await openScreen({ contato: '6' })
  await userEvent.press(await screen.findByRole('button', { name: 'WhatsApp' }))
  await userEvent.press(await screen.findByRole('button', { name: /retomar_atendimento/ }))
  await type('{{1}} Corpo', 'Marcos')
  await press('Enviar modelo')
  await waitFor(() =>
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/conversa/[uuid]',
      params: { uuid: 'antiga', mensagem: undefined }
    })
  )
})

test('closing asks what to do with what was written, and a contact alone is not asked about', async () => {
  serve(common)
  await openScreen({ contato: '6' })
  await screen.findByText('marcos@exemplo.invalid')
  expect(guard).toBeNull()

  await type('Assunto', 'Prazo')
  const repeat = jest.fn()
  await act(async () => guard!({ repeat }))
  await userEvent.press(screen.getByRole('button', { name: 'Guardar rascunho' }))
  await waitFor(() => expect(repeat).toHaveBeenCalled())
  expect(useNewConversation.getState().email.subject).toBe('Prazo')
})

test('a draft for somebody else never goes to the contact that was opened', async () => {
  serve(common)
  useNewConversation.setState(({ email: draft }) => ({
    email: { ...draft, to: 'outra@exemplo.invalid', firstName: 'Tereza', text: 'Só para você' }
  }))
  await openScreen({ contato: '6' })
  expect(await screen.findByText(/Há um rascunho para outra@exemplo.invalid/)).toBeOnTheScreen()
  await press('Descartar e continuar')
  expect(await screen.findByText('marcos@exemplo.invalid')).toBeOnTheScreen()
  expect(screen.queryByDisplayValue('Só para você')).toBeNull()
})

test('who may not register contacts only writes to the ones there are', async () => {
  serve(common)
  await openScreen({}, ['conversations:write', 'contacts:read'])
  await userEvent.press(await screen.findByRole('button', { name: 'WhatsApp' }))
  expect(screen.getByText(/Escolha um contato da lista/)).toBeOnTheScreen()
  await type('Número de telefone', '11 90000-7777')
  await screen.findByRole('button', { name: /Marcos Antunes/ })
  expect(screen.queryByRole('button', { name: /Novo contato/ })).toBeNull()
})

describe('formatting the text of an e-mail', () => {
  const COMPLETION = 'POST /api/v1/ai/completion'
  const text = () => screen.getByLabelText('Digite uma mensagem')

  /** As when a word is chosen with the finger. */
  const select = (start: number, end: number) =>
    fireEvent(text(), 'selectionChange', { nativeEvent: { selection: { start, end } } })

  test('what is selected goes in bold, and the other buttons come back afterwards', async () => {
    const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
    await openScreen()
    await writeEmail()
    expect(screen.queryByRole('button', { name: 'Negrito' })).toBeNull()
    await select(0, 3)
    await press('Negrito')
    expect(text()).toHaveProp('value', '*Bom* dia')
    await select(9, 9)
    expect(screen.getByRole('button', { name: 'Anexar arquivo' })).toBeOnTheScreen()
    await press('Enviar')
    await waitFor(() => expect(creations(asked)).toHaveLength(1))
    expect(creations(asked)[0]!.body?.content).toContain('<strong>Bom</strong> dia')
  })

  test('the AI writes the text again, and nothing leaves by itself', async () => {
    const asked = serve({
      ...common,
      'GET /api/v1/ai/prompts': [{ id: 1, key: 'make_professional', title: 'Make professional' }],
      [COMPLETION]: '<p>Prezada <strong>Tereza</strong>, bom dia.</p>'
    })
    await openScreen()
    await writeEmail()
    await select(0, 7)
    await press('Reescrever com IA')
    await userEvent.press(await screen.findByRole('button', { name: 'Deixar mais formal' }))
    await waitFor(() => expect(text()).toHaveProp('value', 'Prezada *Tereza*, bom dia.'))
    expect(asked.find(({ what }) => what === COMPLETION)?.body).toEqual({
      prompt_key: 'make_professional',
      content: '<p>Bom dia</p>'
    })
    expect(creations(asked)).toEqual([])
  })
})
