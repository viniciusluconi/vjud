import { act, fireEvent, screen } from '@testing-library/react-native'
import { Dimensions, Linking } from 'react-native'

import { configureClient } from '@/api/client'
import { ApiError } from '@/api/errors'
import { useNetwork } from '@/realtime/network'
import { useToasts } from '@/ui/toast'
import { renderUi } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { saveToPhotos } from '../../../modules/visualizador'
import { downloadFile, shareLocalFile } from './files'
import { useMedia, type MediaItem } from './media'
import { fit } from './MediaPage'
import { MediaScreen } from './MediaScreen'

const SERVER = 'https://vjud.exemplo.invalid'
const SESSION = { Authorization: 'Bearer vja_teste' }

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('../../../modules/visualizador', () => ({
  ...jest.requireActual('../../../modules/visualizador'),
  saveToPhotos: jest.fn()
}))
jest.mock('./files', () => ({
  downloadFile: jest.fn(async () => 'file:///cache/arquivos/1/recibo.jpg'),
  shareLocalFile: jest.fn(async () => undefined)
}))
jest.mock('@/features/atendimento/conversa/videoPoster', () => ({
  useVideoPoster: () => undefined
}))
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return { Image: (props: object) => createElement(View, props) }
})

const mockPlayer = { play: jest.fn(), pause: jest.fn(), addListener: jest.fn() }
const mockUseVideoPlayer = jest.fn(() => mockPlayer)
jest.mock('expo-video', () => {
  const { View } = jest.requireActual('react-native')
  return {
    useVideoPlayer: (...given: []) => mockUseVideoPlayer(...given),
    VideoView: View
  }
})

const receipt: MediaItem = {
  path: '/uploads/a1',
  kind: 'image',
  name: 'recibo.jpg',
  author: 'João Batista Nunes',
  date: new Date(2026, 11, 2, 14, 50).toISOString(),
  caption: 'Paguei a *entrada*'
}
const video: MediaItem = {
  path: '/uploads/b2',
  kind: 'video',
  name: 'fachada.mp4',
  author: 'Você',
  date: '2 dez 2026, 14:52'
}

async function show(items: MediaItem[], index = 0) {
  useMedia.setState({ items, index })
  await renderUi(<MediaScreen />)
}

beforeEach(() => {
  openWith()
  mockPlayer.addListener.mockReturnValue({ remove: jest.fn() })
  useToasts.setState({ items: [] })
  useNetwork.setState({ online: true })
  configureClient({
    connection: () => ({ server: SERVER, headers: SESSION }),
    isOnline: () => true,
    onUnauthorized: () => undefined
  })
})

test('a photo says who sent it, when, and what was written with it', async () => {
  await show([receipt])
  expect(screen.getByRole('header', { name: 'João Batista Nunes' })).toBeOnTheScreen()
  expect(screen.getByText('02/12/2026 às 14:50')).toBeOnTheScreen()
  expect(screen.getByText('Paguei a entrada')).toBeOnTheScreen()
  await fireEvent.press(screen.getByLabelText('Fechar'))
  expect(router.back).toHaveBeenCalled()
})

test('a long text written with the photo opens whole with a touch', async () => {
  await show([{ ...receipt, caption: 'Segue o comprovante da *entrada*. '.repeat(20).trim() }])
  const text = () => screen.getByText(/^Segue o comprovante da entrada/)
  const caption = () => screen.getByRole('button', { name: /^Segue o comprovante/ })
  expect(text().props.numberOfLines).toBe(3)
  await fireEvent.press(caption())
  expect(text().props.numberOfLines).toBeUndefined()
  expect(caption()).toBeExpanded()
})

test('a photo of today says so', async () => {
  const now = new Date()
  await show([{ ...receipt, date: now.toISOString() }])
  expect(screen.getByText(/^hoje às \d\d:\d\d$/)).toBeOnTheScreen()
})

test('only the server receives the session', async () => {
  await show([receipt])
  expect(screen.getByRole('image').props.source).toEqual({
    uri: `${SERVER}/uploads/a1`,
    headers: SESSION
  })
  await screen.unmount()
  await show([{ ...receipt, path: 'https://arquivos.exemplo.invalid/c3?token=1' }])
  expect(screen.getByRole('image').props.source).toEqual({
    uri: 'https://arquivos.exemplo.invalid/c3?token=1',
    headers: {}
  })
})

