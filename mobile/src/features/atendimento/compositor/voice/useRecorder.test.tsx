import { act, renderHook } from '@testing-library/react-native'
import * as Audio from 'expo-audio'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { AppState, type AppStateStatus } from 'react-native'

import { deleteFile } from '@/lib/files'
import { usePlayback } from '../../conversa/player'
import { clearRecordings } from '../upload'
import { joinPieces } from './join'
import { MicrophoneDenied, useRecorder } from './useRecorder'

/** The iPhone's recorder, as expo-audio gives it. */
const mockRecorder = {
  uri: null as string | null,
  isRecording: false,
  prepareToRecordAsync: jest.fn(),
  record: jest.fn(),
  stop: jest.fn(),
  getStatus: () => ({
    isRecording: mockRecorder.isRecording,
    durationMillis: 2000,
    metering: -20
  })
}

jest.mock('expo-audio', () => ({
  AudioQuality: { HIGH: 96 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioRecorder: () => mockRecorder
}))
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined)
}))
jest.mock('../upload', () => ({ clearRecordings: jest.fn() }))
jest.mock('@/lib/files', () => ({ deleteFile: jest.fn() }))
jest.mock('./join', () => ({
  joinPieces: jest.fn(async (uris: string[]) => ({
    uri: `file:///junto-${uris.length}.ogg`,
    name: 'voz.ogg',
    type: 'audio/ogg'
  }))
}))

let pieces = 0
let appState: (state: AppStateStatus) => void

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  pieces = 0
  Object.assign(mockRecorder, { uri: null, isRecording: false })
  mockRecorder.prepareToRecordAsync.mockImplementation(async () => {
    mockRecorder.uri = `file:///parte-${++pieces}.caf`
  })
  mockRecorder.record.mockImplementation(() => (mockRecorder.isRecording = true))
  mockRecorder.stop.mockImplementation(async () => {
    mockRecorder.isRecording = false
  })
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    appState = listener
    return { remove: () => undefined }
  })
})
afterEach(() => {
  jest.useRealTimers()
  usePlayback.setState({ key: null, state: 'paused' })
})

async function recording() {
  const { result, unmount } = await renderHook(() => useRecorder())
  await act(() => result.current.record())
  return { recorder: result, unmount }
}
const wait = (time: number) => act(() => jest.advanceTimersByTimeAsync(time))
const joined = () => jest.mocked(joinPieces).mock.calls.at(-1)!

test('it records in the format of a voice message, and shows time and loudness', async () => {
  const { recorder } = await recording()
  expect(recorder.current.state).toBe('recording')
  expect(mockRecorder.prepareToRecordAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      extension: '.caf',
      numberOfChannels: 1,
      ios: expect.objectContaining({ outputFormat: 'opus' })
    })
  )
  await wait(300)
  expect(recorder.current.seconds).toBe(2)
  expect(recorder.current.levels).toEqual(Array(3).fill(expect.closeTo(0.506, 3)))
})

test('a pause ends a piece, and going on begins another: they are heard and sent as one', async () => {
  const { recorder } = await recording()
  // Two touches in a row are one pause.
  await act(async () => {
    await Promise.all([recorder.current.pause(), recorder.current.pause()])
  })
  expect(mockRecorder.stop).toHaveBeenCalledTimes(1)
  await recorder.current.file()
  expect(joined()).toEqual([['file:///parte-1.caf'], 'opus'])

  await act(() => recorder.current.record())
  await act(() => recorder.current.pause())
  expect(recorder.current.seconds).toBe(4)
  await expect(recorder.current.file()).resolves.toMatchObject({ uri: 'file:///junto-2.ogg' })
  expect(joined()[0]).toEqual(['file:///parte-1.caf', 'file:///parte-2.caf'])
  // Asked again with nothing new, it is the same file.
  await recorder.current.file()
  expect(joinPieces).toHaveBeenCalledTimes(2)
  expect(deleteFile).toHaveBeenCalledWith('file:///junto-1.ogg')
})

