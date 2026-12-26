import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as Audio from 'expo-audio'
import { createGestureController } from 'react-native-gesture-handler/jest-utils'

import { queryClient } from '@/api/queries'
import type { Conversation } from '@/api/types/atendimento'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../../testes/render'
import { Refusal, serve } from '../../../../../testes/server'
import { conversationKeys, draftsQuery } from '../../queries'
import { Composer } from '../Composer'
import { useDrafts } from '../drafts'
import { useOutbox } from '../outbox'
import { uploadFile } from '../upload'

/** The iPhone's recorder, as expo-audio gives it. */
const mockRecorder = {
  uri: 'file:///parte.caf',
  isRecording: false,
  seconds: 0,
  prepareToRecordAsync: async () => undefined,
  record: () => {
    mockRecorder.isRecording = true
  },
  stop: async () => {
    mockRecorder.isRecording = false
  },
  getStatus: () => ({
    isRecording: mockRecorder.isRecording,
    durationMillis: mockRecorder.seconds * 1000,
    metering: -20
  })
}

jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: async () => undefined,
  requestRecordingPermissionsAsync: jest.fn(),
  useAudioRecorder: () => mockRecorder
}))
// What never stops moving holds the clock of the tests.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  withRepeat: (animation: unknown) => animation
}))
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: async () => undefined,
  deactivateKeepAwake: async () => undefined
}))
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => ({}) }))
jest.mock('../../../../../modules/visualizador', () => ({
  ...jest.requireActual('../../../../../modules/visualizador'),
  PdfReader: () => null
}))
jest.mock('@/realtime/socket', () => ({ sendTyping: () => undefined }))
jest.mock('@/lib/files', () => ({ deleteFile: () => undefined }))
jest.mock('../upload', () => ({ clearRecordings: () => undefined, uploadFile: jest.fn() }))
jest.mock('./join', () => ({
  joinPieces: async () => ({ uri: 'file:///voz.ogg', name: 'voz.ogg', type: 'audio/ogg', size: 9 })
}))

const conversation = {
  uuid: 'c1',
  inbox_id: 1,
  inbox_channel: 'whatsapp',
  contact_last_inbound_at: new Date().toISOString(),
  tags: ['acordo'],
  contact: { first_name: 'Beatriz', last_name: 'Nogueira', email: 'beatriz@cliente.invalid' }
} as unknown as Conversation

const SEND = 'POST /api/v1/conversations/c1/messages'
const MICROPHONE = 'Gravar mensagem de voz'

const allowMicrophone = (granted: boolean) =>
  jest
    .mocked(Audio.requestRecordingPermissionsAsync)
    .mockReset()
    .mockResolvedValue({ granted } as never)
const button = (name: string) => screen.getByRole('button', { name })
const press = (name: string) => fireEvent.press(button(name))
let finger: ReturnType<typeof createGestureController>
const wait = (time: number) => act(() => jest.advanceTimersByTimeAsync(time))
/** Moves the finger, and lets the app answer. */
const move = async (gesture: () => void) => {
  await act(async () => gesture())
  await wait(0)
}
/** Holds the microphone, and speaks for some time. */
const hold = async (seconds: number) => {
  await move(() => {
    finger.begin()
    finger.activate()
  })
  mockRecorder.seconds = seconds
  await wait(150)
}

async function open() {
  signInAs(['messages:write', 'messages:write_private'])
  queryClient.setQueryData(draftsQuery.queryKey, [])
  queryClient.setQueryData(conversationKeys.messages('c1'), { messages: [], total: 0 })
  const asked = serve({
    'GET /api/v1/drafts': [],
    'GET /api/v1/inboxes': [],
    'POST /api/v1/conversations/c1/draft': true,
    'DELETE /api/v1/conversations/c1/draft': true,
    [SEND]: { uuid: 'm1', type: 'outgoing', content: '', attachments: [], meta: {} }
  })
  await renderUi(
    <Composer conversation={conversation} quoted={null} onQuoteEnd={() => undefined} />
  )
  return () => asked.filter(({ what }) => what === SEND).map(({ body }) => body)
}

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true })
  Object.assign(mockRecorder, { isRecording: false, seconds: 0 })
  finger = createGestureController('microfone')
  allowMicrophone(true)
  jest
    .mocked(uploadFile)
    .mockReset()
    .mockResolvedValue({ id: 5, uuid: 'u5', filename: 'voz.ogg' } as never)
})
afterEach(() => {
  jest.useRealTimers()
  useDrafts.setState({ contents: {}, open: {}, last: {} })
  useOutbox.setState({ messages: [] })
  useToasts.setState({ items: [] })
})