test('a video plays by itself, with the session', async () => {
  await show([video])
  expect(mockUseVideoPlayer).toHaveBeenCalledWith({ uri: `${SERVER}/uploads/b2`, headers: SESSION })
  expect(mockPlayer.play).toHaveBeenCalled()
})

test('sliding to the next one changes who sent it', async () => {
  const { width } = Dimensions.get('window')
  await show([receipt, video])
  await fireEvent.scroll(screen.getByTestId('midias'), {
    nativeEvent: {
      contentOffset: { x: width, y: 0 },
      contentSize: { width: 2 * width, height: 1 },
      layoutMeasurement: { width, height: 1 }
    }
  })
  expect(screen.getByRole('header', { name: 'Você' })).toBeOnTheScreen()
  expect(screen.getByText('2 dez 2026, 14:52')).toBeOnTheScreen()
})

test('a photo that does not come can be asked for again', async () => {
  await show([receipt])
  await fireEvent(screen.getByRole('image'), 'error', { error: '404' })
  expect(screen.getByText('Prévia indisponível')).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(screen.getByRole('image')).toBeOnTheScreen()
})

test('without internet the photo says so', async () => {
  await show([receipt])
  await act(async () => useNetwork.setState({ online: false }))
  await fireEvent(screen.getByRole('image'), 'error', { error: 'offline' })
  expect(screen.queryByText('Prévia indisponível')).toBeNull()
  expect(screen.getAllByText('Sem conexão com a internet').length).toBeGreaterThan(0)
})

describe('taking it out of the app', () => {
  // The notices leave by themselves, after the test is over.
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const save = () => fireEvent.press(screen.getByLabelText('Salvar em Fotos'))
  const said = () => useToasts.getState().items.map(({ text }) => text)

  test('a photo is saved in the phone', async () => {
    jest.mocked(saveToPhotos).mockResolvedValue(true)
    await show([receipt])
    await save()
    expect(downloadFile).toHaveBeenCalledWith(receipt, expect.anything())
    expect(saveToPhotos).toHaveBeenCalledWith('file:///cache/arquivos/1/recibo.jpg', false)
    expect(said()).toEqual(['Foto salva em Fotos'])
  })

  test('a video is saved as one', async () => {
    jest.mocked(saveToPhotos).mockResolvedValue(true)
    await show([video])
    await save()
    expect(saveToPhotos).toHaveBeenCalledWith(expect.any(String), true)
    expect(said()).toEqual(['Vídeo salvo em Fotos'])
  })

  test('without permission it leads to where it is given', async () => {
    jest.mocked(saveToPhotos).mockResolvedValue(false)
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue()
    await show([receipt])
    await save()
    const [notice] = useToasts.getState().items
    expect(notice).toMatchObject({ tone: 'warning', action: { label: 'Abrir Ajustes' } })
    notice!.action!.onPress()
    expect(settings).toHaveBeenCalled()
  })

  test('closing the viewer gives up what was still coming', async () => {
    jest.mocked(downloadFile).mockReturnValueOnce(new Promise(() => undefined))
    await show([receipt])
    await fireEvent.press(screen.getByLabelText('Compartilhar'))
    const [, options] = jest.mocked(downloadFile).mock.lastCall!
    expect(options!.signal!.aborted).toBe(false)
    await screen.unmount()
    expect(options!.signal!.aborted).toBe(true)
  })

  test('sharing opens the share sheet, and says when the file does not come', async () => {
    await show([receipt])
    await fireEvent.press(screen.getByLabelText('Compartilhar'))
    expect(shareLocalFile).toHaveBeenCalledWith('file:///cache/arquivos/1/recibo.jpg')
    jest.mocked(downloadFile).mockRejectedValueOnce(new ApiError('notFound', 'Sumiu'))
    await fireEvent.press(screen.getByLabelText('Compartilhar'))
    expect(said()).toEqual(['Sumiu'])
  })
})

test('a picture is shown whole, and never larger than it is', () => {
  const page = { width: 400, height: 800 }
  expect(fit({ width: 1600, height: 1200 }, page)).toEqual({ width: 400, height: 300 })
  expect(fit({ width: 900, height: 2400 }, page)).toEqual({ width: 300, height: 800 })
  expect(fit({ width: 64, height: 64 }, page)).toEqual({ width: 64, height: 64 })
})
