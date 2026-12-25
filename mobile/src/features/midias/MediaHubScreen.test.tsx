import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import type { SharedItem } from '@/api/types/atendimento'
import { openFile, shareFile } from '@/features/arquivos/files'
import { useMedia } from '@/features/arquivos/media'
import { copyPhoto, savePhotos } from '@/features/arquivos/photos'
import { useToasts } from '@/ui/toast'
import { openOptions, renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { Refusal, serve, type Asked } from '../../../testes/server'
import { contentOf, slotOf } from '../atendimento/compositor/drafts'
import { MediaHubScreen } from './MediaHubScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => ({})
}))
jest.mock('@/features/arquivos/files', () => ({
  openFile: jest.fn(),
  shareFile: jest.fn(async () => undefined)
}))
jest.mock('@/features/arquivos/photos', () => ({
  savePhotos: jest.fn(async () => true),
  copyPhoto: jest.fn(async () => undefined)
}))
jest.mock('../atendimento/conversa/videoPoster', () => ({ useVideoPoster: () => undefined }))

const FILES = 'GET /api/v1/shared-files'
const NOW = new Date(2026, 11, 24, 15, 0)

const item = (id: string, change: Partial<SharedItem>): SharedItem =>
  ({
    message_uuid: `m-${id}`,
    conversation_uuid: 'conversa-da-ana',
    contact_name: 'Ana Souza',
    created_at: new Date(2026, 11, 24, 9, 5).toISOString(),
    type: 'incoming',
    sender_id: 3,
    sender_name: 'Ana Souza',
    sender_avatar_url: '',
    text: '',
    can_reply: true,
    ...change
  }) as SharedItem
const file = (
  name: string,
  content_type: string,
  change: Partial<Omit<SharedItem, 'attachment' | 'url'>> = {}
) =>
  item(name, {
    attachment: {
      name,
      content_type,
      size: 1.5 * 1024 * 1024,
      content: null,
      content_id: '',
      disposition: 'attachment',
      uuid: name,
      url: '',
      thumbnail_url: ''
    },
    ...change
  })

const photo = file('casa.jpg', 'image/jpeg', { text: 'A *casa*' })
const film = file('obra.mp4', 'video/mp4', {
  type: 'outgoing',
  sender_id: 7,
  sender_name: 'Helena Duarte',
  created_at: new Date(2026, 11, 23, 10, 0).toISOString()
})
const contract = file('contrato.pdf', 'application/pdf', {
  text: 'Segue o contrato',
  created_at: new Date(2026, 9, 3, 14, 50).toISOString()
})
const link = item('link', {
  url: 'https://www.exemplo.invalid/boleto/',
  text: 'O boleto: https://www.exemplo.invalid/boleto/'
})
const LISTS: Record<string, SharedItem[]> = {
  media: [photo, film],
  docs: [contract],
  links: [link]
}

const page = (results: SharedItem[], next_cursor = '') => ({
  results,
  per_page: 60,
  has_more: next_cursor !== '',
  next_cursor
})

async function openScreen(
  reply: unknown = ({ query }: Asked) => page(LISTS[query.kind!]!),
  { permissions = ['messages:read', 'messages:write'], ...routes }: Record<string, unknown> = {}
) {
  signInAs(permissions as string[])
  openWith()
  const asked = serve({ [FILES]: reply, 'GET /api/v1/drafts': [], ...routes })
  await renderUi(<MediaHubScreen />)
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tab = (name: string) => userEvent.press(button(name))
const queries = (asked: Asked[]) =>
  asked.filter(({ what }) => what === FILES).map(({ query }) => query)
const choose = async (name: string) => userEvent.press(await screen.findByRole('button', { name }))
/** Holds one of them, which opens its menu. */
const hold = async (role: 'imagebutton' | 'button', name: RegExp) =>
  fireEvent(await screen.findByRole(role, { name }), 'longPress')

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] })
  useToasts.setState({ items: [] })
})
afterEach(() => jest.useRealTimers())

test('photos and videos are grouped by period, with who sent each one', async () => {
  const asked = await openScreen()
  expect(await screen.findByRole('imagebutton', { name: 'casa.jpg, Ana Souza' })).toBeOnTheScreen()
  expect(screen.getByRole('imagebutton', { name: /, Você$/ })).toBeOnTheScreen()
  // What is from today comes without a title.
  expect(screen.getByText('Ontem')).toBeOnTheScreen()
  expect(screen.getByText('23 de dezembro de 2026')).toBeOnTheScreen()
  expect(queries(asked)).toEqual([{ kind: 'media', sort: 'newest', page_size: '60' }])
})

