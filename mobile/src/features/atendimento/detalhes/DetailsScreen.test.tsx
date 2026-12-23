import { fireEvent, screen, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type { Conversation, CustomAttribute } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { CONTACT_ID, contactRecord, conversationOf } from '../../../../testes/contatos'
import { openOptions, renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Refusal, serve } from '../../../../testes/server'
import { conversationQuery } from '../queries'
import { DetailsScreen } from './DetailsScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/arquivos/files', () => ({
  shareFile: jest.fn(async () => undefined),
  openFile: jest.fn()
}))

const UUID = 'c1'
const PATH = `/api/v1/conversations/${UUID}`

const agent = (id: number, first_name: string) => ({
  id,
  type: 'agent',
  first_name,
  last_name: '',
  enabled: true,
  avatar_url: null,
  availability_status: 'online'
})

const clientKind = {
  id: 1,
  name: 'Tipo de cliente',
  key: 'tipo',
  applies_to: 'contact',
  data_type: 'list',
  values: ['Cliente', 'Devedor']
} as CustomAttribute

const ALL = [
  'contacts:read',
  'contacts:write',
  'contact_notes:read',
  'messages:read',
  'conversations:update_user_assignee',
  'conversations:update_team_assignee',
  'conversations:update_priority',
  'conversations:update_tags'
]

async function open(
  permissions: string[],
  routes: Record<string, unknown> = {},
  change: Partial<Conversation> = {}
) {
  signInAs(permissions)
  useToasts.setState({ items: [] })
  openWith({ uuid: UUID })
  const asked = serve({
    [`GET ${PATH}`]: conversationOf(UUID, change),
    [`GET ${PATH}/shared-media`]: { files: [], links: [] },
    [`GET /api/v1/contacts/${CONTACT_ID}/notes`]: [],
    'GET /api/v1/agents/compact': [agent(8, 'Rafael'), agent(7, 'Helena')],
    'GET /api/v1/teams/compact': [{ id: 1, name: 'Cível', emoji: '⚖️' }],
    'GET /api/v1/tags': [{ id: 1, name: 'acordo' }],
    'GET /api/v1/priorities': [{ id: 1, name: 'High' }],
    'GET /api/v1/settings/general': {},
    'GET /api/v1/custom-attributes': [],
    'GET /api/v1/context-links/active': [],
    ...routes
  })
  await renderUi(<DetailsScreen />)
  await screen.findByText('+55 11 90000 0101')
  await screen.findByText('Informações')
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
const notices = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)
const detail = () => queryClient.getQueryData(conversationQuery(UUID).queryKey)

test('who may only see the conversation sees who takes care of it, and nothing to change', async () => {
  const asked = await open([], {}, { assigned_user_id: 8, assignee: agent(8, 'Rafael') as never })
  expect(screen.getByText('Rafael')).toBeOnTheScreen()
  for (const name of [/^Agente/, /^Equipe/, /^Prioridade/, 'Editar contato', 'Contato'])
    expect(screen.queryByRole('button', { name })).toBeNull()
  for (const text of ['Mídia, links e docs', 'Notas', 'Selecionar etiquetas', 'Baixar transcrição'])
    expect(screen.queryByText(text)).toBeNull()
  // What the person may not read is not asked for.
  expect(asked.map(({ what }) => what)).not.toEqual(
    expect.arrayContaining([expect.stringMatching(/shared-media|notes/)])
  )
})

test('choosing an agent shows them once the server took it, with who is choosing first in the list', async () => {
  const asked = await open(ALL, { [`PUT ${PATH}/assignee/user`]: true })
  await press('Agente, Nenhum')
  await screen.findByRole('button', { name: 'Rafael' })
  expect(openOptions()).toEqual(['Nenhum', 'Helena (Você)', 'Rafael'])
  await fireEvent.press(screen.getByRole('button', { name: 'Rafael' }))
  expect(await screen.findByRole('button', { name: 'Agente, Rafael' })).toBeOnTheScreen()
  expect(asked.at(-1)).toMatchObject({
    what: `PUT ${PATH}/assignee/user`,
    body: { assignee_id: 8 }
  })
})

test('the list of agents says who is away', async () => {
  await open(ALL, {
    'GET /api/v1/agents/compact': [
      agent(7, 'Helena'),
      { ...agent(8, 'Rafael'), availability_status: 'away_and_reassigning' },
      { ...agent(9, 'Íris'), type: 'ai_assistant' }
    ]
  })
  await press('Agente, Nenhum')
  expect(await screen.findByHintText('Ausente')).toHaveAccessibleName('Rafael')
  expect(screen.getByHintText('Online')).toHaveAccessibleName('Helena (Você)')
})

test('an agent the server refuses is not shown as chosen, and the reason is told', async () => {
  await open(ALL, {
    [`PUT ${PATH}/assignee/user`]: () => {
      throw new Refusal(400, 'Este agente está ausente e não está recebendo conversas.')
    }
  })
  await press('Agente, Nenhum')
  await fireEvent.press(await screen.findByRole('button', { name: 'Rafael' }))
  await waitFor(() => expect(notices()[0]).toMatch(/^error: Este agente está ausente/))
  expect(button('Agente, Nenhum')).toBeOnTheScreen()
})

