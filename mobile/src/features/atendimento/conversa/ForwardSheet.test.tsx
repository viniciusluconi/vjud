import { act, screen, userEvent, waitFor } from '@testing-library/react-native'

import type { ForwardTarget } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { openConversation } from './context'
import { forwardMessage } from './ForwardSheet'
import { conversation, CONVERSATION, ME, message } from './testMessages'

const TARGETS = 'GET /api/v1/conversations/forward-targets'
const FORWARD = `POST /api/v1/conversations/${CONVERSATION}/messages/m1/forward`
const HOUR = 60 * 60 * 1000

const target = (name: string, hoursAgo = 1): ForwardTarget => ({
  uuid: `para-${name}`,
  last_message: null,
  last_message_at: null,
  contact_last_inbound_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
  inbox_channel: 'whatsapp',
  contact: { id: 1, first_name: name, last_name: '', avatar_url: null, phone_number: '11900000101' }
})
const NAMES = ['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Fábio']

async function open(forward: unknown, targets = NAMES.map((name) => target(name))) {
  signInAs(ME.permissions)
  const asked = serve({ [TARGETS]: targets, [FORWARD]: forward })
  await renderUi(<></>)
  await act(() => {
    void forwardMessage({
      message: message({ id: 1, content: 'Segue o termo' }),
      conversation: openConversation(conversation())
    })
  })
  await screen.findByRole('checkbox', { name: /^Ana/ })
  return asked
}

const personOf = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) })
const choose = async (...names: string[]) => {
  for (const name of names) await userEvent.press(personOf(name))
}
const send = () => userEvent.press(screen.getByRole('button', { name: 'Enviar' }))
const sent = (asked: Asked[]) => asked.filter(({ what }) => what === FORWARD)
const lastToast = () => useToasts.getState().items.at(-1)?.text
const isOpen = () => screen.queryByText('Encaminhar mensagem para') !== null

afterEach(() => useToasts.setState({ items: [] }))

test('sends the message once to who was chosen', async () => {
  const asked = await open([
    { conversation_uuid: 'para-Ana', ok: true },
    { conversation_uuid: 'para-Bia', ok: true }
  ])
  expect(screen.getByText('Segue o termo')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull()
  await choose('Ana', 'Bia')
  await send()
  await waitFor(() => expect(isOpen()).toBe(false))
  expect(sent(asked)).toMatchObject([{ body: { conversation_uuids: ['para-Ana', 'para-Bia'] } }])
  expect(lastToast()).toBe('Mensagem encaminhada para 2 conversas')
})

test('does not close while it is being sent', async () => {
  let arrive: () => void = () => undefined
  await open(
    () =>
      new Promise((resolve) => {
        arrive = () => resolve([{ conversation_uuid: 'para-Ana', ok: true }])
      })
  )
  await choose('Ana')
  await send()
  const close = screen.getByRole('button', { name: 'Fechar' })
  expect(close).toBeDisabled()
  await userEvent.press(close)
  expect(isOpen()).toBe(true)
  await act(async () => arrive())
  await waitFor(() => expect(isOpen()).toBe(false))
})

test('takes five conversations at most', async () => {
  await open([])
  await choose('Ana', 'Bia', 'Caio', 'Davi', 'Eva')
  expect(screen.getByText('Você pode encaminhar para até 5 conversas')).toBeOnTheScreen()
  expect(personOf('Fábio')).toBeDisabled()
  await choose('Ana')
  expect(personOf('Fábio')).toBeEnabled()
})

test('a conversation silent for more than 24 hours cannot be chosen', async () => {
  await open([], [target('Ana'), target('Bia', 25)])
  expect(personOf('Bia')).toBeDisabled()
  expect(screen.getByText('Janela de 24 horas fechada')).toBeOnTheScreen()
})

test('says how many got it when some did not', async () => {
  await open([
    { conversation_uuid: 'para-Ana', ok: true },
    { conversation_uuid: 'para-Bia', ok: false, error: 'Número inválido.' }
  ])
  await choose('Ana', 'Bia')
  await send()
  await waitFor(() => expect(isOpen()).toBe(false))
  expect(lastToast()).toBe('Encaminhada para 1 de 2 conversas. Número inválido.')
})

test('stays open with the same choice when it is refused', async () => {
  await open(() => {
    throw new Refusal(500, 'O WhatsApp está fora do ar.')
  })
  await choose('Ana')
  await send()
  await waitFor(() => expect(lastToast()).toBe('O WhatsApp está fora do ar.'))
  expect(personOf('Ana')).toBeChecked()
})

test('closes when the connection drops after it left, so it is not sent twice', async () => {
  const asked = await open(() => {
    throw new Dropped()
  })
  await choose('Ana')
  await send()
  await waitFor(() => expect(isOpen()).toBe(false))
  expect(sent(asked)).toHaveLength(1)
  expect(lastToast()).toBeTruthy()
})

test('searches in the server', async () => {
  const asked = await open([])
  await userEvent.type(screen.getByPlaceholderText('Pesquisar nome ou número'), 'fab')
  await waitFor(() => expect(asked.at(-1)).toMatchObject({ what: TARGETS, query: { q: 'fab' } }))
})
