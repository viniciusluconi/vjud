import { act, fireEvent, screen } from '@testing-library/react-native'

import type { SharedFile, SharedLink } from '@/api/types/atendimento'
import { openFile } from '@/features/arquivos/files'
import { useNetwork } from '@/realtime/network'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Refusal, serve } from '../../../../testes/server'
import { SharedMediaScreen } from './SharedMediaScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/arquivos/files', () => ({ openFile: jest.fn() }))

const UUID = 'c1'
const PATH = `GET /api/v1/conversations/${UUID}/shared-media`

const sent = {
  created_at: '2026-08-02T12:00:00Z',
  type: 'incoming' as const,
  sender_id: 6,
  sender_name: 'Marcos Antunes'
}
const file = (name: string, content_type: string): SharedFile => ({
  ...sent,
  message_uuid: `m-${name}`,
  attachment: {
    name,
    content_type,
    size: 2048,
    content: null,
    content_id: '',
    disposition: 'attachment',
    uuid: name,
    url: '',
    thumbnail_url: ''
  }
})
const link: SharedLink = {
  ...sent,
  message_uuid: 'm-link',
  url: 'https://www.example.com/boleto',
  text: 'Segue o boleto: https://www.example.com/boleto'
}

async function open(reply: unknown) {
  signInAs(['messages:read'])
  openWith({ uuid: UUID })
  const asked = serve({ [PATH]: reply })
  await renderUi(<SharedMediaScreen />)
  return asked
}

const tab = (name: string) => fireEvent.press(screen.getByRole('button', { name }))

test('photos, links and documents are each in their place, by month and with how many they are', async () => {
  await open({
    files: [
      file('casa.jpg', 'image/jpeg'),
      file('obra.jpg', 'image/jpeg'),
      file('fachada.mp4', 'video/mp4'),
      file('contrato.pdf', 'application/pdf')
    ],
    links: [link]
  })
  expect(await screen.findByText('2 fotos, 1 vídeo')).toBeOnTheScreen()
  expect(screen.getByText('Agosto de 2026')).toBeOnTheScreen()
  expect(screen.getByRole('imagebutton', { name: 'casa.jpg' })).toBeOnTheScreen()
  expect(screen.queryByText('contrato.pdf')).toBeNull()

  await tab('Docs')
  expect(screen.getByText('1 documento')).toBeOnTheScreen()
  await fireEvent.press(screen.getByText('contrato.pdf'))
  expect(openFile).toHaveBeenCalledWith({ name: 'contrato.pdf', path: '/uploads/contrato.pdf' })

  await tab('Links')
  expect(screen.getByText('1 link')).toBeOnTheScreen()
  expect(
    screen.getByRole('button', { name: /^example\.com, .*Segue o boleto.*Marcos Antunes/ })
  ).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Ir para a mensagem' }))
  expect(router.dismissTo).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: UUID, mensagem: 'm-link' }
  })
})

test('a photo that did not come, small nor whole, is tried again when the network is back', async () => {
  await open({ files: [file('casa.jpg', 'image/jpeg')], links: [] })
  await screen.findByText('1 foto')
  const picture = () => screen.queryByTestId('foto', { includeHiddenElements: true })
  await act(() => useNetwork.setState({ online: false }))
  await fireEvent(picture()!, 'error', { nativeEvent: { error: 'offline' } })
  await fireEvent(picture()!, 'error', { nativeEvent: { error: 'offline' } })
  expect(picture()).toBeNull()
  await act(() => useNetwork.setState({ online: true }))
  expect(picture()).not.toBeNull()
})

test('nothing shared is said for each kind', async () => {
  await open({ files: [], links: [] })
  expect(await screen.findByText('Nenhuma mídia')).toBeOnTheScreen()
  await tab('Docs')
  expect(screen.getByText('Nenhum documento')).toBeOnTheScreen()
  await tab('Links')
  expect(screen.getByText('Nenhum link')).toBeOnTheScreen()
})

test('what could not be read can be asked for again', async () => {
  let broken = true
  await open(() => {
    if (broken) throw new Refusal(500, 'Algo deu errado')
    return { files: [], links: [] }
  })
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  broken = false
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByText('Nenhuma mídia')).toBeOnTheScreen()
})
