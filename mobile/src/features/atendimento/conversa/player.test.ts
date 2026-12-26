import { act, renderHook, waitFor } from '@testing-library/react-native'
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { AppState, type AppStateStatus } from 'react-native'

import { downloadFile } from '@/features/arquivos/files'
import { useToasts } from '@/ui/toast'
import { readSound } from '../../../../modules/visualizador'
import {
  closePlayer,
  nextRate,
  pausePlayback,
  playRecording,
  rateLabel,
  seekRecording,
  stopPlayback,
  usePlayback,
  useHeard,
  useRate,
  useRecording
} from './player'
import { signInAs } from '../../../../testes/render'
import { attachment } from './testMessages'

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(async () => undefined)
}))
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined)
}))
jest.mock('@/features/arquivos/files', () => ({ downloadFile: jest.fn() }))
jest.mock('../../../../modules/visualizador', () => ({ readSound: jest.fn() }))

let broken = ''

function fakePlayer(source: { uri: string }) {
  let held = source
  return {
    get currentStatus() {
      return held.uri.includes(broken || 'none')
        ? { isLoaded: false, duration: 0, error: 'cannot open' }
        : { isLoaded: true, duration: 12, error: null }
    },
    addListener: jest.fn((_name: string, _listener: (status: object) => void) => undefined),
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async () => undefined),
    setPlaybackRate: jest.fn(),
    replace: jest.fn((next: { uri: string }) => {
      held = next
    }),
    remove: jest.fn(),
    holds: () => held.uri
  }
}

const audio = (uuid: string) =>
  attachment({ uuid, name: `${uuid}.mp3`, content_type: 'audio/mpeg' })
const create = jest.mocked(createAudioPlayer)
/** The one that plays. The others only told the length of a recording. */
const player = () =>
  create.mock.results
    .map(({ value }) => value as ReturnType<typeof fakePlayer>)
    .find(({ remove }) => !remove.mock.calls.length)!

/** What the phone tells whoever asked to know that the app came or went. */
const listeners = jest
  .mocked(AppState.addEventListener)
  .mock.calls.flatMap(([event, listener]) => (event === 'change' ? [listener] : []))
const appGoes = (state: AppStateStatus) => listeners.forEach((listener) => listener(state))

const tell = (status: object) => player().addListener.mock.calls[0]![1](status)
const playing = (currentTime: number) =>
  tell({ playing: true, didJustFinish: false, currentTime, duration: 12 })

beforeAll(() => signInAs(['messages:read']))
beforeEach(() => {
  closePlayer()
  create.mockReset()
  create.mockImplementation(((source: { uri: string }) => fakePlayer(source)) as never)
  useRate.setState({ rate: 1 })
  useToasts.setState({ items: [] })
  broken = ''
})

test('one that was played counts as heard', async () => {
  useHeard.setState({ keys: new Set() })
  await playRecording(audio('a1'))
  expect(useHeard.getState().keys.size).toBe(0)
  playing(1)
  expect([...useHeard.getState().keys]).toEqual([usePlayback.getState().key])
})

test('only one recording sounds at a time', async () => {
  await playRecording(audio('a1'))
  playing(3)
  await playRecording(audio('b1'))
  expect(usePlayback.getState()).toMatchObject({ key: 'b1', position: 0 })
  expect(player().holds()).toContain('b1')
  playing(1)
  expect(usePlayback.getState()).toMatchObject({ key: 'b1', state: 'playing', position: 1 })
})

test('a recording goes on from where it was paused, and starts again after its end', async () => {
  await playRecording(audio('a2'))
  playing(5)
  pausePlayback()
  expect(usePlayback.getState()).toMatchObject({ state: 'paused', position: 5 })
  await playRecording(audio('a2'))
  expect(player().play).toHaveBeenCalledTimes(2)
  expect(player().seekTo).not.toHaveBeenCalled()
  tell({ playing: false, didJustFinish: true, currentTime: 12, duration: 12 })
  expect(usePlayback.getState()).toMatchObject({ key: null, position: 0 })
  expect(player().seekTo).toHaveBeenLastCalledWith(0)
})

test('it starts at the moment that was chosen before it was played', async () => {
  seekRecording(audio('a3'), 7)
  await playRecording(audio('a3'))
  expect(player().seekTo).toHaveBeenCalledWith(7)
})

test('the speed is the same for all of them', async () => {
  await playRecording(audio('a4'))
  nextRate()
  expect(rateLabel(useRate.getState().rate)).toBe('1,5×')
  await playRecording(audio('b4'))
  expect(player().setPlaybackRate).toHaveBeenLastCalledWith(1.5)
  nextRate()
  nextRate()
  expect(useRate.getState().rate).toBe(1)
})

