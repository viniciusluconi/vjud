import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native'

import type { JunoMessage } from '@/api/types/juno'
import { openFile, shareBytes } from '@/features/arquivos/files'
import { useMedia } from '@/features/arquivos/media'
import { answer, question } from '../../../testes/juno'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { serve, type Asked } from '../../../testes/server'
import { FilesScreen } from './FilesScreen'
import { SearchScreen, StarredScreen } from './FoundScreens'
import { InfoScreen } from './InfoScreen'
import { useWanted } from './wanted'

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
  shareBytes: jest.fn(async () => undefined)
}))

const MESSAGES = '/api/v1/juno/messages'
const page = (messages: JunoMessage[]) => ({ messages, has_more: false })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const wanted = () => useWanted.getState().uuid

beforeEach(() => {
  signInAs([])
  openWith()
  useWanted.setState(useWanted.getInitialState())
})

const file = (name: string, content_type: string, message: string) => ({
  uuid: name,
  name,
  content_type,
  size: 2048,
  content: null,
  content_id: '',
  disposition: 'attachment',
  url: '',
  thumbnail_url: '',
  created_at: '2026-12-15T12:00:00Z',
  message_uuid: message
})

test('the files sent to Juno open, and lead to their message', async () => {
  serve({
    'GET /api/v1/juno/files': [
      file('recibo.jpg', 'image/jpeg', 'm3'),
      file('contrato.pdf', 'application/pdf', 'm2'),
      file('casa.jpg', 'image/jpeg', 'm1')
    ]
  })
  await renderUi(<FilesScreen />)
  await userEvent.press(await screen.findByRole('imagebutton', { name: 'recibo.jpg' }))
  expect(useMedia.getState().items.map(({ name }) => name)).toEqual(['casa.jpg', 'recibo.jpg'])
  expect(useMedia.getState().index).toBe(1)
  await userEvent.press(button(/^contrato\.pdf/))
  expect(openFile).toHaveBeenCalledWith({ name: 'contrato.pdf', path: '/uploads/contrato.pdf' })
  await userEvent.press(button('Ir para a mensagem'))
  expect(wanted()).toBe('m2')
  expect(router.dismissTo).toHaveBeenLastCalledWith('/juno')
})

test('without files it says so', async () => {
  serve({ 'GET /api/v1/juno/files': [] })
  await renderUi(<FilesScreen />)
  expect(await screen.findByText('Nenhum arquivo enviado ao Juno')).toBeOnTheScreen()
})

test('a message is looked for in the server, and shown in the conversation', async () => {
  const asked = serve({
    [`GET ${MESSAGES}/search`]: ({ query }: Asked) =>
      query.q === 'boleto' ? [question(31, { content: 'E o boleto da Ana?' })] : []
  })
  await renderUi(<SearchScreen />)
  expect(screen.getByText('Pesquise mensagens na conversa com Juno.')).toBeOnTheScreen()
  const field = screen.getByLabelText('Pesquisar mensagens')
  await fireEvent.changeText(field, ' boleto ')
  await userEvent.press(
    await screen.findByRole('button', { name: /^Você, .*E o boleto da Ana\?$/ })
  )
  expect(asked.map(({ query }) => query)).toEqual([{ q: 'boleto' }])
  expect(wanted()).toBe('m31')

  await fireEvent.changeText(field, 'prazo')
  expect(await screen.findByText('Nenhuma mensagem encontrada')).toBeOnTheScreen()
})

test('the messages with a star are listed apart', async () => {
  serve({
    [`GET ${MESSAGES}`]: page([answer(41, { starred: true, html: '<p>Prazo: dia 12</p>' })])
  })
  await renderUi(<StarredScreen />)
  await userEvent.press(await screen.findByRole('button', { name: /^Juno, .*Prazo: dia 12$/ }))
  expect(wanted()).toBe('m41')
})

test('the page about Juno exports the conversation as a text', async () => {
  serve({
    [`GET ${MESSAGES}`]: page([
      question(51, { content: 'Quem espera?' }),
      answer(52, { html: '<p>A <strong>Ana</strong></p>', content: 'A **Ana**' })
    ])
  })
  await renderUi(<InfoScreen />)
  await userEvent.press(await screen.findByRole('button', { name: 'Exportar conversa' }))
  await waitFor(() => expect(shareBytes).toHaveBeenCalledTimes(1))
  const [bytes, name] = jest.mocked(shareBytes).mock.calls[0]!
  expect(name).toBe('Conversa com Juno.txt')
  expect(new TextDecoder().decode(bytes)).toMatch(
    /^15\/12\/2026, \d\d:\d\d - Você: Quem espera\?\n15\/12\/2026, \d\d:\d\d - Juno: A \*\*Ana\*\*$/
  )
})

test('deleting the conversation goes back to where Juno was opened', async () => {
  const asked = serve({
    [`GET ${MESSAGES}`]: page([question(61), answer(62)]),
    [`DELETE ${MESSAGES}`]: { ids: [61, 62] }
  })
  await renderUi(<InfoScreen />)
  await userEvent.press(await screen.findByRole('button', { name: 'Apagar conversa' }))
  expect(await screen.findByText('Apagar esta conversa?')).toBeOnTheScreen()
  await userEvent.press(screen.getAllByRole('button', { name: 'Apagar conversa' }).at(-1)!)
  await waitFor(() => expect(router.dismiss).toHaveBeenCalledWith(2))
  expect(asked.at(-1)?.body).toMatchObject({ all: true })
})