test('a tag taken off comes back when the server refuses', async () => {
  await open(
    ALL,
    {
      [`POST ${PATH}/tags`]: () => {
        throw new Refusal(500, 'Algo deu errado')
      }
    },
    { tags: ['acordo', 'urgente'] }
  )
  await press('Remover: urgente')
  await waitFor(() => expect(notices()).toEqual(['error: Algo deu errado']))
  expect(screen.getByText('urgente')).toBeOnTheScreen()
  expect(detail()?.tags).toEqual(['acordo', 'urgente'])
})

test("a list's field is chosen among its values, and can be taken off", async () => {
  const asked = await open(
    ALL,
    {
      'GET /api/v1/custom-attributes': [clientKind],
      [`PUT ${PATH}/contacts/custom-attributes`]: true
    },
    { contact: contactRecord({ custom_attributes: { tipo: 'Cliente' } }) }
  )
  await fireEvent.press(await screen.findByRole('button', { name: 'Editar: Tipo de cliente' }))
  await fireEvent.press(await screen.findByRole('button', { name: 'Nenhum' }))
  expect(await screen.findByText('Definir')).toBeOnTheScreen()
  expect(asked.at(-1)?.body).toEqual({ tipo: null })
  expect(notices()).toEqual(['success: Alterações salvas'])
})

test('a list that could not be read is not taken for nothing', async () => {
  let broken = true
  const failing = (list: unknown) => () => {
    if (broken) throw new Refusal(500, 'Algo deu errado')
    return list
  }
  await open(
    ALL,
    {
      'GET /api/v1/teams/compact': failing([{ id: 1, name: 'Cível', emoji: '⚖️' }]),
      'GET /api/v1/custom-attributes': failing([clientKind])
    },
    { assigned_team_id: 1 }
  )
  await screen.findByRole('button', { name: 'Equipe, Não foi possível carregar' })
  expect(screen.getByText('Atributos personalizados')).toBeOnTheScreen()
  broken = false
  await press('Tentar novamente')
  expect(await screen.findByRole('button', { name: 'Editar: Tipo de cliente' })).toBeOnTheScreen()
  expect(screen.queryByText('Algo deu errado')).toBeNull()
  // Opening the list asks for it again, and gives the row its name.
  await press('Equipe, Não foi possível carregar')
  expect(await screen.findByRole('button', { name: 'Equipe, ⚖️ Cível' })).toBeOnTheScreen()
})

test('how much is left to answer is written, and what is known is read with its name', async () => {
  await open(
    [],
    { [`GET ${PATH}/page-visits`]: [] },
    {
      inbox_channel: 'livechat',
      contact: contactRecord({ email: null }),
      first_response_deadline_at: new Date(Date.now() + 5.5 * 60 * 60_000).toISOString()
    }
  )
  expect(screen.getByText('Tempo restante: 5h')).toBeOnTheScreen()
  expect(screen.getByLabelText('E-mail: Não disponível')).toBeOnTheScreen()
})

test('a contact is blocked from the conversation only after the person agrees', async () => {
  const BLOCK = `PUT /api/v1/contacts/${CONTACT_ID}/block`
  const asked = await open(['contacts:block'], { [BLOCK]: contactRecord({ enabled: false }) })
  const block = 'Bloquear contato'
  await press(block)
  expect(await screen.findByText(/^Tem certeza de que deseja bloquear/)).toBeOnTheScreen()
  expect(asked.map(({ what }) => what)).not.toContain(BLOCK)
  await press('Bloquear')
  expect(await screen.findByRole('button', { name: 'Desbloquear contato' })).toBeOnTheScreen()
  expect(screen.getByText('Bloqueado')).toBeOnTheScreen()
  expect(asked.at(-1)).toMatchObject({ what: BLOCK, body: { enabled: false } })
  expect(notices()).toEqual(['success: Contato bloqueado com sucesso'])
})

test('the round buttons go to what the person may see', async () => {
  await open(['contacts:read'])
  expect(screen.queryByRole('button', { name: 'Mídia' })).toBeNull()
  await press('Juno')
  expect(router.navigate).toHaveBeenLastCalledWith({
    pathname: '/conversa/juno',
    params: { uuid: UUID }
  })
  await press('Contato')
  expect(router.navigate).toHaveBeenLastCalledWith({
    pathname: '/contatos/[id]',
    params: { id: String(CONTACT_ID) }
  })
})

test("the contact's other conversations open over this one, and this one does not", async () => {
  const other = (uuid: string, subject: string) => ({
    id: 1,
    uuid,
    created_at: '2026-12-01T12:00:00Z',
    updated_at: '2026-12-01T12:00:00Z',
    subject,
    contact: { first_name: '', last_name: '', avatar_url: null },
    last_message: null,
    last_message_at: null
  })
  await open([], {}, { previous_conversations: [other(UUID, 'Esta'), other('c0', 'Boletos')] })
  expect(screen.getByRole('button', { name: /Esta/ })).toBeDisabled()
  await fireEvent.press(screen.getByText('Boletos'))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'c0', mensagem: undefined }
  })
})