test('another one chosen while the first was on its way is the only one that plays', async () => {
  await Promise.all([playRecording(audio('a5')), playRecording(audio('b5'))])
  expect(player().play).toHaveBeenCalledTimes(1)
  expect(player().holds()).toContain('b5')
})

test('a recording on its way does not start after the conversation is closed', async () => {
  const starting = playRecording(audio('a6'))
  closePlayer()
  await starting
  expect(player()).toBeUndefined()
  expect(usePlayback.getState().key).toBeNull()
})

test('what sounds when the app leaves waits, and does not go on by itself when it comes back', async () => {
  await playRecording(audio('a8'))
  playing(4)
  const left = player()
  appGoes('background')
  // The iPhone goes on with every player that is still there.
  expect(left.pause).toHaveBeenCalled()
  expect(left.remove).toHaveBeenCalled()
  expect(usePlayback.getState()).toMatchObject({ key: 'a8', state: 'paused', position: 4 })
  appGoes('active')
  expect(player()).toBeUndefined()

  await playRecording(audio('a8'))
  expect(player().seekTo).toHaveBeenCalledWith(4)
  expect(player().play).toHaveBeenCalledTimes(1)
})

test('it sounds with the ringer off, and in the place of the music of another app', async () => {
  await playRecording(audio('a9'))
  expect(setAudioModeAsync).toHaveBeenLastCalledWith({
    playsInSilentMode: true,
    interruptionMode: 'doNotMix'
  })
})

test('the phone does not lock itself while one is heard', async () => {
  jest.mocked(activateKeepAwakeAsync).mockClear()
  await playRecording(audio('a10'))
  expect(activateKeepAwakeAsync).not.toHaveBeenCalled()
  playing(1)
  playing(2)
  expect(activateKeepAwakeAsync).toHaveBeenCalledTimes(1)
  jest.mocked(deactivateKeepAwake).mockClear()
  pausePlayback()
  expect(deactivateKeepAwake).toHaveBeenCalledTimes(1)
})

describe('the bars of an audio somebody shared', () => {
  const levels = [0.2, 1, 0.4]
  const bring = jest.mocked(downloadFile)
  const local = (uuid: string) => `file:///cache/${uuid}.mp3`

  beforeEach(() => {
    bring.mockReset().mockImplementation(async ({ path }) => local(path.split('/').pop()!))
    jest.mocked(readSound).mockResolvedValue({ seconds: 12.3, levels })
  })

  test('are drawn from the whole of it, brought once, and it is then heard from the phone', async () => {
    const { result, unmount } = await renderHook(() => useRecording(audio('c1')))
    await waitFor(() => expect(result.current).toMatchObject({ seconds: 12.3, levels }))
    await unmount()
    const again = await renderHook(() => useRecording(audio('c1')))
    await waitFor(() => expect(again.result.current?.levels).toBe(levels))
    expect(bring).toHaveBeenCalledTimes(1)
    await playRecording(audio('c1'))
    expect(player().holds()).toBe(local('c1'))
  })

  test('do not keep it from being heard while they come', async () => {
    bring.mockReturnValue(new Promise(() => undefined))
    const { result } = await renderHook(() => useRecording(audio('c2')))
    await waitFor(() => expect(result.current).toMatchObject({ seconds: 12, levels: null }))
    await playRecording(audio('c2'))
    expect(player().holds()).toContain('/uploads/c2')
    expect(player().play).toHaveBeenCalledTimes(1)
  })

  test('wait until it is on the screen, and are left out when it is large', async () => {
    const { result, rerender } = await renderHook(
      ({ seen }: { seen: boolean }) => useRecording(audio('c3'), seen),
      { initialProps: { seen: false } }
    )
    await waitFor(() => expect(result.current?.seconds).toBe(12))
    expect(bring).not.toHaveBeenCalled()
    await rerender({ seen: true })
    await waitFor(() => expect(result.current?.levels).toBe(levels))

    bring.mockClear()
    const large = { ...audio('c4'), size: 60 * 1024 * 1024 }
    const other = await renderHook(() => useRecording(large))
    await waitFor(() => expect(other.result.current?.seconds).toBe(12))
    await act(async () => undefined)
    expect(bring).not.toHaveBeenCalled()
  })
})

test('one that cannot be opened says so, and can be tried again', async () => {
  broken = 'a7'
  await playRecording(audio('a7'))
  expect(usePlayback.getState().key).toBeNull()
  expect(useToasts.getState().items).toHaveLength(1)
  broken = ''
  await playRecording(audio('a7'))
  expect(player().play).toHaveBeenCalledTimes(1)
  stopPlayback()
})