test('a photo opens with the others around it, oldest first', async () => {
  await openScreen()
  await userEvent.press(await screen.findByRole('imagebutton', { name: /^casa/ }))
  const { items, index } = useMedia.getState()
  expect(items.map(({ name }) => name)).toEqual(['obra.mp4', 'casa.jpg'])
  expect(items[index]).toMatchObject({ caption: 'A *casa*', author: 'Ana Souza', kind: 'image' })
  expect(router.navigate).toHaveBeenLastCalledWith('/midia')
})

test('documents and links are read with what came with them, and lead to their message', async () => {
  await openScreen()
  await tab('Docs')
  const name = /^contrato\.pdf, .*Segue o contrato, Ana Souza • 03\/10\/2026 às 14:50$/
  await userEvent.press(await screen.findByRole('button', { name }))
  expect(openFile).toHaveBeenCalledWith({ name: 'contrato.pdf', path: '/uploads/contrato.pdf' })
  expect(screen.getByText('Outubro')).toBeOnTheScreen()

  await tab('Links')
  expect(
    await screen.findByRole('button', { name: /^exemplo\.invalid\/boleto, .*Hoje às 09:05$/ })
  ).toBeOnTheScreen()
  await userEvent.press(button('Ir para a mensagem'))
  expect(router.navigate).toHaveBeenLastCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'conversa-da-ana', mensagem: 'm-link' }
  })
})

test('the list is searched, sorted and filtered by who sent it', async () => {
  const asked = await openScreen(({ query }: Asked) =>
    page(query.q || query.sent_by ? [] : LISTS[query.kind!]!)
  )
  await screen.findByRole('imagebutton', { name: /^casa/ })
  await userEvent.press(button('Mais ações'))
  await choose('Maior')
  await waitFor(() => expect(queries(asked).at(-1)).toMatchObject({ sort: 'largest' }))
  // By size there are no periods.
  await screen.findByRole('imagebutton', { name: /^casa/ })
  expect(screen.queryByText('Ontem')).toBeNull()

  await userEvent.press(button('Mais ações'))
  await choose('Outros')
  expect(await screen.findByText('Nenhuma mídia')).toBeOnTheScreen()
  expect(screen.getByText(/Tente outro nome/)).toBeOnTheScreen()
  await fireEvent.changeText(screen.getByLabelText('Pesquisar por remetente ou legenda'), ' casa ')
  expect(await screen.findByText('Nenhum resultado')).toBeOnTheScreen()
  expect(queries(asked).at(-1)).toMatchObject({ q: 'casa', sent_by: 'others', sort: 'largest' })

  // Links have no size: they come with the newest first.
  await tab('Links')
  await waitFor(() =>
    expect(queries(asked).at(-1)).toMatchObject({ kind: 'links', sort: 'newest' })
  )
  await userEvent.press(button('Mais ações'))
  expect(openOptions()).toEqual([
    'Selecionar',
    'Mais recentes',
    'Mais antigas',
    'Todas',
    'Você',
    'Outros'
  ])
})

test('the rest of the list comes as it is scrolled', async () => {
  const asked = await openScreen(({ query }: Asked) =>
    query.cursor ? page([film]) : page([photo], 'depois')
  )
  await screen.findByRole('imagebutton', { name: /^casa/ })
  await fireEvent(screen.getByTestId('midias-de-todas'), 'endReached')
  expect(await screen.findByRole('imagebutton', { name: /, Você$/ })).toBeOnTheScreen()
  expect(queries(asked).at(-1)).toMatchObject({ cursor: 'depois' })
})

test('each one has a menu, by what it is and what the person may do', async () => {
  await openScreen()
  await hold('imagebutton', /^casa/)
  expect(openOptions()).toEqual([
    'Selecionar',
    'Ir para a mensagem',
    'Responder',
    'Salvar em Fotos',
    'Compartilhar',
    'Copiar',
    'Encaminhar'
  ])
  await choose('Copiar')
  await waitFor(() =>
    expect(copyPhoto).toHaveBeenCalledWith({ name: 'casa.jpg', path: '/uploads/casa.jpg' })
  )
})