test('leaving the app stops the microphone and keeps what was said', async () => {
  const { recorder } = await recording()
  await act(async () => appState('inactive'))
  expect(recorder.current.state).toBe('recording')
  await act(async () => appState('background'))
  expect(recorder.current.state).toBe('paused')
  expect(mockRecorder.stop).toHaveBeenCalled()
  expect(Audio.setAudioModeAsync).toHaveBeenLastCalledWith(
    expect.objectContaining({ allowsRecording: false })
  )
})

test('the screen stays on while it records, and no longer', async () => {
  const { recorder } = await recording()
  expect(activateKeepAwakeAsync).toHaveBeenCalledTimes(1)
  expect(deactivateKeepAwake).not.toHaveBeenCalled()
  await act(() => recorder.current.pause())
  expect(deactivateKeepAwake).toHaveBeenCalledTimes(1)
})

test('the music of another app stops while it records and while it is heard', async () => {
  const { recorder } = await recording()
  await act(() => recorder.current.pause())
  const modes = jest.mocked(Audio.setAudioModeAsync).mock.calls.map(([mode]) => mode)
  expect(modes).toMatchObject([
    { allowsRecording: true, interruptionMode: 'doNotMix' },
    { allowsRecording: false, interruptionMode: 'doNotMix' }
  ])
})

test('a call that takes the microphone is a pause', async () => {
  const { recorder } = await recording()
  mockRecorder.isRecording = false
  await wait(150)
  expect(recorder.current.state).toBe('paused')
})

test('a call that also refuses the speaker does not keep what was said from being sent', async () => {
  const { recorder } = await recording()
  jest.mocked(Audio.setAudioModeAsync).mockRejectedValueOnce(new Error('call'))
  await act(() => recorder.current.pause())
  await recorder.current.file()
  expect(joined()[0]).toEqual(['file:///parte-1.caf'])
})

test('a recording of the conversation that is played takes the place of the microphone', async () => {
  const { recorder } = await recording()
  await act(async () => usePlayback.setState({ key: 'a1', state: 'loading' }))
  expect(recorder.current.state).toBe('paused')
  expect(mockRecorder.stop).toHaveBeenCalledTimes(1)
  await recorder.current.file()
  expect(joined()[0]).toEqual(['file:///parte-1.caf'])
})

test('one that cannot go on stays paused, with what was said', async () => {
  const { recorder } = await recording()
  await act(() => recorder.current.pause())
  jest.mocked(Audio.setAudioModeAsync).mockRejectedValueOnce(new Error('call'))
  await act(async () => {
    await expect(recorder.current.record()).rejects.toThrow('call')
  })
  expect(recorder.current.state).toBe('paused')
  await recorder.current.file()
  expect(joined()[0]).toEqual(['file:///parte-1.caf'])
  // The call ended.
  await act(() => recorder.current.record())
  expect(recorder.current.state).toBe('recording')
})

test('without permission nothing is recorded', async () => {
  jest
    .mocked(Audio.requestRecordingPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never)
  const { result } = await renderHook(() => useRecorder())
  await act(async () => {
    await expect(result.current.record()).rejects.toBeInstanceOf(MicrophoneDenied)
  })
  expect(mockRecorder.record).not.toHaveBeenCalled()
})

test('an iPhone that does not record Opus makes an ordinary audio file', async () => {
  mockRecorder.prepareToRecordAsync.mockRejectedValueOnce(new Error('format'))
  const { recorder } = await recording()
  await act(() => recorder.current.pause())
  await recorder.current.file()
  expect(joined()[1]).toBe('aac')
})

test('throwing it away, or closing the conversation, leaves nothing on the phone', async () => {
  const { recorder, unmount } = await recording()
  await act(() => recorder.current.pause())
  await recorder.current.file()
  await act(() => recorder.current.discard())
  expect(deleteFile).toHaveBeenCalledWith('file:///junto-1.ogg')
  await unmount()
  expect(clearRecordings).toHaveBeenCalled()
})