test('a touch leaves it recording: it is paused, gone on with and sent by the buttons', async () => {
  const sent = await open()
  await press(MICROPHONE)
  await wait(150)
  expect(screen.queryByLabelText('Mensagem')).toBeNull()
  await press('Pausar gravação')
  button('Ouvir gravação')
  await press('Continuar gravação')
  await wait(150)
  await press('Enviar mensagem de voz')
  await waitFor(() => expect(sent()).toMatchObject([{ attachments: [5] }]))
  screen.getByLabelText('Mensagem')
})

test('a call that keeps the microphone does not take away what was already said', async () => {
  const sent = await open()
  await press(MICROPHONE)
  mockRecorder.seconds = 4
  await wait(150)
  await press('Pausar gravação')
  const prepare = jest
    .spyOn(mockRecorder, 'prepareToRecordAsync')
    .mockRejectedValue(new Error('call'))
  await press('Continuar gravação')
  await waitFor(() => expect(useToasts.getState().items).toHaveLength(1))
  prepare.mockRestore()
  button('Ouvir gravação')
  await press('Enviar mensagem de voz')
  await waitFor(() => expect(sent()).toMatchObject([{ attachments: [5] }]))
})

describe('the finger on the microphone', () => {
  test('a finger that leaves before the recorder is drawn leaves it recording, with the buttons', async () => {
    await open()
    await move(() => {
      finger.begin()
      finger.activate()
      finger.end()
    })
    await wait(150)
    expect(button('Pausar gravação')).toBeEnabled()
    expect(button('Enviar mensagem de voz')).toBeEnabled()
  })

  test('what was said goes when it lets go', async () => {
    const sent = await open()
    await hold(3)
    screen.getByText('0:03')
    screen.getByText('Deslize para cancelar')
    expect(sent()).toEqual([])
    await move(() => finger.end())
    await waitFor(() => expect(sent()).toMatchObject([{ attachments: [5] }]))
    button(MICROPHONE)
  })

  test('to the left it throws the recording away, and letting go sends nothing', async () => {
    const sent = await open()
    await hold(3)
    await move(() => finger.update({ translationX: -60, translationY: 0 }))
    screen.getByText('Deslize para cancelar')
    await move(() => finger.update({ translationX: -120, translationY: 0 }))
    await waitFor(() => expect(screen.queryByText('Deslize para cancelar')).toBeNull())
    await move(() => finger.end())
    await wait(500)
    expect(mockRecorder.isRecording).toBe(false)
    expect(uploadFile).not.toHaveBeenCalled()
    expect(sent()).toEqual([])
    button(MICROPHONE)
  })

  test('up it leaves the microphone recording', async () => {
    const sent = await open()
    await hold(3)
    await move(() => finger.update({ translationX: -10, translationY: -90 }))
    // The button is no longer there: lifting the finger ends nothing.
    expect(screen.queryByRole('button', { name: MICROPHONE })).toBeNull()
    await wait(500)
    expect(mockRecorder.isRecording).toBe(true)
    expect(sent()).toEqual([])
    button('Pausar gravação')
  })

  test('one that lets go at once only touched it', async () => {
    const sent = await open()
    await hold(0.4)
    await move(() => finger.end())
    await wait(500)
    expect(mockRecorder.isRecording).toBe(true)
    expect(sent()).toEqual([])
    button('Pausar gravação')
  })

  test('taken away by the iPhone, it sends nothing', async () => {
    const sent = await open()
    await hold(3)
    await move(() => finger.cancel())
    await wait(500)
    expect(sent()).toEqual([])
    button('Pausar gravação')
  })
})

test('what the server did not get stays, to be sent again', async () => {
  const sent = await open()
  jest.mocked(uploadFile).mockRejectedValueOnce(new Refusal(500, 'Sem espaço'))
  await hold(3)
  await move(() => finger.end())
  await waitFor(() => expect(useToasts.getState().items).toHaveLength(1))
  button('Ouvir gravação')
  expect(sent()).toEqual([])
  await press('Enviar mensagem de voz')
  await waitFor(() => expect(sent()).toHaveLength(1))
})

describe('a microphone that is not allowed', () => {
  test('gives the bar back, and offers the settings', async () => {
    allowMicrophone(false)
    await open()
    await press(MICROPHONE)
    await screen.findByText('O VJud não pode usar o microfone')
    button('Abrir Ajustes')
    screen.getByLabelText('Mensagem')
  })

  test('is asked for once, though the question takes the finger away', async () => {
    allowMicrophone(false)
    await open()
    await move(() => {
      finger.begin()
      finger.activate()
    })
    await screen.findByText('O VJud não pode usar o microfone')
    await move(() => finger.cancel())
    await wait(500)
    expect(Audio.requestRecordingPermissionsAsync).toHaveBeenCalledTimes(1)
    button(MICROPHONE)
  })
})