test('who may not write only takes the files out', async () => {
  await openScreen(undefined, { permissions: ['messages:read'] })
  await screen.findByRole('imagebutton', { name: /^casa/ })
  await tab('Docs')
  await hold('button', /^contrato/)
  expect(openOptions()).toEqual(['Selecionar', 'Ir para a mensagem', 'Compartilhar'])
  await choose('Compartilhar')
  await waitFor(() =>
    expect(shareFile).toHaveBeenCalledWith({ name: 'contrato.pdf', path: '/uploads/contrato.pdf' })
  )
})

test('an answer begins with the message quoted, and with what was already written', async () => {
  const draft = {
    id: 1,
    conversation_id: 1,
    conversation_uuid: 'conversa-da-ana',
    user_id: 7,
    type: 'reply',
    content: '<p>Olá, Ana</p>',
    meta: {},
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString()
  }
  await openScreen(undefined, { 'GET /api/v1/drafts': [draft] })
  await hold('imagebutton', /^casa/)
  await choose('Responder')
  await waitFor(() =>
    expect(router.navigate).toHaveBeenLastCalledWith({
      pathname: '/conversa/[uuid]',
      params: { uuid: 'conversa-da-ana', mensagem: undefined }
    })
  )
  const conversation = { uuid: 'conversa-da-ana', inbox_channel: 'whatsapp' as const }
  expect(contentOf(slotOf(conversation, 'reply'))).toMatchObject({
    text: 'Olá, Ana',
    replyTo: { uuid: 'm-casa.jpg', from: 'contact', author: 'Ana Souza', media: 'image' }
  })
})

test('several are saved at once, with how large they are', async () => {
  await openScreen()
  await hold('imagebutton', /^casa/)
  await choose('Selecionar')
  expect(await screen.findByText('1 selecionada • 1,5 MB')).toBeOnTheScreen()
  await userEvent.press(screen.getByRole('checkbox', { name: /, Você$/ }))
  expect(screen.getByText('2 selecionadas • 3 MB')).toBeOnTheScreen()
  await userEvent.press(button('Salvar em Fotos'))
  await waitFor(() => expect(savePhotos).toHaveBeenCalledTimes(1))
  expect(jest.mocked(savePhotos).mock.calls[0]![0].map(({ name }) => name)).toEqual([
    'casa.jpg',
    'obra.mp4'
  ])
  // It is done: the tabs are back.
  expect(await screen.findByRole('button', { name: 'Docs' })).toBeOnTheScreen()
})

test('several messages are forwarded one after the other, each once', async () => {
  const sameMessage = file('casa-2.jpg', 'image/jpeg', { message_uuid: 'm-casa.jpg' })
  const target = {
    uuid: 'para-bia',
    last_message: null,
    last_message_at: null,
    contact_last_inbound_at: NOW.toISOString(),
    inbox_channel: 'whatsapp',
    contact: { id: 1, first_name: 'Bia', last_name: '', avatar_url: null, phone_number: '1190' }
  }
  const sent = [{ conversation_uuid: 'para-bia', ok: true }]
  const from = 'POST /api/v1/conversations/conversa-da-ana/messages'
  const asked = await openScreen(page([photo, sameMessage, film]), {
    'GET /api/v1/conversations/forward-targets': [target],
    [`${from}/m-casa.jpg/forward`]: sent,
    [`${from}/m-obra.mp4/forward`]: sent
  })
  await screen.findByRole('imagebutton', { name: /^casa\.jpg/ })
  await userEvent.press(button('Mais ações'))
  await choose('Selecionar')
  for (const chosen of await screen.findAllByRole('checkbox')) await userEvent.press(chosen)
  await userEvent.press(button('Encaminhar'))
  expect(await screen.findByText('2 mensagens para encaminhar')).toBeOnTheScreen()
  await userEvent.press(await screen.findByRole('checkbox', { name: /^Bia/ }))
  await userEvent.press(button('Enviar'))
  await waitFor(() =>
    expect(asked.map(({ what }) => what).filter((what) => what.startsWith('POST'))).toEqual([
      `${from}/m-casa.jpg/forward`,
      `${from}/m-obra.mp4/forward`
    ])
  )
  expect(await screen.findByRole('button', { name: 'Docs' })).toBeOnTheScreen()
})

test('what could not be read can be asked for again', async () => {
  let broken = true
  await openScreen(() => {
    if (broken) throw new Refusal(500, 'Algo deu errado')
    return page([])
  })
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await act(async () => {
    await userEvent.press(button('Tentar novamente'))
  })
  expect(await screen.findByText('Nenhuma mídia')).toBeOnTheScreen()
})
