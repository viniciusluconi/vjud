import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { guard, openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { discardDraft, useNewConversation } from './draft'
import { NewConversationScreen } from './NewConversationScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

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

async function writeEmail() {
  await screen.findByLabelText('Para')
  await type('Para', 'novo@exemplo.invalid')
  await type('Primeiro nome', 'Tereza')
  await type('Assunto', 'Prazo')
  await type('Digite uma mensagem', 'Bom dia')
}

beforeEach(() => {
  discardDraft()
  useToasts.setState({ items: [] })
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

test('what is missing is said in the fields, and nothing is sent', async () => {
  const asked = serve(common)
  await openScreen()
  await screen.findByLabelText('Para')
  await press('Enviar')
  expect(screen.getByText('O assunto não pode estar vazio')).toBeOnTheScreen()
  expect(screen.getByText('A mensagem não pode estar vazia')).toBeOnTheScreen()
  expect(creations(asked)).toEqual([])
})

test('when the answer is lost, looks for the conversation and opens it instead of sending again', async () => {
  const asked = serve({
    ...common,
    [CREATE]: () => {
      throw new Dropped()
    },
    [SEARCH]: () => ({
      results: [
        {
          uuid: 'criada',
          inbox_name: email.name,
          subject: 'Prazo - #131',
          created_at: new Date().toISOString()
        }
      ]
    })
  })
  await openScreen()
  await writeEmail()
  await press('Enviar')
  await waitFor(() => expect(router.replace).toHaveBeenCalled(), { timeout: 4000 })
  expect(creations(asked)).toHaveLength(1)
  expect(useToasts.getState().items.map((item) => item.text)).toEqual([])
})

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

test('writes by WhatsApp to a contact found by name, with the template filled in', async () => {
  const asked = serve({ ...common, [CREATE]: { uuid: 'nova' } })
  await openScreen()
  await userEvent.press(await screen.findByRole('tab', { name: 'WhatsApp' }))
  await type('Número de telefone', 'marcos')
  await userEvent.press(await screen.findByRole('menuitem', { name: /Marcos Antunes/ }))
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
    contact_id: 6
  })
})

test('a contact who already talks in the inbox leads to that conversation', async () => {
  serve({ ...common, [OPEN]: { exists: true, uuid: 'antiga' } })
  await openScreen({ contato: '6' })
  await userEvent.press(await screen.findByRole('tab', { name: 'WhatsApp' }))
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
  await userEvent.press(await screen.findByRole('tab', { name: 'WhatsApp' }))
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
  await screen.findByDisplayValue('marcos@exemplo.invalid')
  expect(guard).toBeNull()

  await type('Assunto', 'Prazo')
  const repeat = jest.fn()
  await act(async () => guard!({ repeat }))
  await userEvent.press(screen.getByRole('menuitem', { name: 'Guardar rascunho' }))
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
  expect(await screen.findByDisplayValue('marcos@exemplo.invalid')).toBeOnTheScreen()
  expect(screen.queryByDisplayValue('Só para você')).toBeNull()
})

test('who may not register contacts only writes to the ones there are', async () => {
  serve(common)
  await openScreen({}, ['conversations:write', 'contacts:read'])
  await userEvent.press(await screen.findByRole('tab', { name: 'WhatsApp' }))
  expect(screen.getByText(/Escolha um contato da lista/)).toBeOnTheScreen()
  expect(screen.queryByLabelText('Primeiro nome')).toBeNull()
})

test('without permission to begin conversations, says so', async () => {
  const asked = serve({})
  await openScreen({}, ['conversations:read'])
  expect(screen.getByText('Permissão negada')).toBeOnTheScreen()
  expect(asked).toEqual([])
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
    await userEvent.press(await screen.findByRole('menuitem', { name: 'Deixar mais formal' }))
    await waitFor(() => expect(text()).toHaveProp('value', 'Prezada *Tereza*, bom dia.'))
    expect(asked.find(({ what }) => what === COMPLETION)?.body).toEqual({
      prompt_key: 'make_professional',
      content: '<p>Bom dia</p>'
    })
    expect(creations(asked)).toEqual([])
  })
})
