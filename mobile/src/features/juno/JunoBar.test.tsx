import { act, screen, userEvent, waitFor } from '@testing-library/react-native'
import { AppState, Text as MockText } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import type { JunoMessage } from '@/api/types/juno'
import { question } from '../../../testes/juno'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith } from '../../../testes/router'
import { Dropped, serve } from '../../../testes/server'
import { uploadFile } from '../atendimento/compositor/upload'
import { discardDraft } from './draft'
import { JunoScreen } from './JunoScreen'

const mockRecording = { uri: 'file:///voz.ogg', name: 'voz.ogg', type: 'audio/ogg' }

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))
jest.mock('../atendimento/compositor/upload', () => ({
  clearRecordings: jest.fn(),
  uploadFile: jest.fn()
}))
// The recorder has its own tests. Here a touch sends what it recorded.
jest.mock('../atendimento/compositor/WritingBar', () => ({
  WritingBar: ({ onVoice }: { onVoice: (file: UploadFile) => Promise<void> }) => (
    <MockText onPress={() => void onVoice(mockRecording).catch(() => undefined)}>
      Enviar voz
    </MockText>
  )
}))

const MESSAGES = '/api/v1/juno/messages'
const LIST = `GET ${MESSAGES}`
const SEND = `POST ${MESSAGES}`

const spoken = (id: number) =>
  question(id, {
    content: '',
    attachments: [{ uuid: 'u5', name: 'voz.ogg', content_type: 'audio/ogg', size: 9, url: '' }]
  } as Partial<JunoMessage>)
const send = async () => userEvent.press(await screen.findByText('Enviar voz'))

beforeEach(() => {
  AppState.currentState = 'active'
  discardDraft()
  let id = 4
  jest
    .mocked(uploadFile)
    .mockReset()
    .mockImplementation(async () => ({ id: ++id, uuid: `u${id}` }) as never)
})

test('a voice question whose answer was lost is not asked twice', async () => {
  const known: JunoMessage[] = []
  const asked = serve({
    [LIST]: () => ({ messages: known, has_more: false }),
    [SEND]: () => {
      throw new Dropped()
    }
  })
  signInAs(['messages:read', 'messages:write'])
  openWith()
  await renderUi(<JunoScreen />)
  const sent = () => asked.filter(({ what }) => what === SEND)
  const reads = () => asked.filter(({ what }) => what === LIST).length

  await send()
  await waitFor(() => expect(sent()).toHaveLength(1))
  // The server is told that it is the question itself, and not a file to be read.
  expect(sent()[0]!.body).toMatchObject({ content: '', attachments: [5], voice: true })
  // It looks for it at once, and does not find it yet.
  await waitFor(() => expect(reads()).toBe(2))
  await act(async () => undefined)
  known.push(spoken(301))
  await send()
  await waitFor(() => expect(reads()).toBe(3))
  expect(uploadFile).toHaveBeenCalledTimes(1)
  expect(sent()).toHaveLength(1)

  // Said again it is another question, though the file has the same name.
  await send()
  await waitFor(() => expect(sent()).toHaveLength(2))
  expect(uploadFile).toHaveBeenCalledTimes(2)
})
