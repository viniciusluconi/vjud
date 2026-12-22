import { createAudioPlayer } from 'expo-audio'

import { useToasts } from '@/ui/toast'
import {
  closePlayer,
  nextRate,
  pausePlayback,
  playRecording,
  rateLabel,
  seekRecording,
  stopPlayback,
  usePlayback,
  useRate
} from './player'
import { signInAs } from '../../../../testes/render'
import { attachment } from './testMessages'

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(async () => undefined)
}))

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
