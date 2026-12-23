import { fireEvent, screen, userEvent } from '@testing-library/react-native'

import type { Message } from '@/api/types/atendimento'
import { renderUi, signInAs } from '../../../../testes/render'
import { serve } from '../../../../testes/server'
import { answer, attachment, message } from './testMessages'
import { VoiceMessage } from './VoiceMessage'

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))
jest.mock('./voiceFile', () => ({ bringVoice: () => new Promise(() => undefined) }))

const file = attachment({ name: 'voz.ogg', content_type: 'audio/ogg; codecs=opus' })

const show = (of: Message) =>
  renderUi(
    <VoiceMessage
      file={file}
      message={of}
      outgoing={of.type === 'outgoing'}
      sender={{ name: 'Marcos Antunes', avatar: null }}
      room={300}
      tail=""
    />
  )

beforeEach(() => {
  signInAs(['messages:write'])
  serve({ 'GET /api/v1/ai/transcription/status': { enabled: true } })
})

test('a recording offers its transcription once the server has it', async () => {
  await show(message())
  expect(await screen.findByText('Transcrever')).toBeTruthy()
  await screen.unmount()
  // Still leaving the phone. Whether the office has transcription is already known.
  await show(answer({ id: 0 }))
  expect(screen.queryByText('Transcrever')).toBeNull()
})

test('who cannot answer the contact only sees one that was already made', async () => {
  signInAs(['messages:read'])
  await show(message({ meta: { transcript: 'Bom dia', transcript_status: 'done' } }))
  expect(screen.getByText('Bom dia')).toBeTruthy()
  await screen.unmount()
  await show(message())
  expect(screen.queryByText('Transcrever')).toBeNull()
})

test('a long transcription opens whole and folds back', async () => {
  const words = 'Bom dia, doutor. Queria saber do meu processo.'
  await show(message({ meta: { transcript: words, transcript_status: 'done' } }))
  expect(screen.queryByText('Ler mais')).toBeNull()
  await fireEvent(screen.getByText(words), 'textLayout', {
    nativeEvent: { lines: Array(5).fill({}) }
  })
  expect(screen.getByText(words).props.numberOfLines).toBe(4)
  await userEvent.press(screen.getByText('Ler mais'))
  expect(screen.getByText(words).props.numberOfLines).toBeUndefined()
  expect(screen.queryByText('Ler mais')).toBeNull()
  await userEvent.press(screen.getByText('Ler menos'))
  expect(screen.getByText(words).props.numberOfLines).toBe(4)
  expect(screen.getByText('Ler mais')).toBeOnTheScreen()
})
