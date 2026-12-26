import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus
} from 'expo-audio'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { AppState } from 'react-native'
import { create } from 'zustand'

import { t } from '@/i18n'
import { downloadFile } from '@/features/arquivos/files'
import { onSignOut } from '@/session'
import { isVoiceMessage } from '@/shared/atendimento'
import { toast } from '@/ui/toast'
import { readSound } from '../../../../modules/visualizador'
import { fileKey, filePath, pictureSource, PREVIEW_MAX_BYTES, type FileLike } from './attachments'
import { fileReader } from './fileReader'
import { loudness } from './opus'
import { bringVoice } from './voiceFile'

// The recordings of a conversation. There is one player for all of them, so only one sounds at a time.

/** What is known of a recording before it plays. */
interface Recording {
  source: AudioSource
  /** Zero when it is not known yet. */
  seconds: number
  /** The height of each bar, from 0 to 1; null when the sound was not read. */
  levels: number[] | null
}

interface Playback {
  /** The recording on the player. */
  key: string | null
  state: 'loading' | 'playing' | 'paused'
  position: number
  /** Its length, once the player knows it. */
  seconds?: number
}

export const BARS = 40
const RATES = [1, 1.5, 2]
const UPDATE_MS = 100
const LENGTH_WAIT_MS = 10_000

export const usePlayback = create<Playback>(() => ({ key: null, state: 'paused', position: 0 }))

/** The speed is the same for every recording. */
export const useRate = create(() => ({ rate: 1 }))

/** The recordings heard since the app was opened, whose microphone turns blue as in WhatsApp. */
export const useHeard = create<{ keys: ReadonlySet<string> }>(() => ({ keys: new Set() }))

// ---------------------------------------------------------------- what is known of each one

const recordings = fileReader(async (file): Promise<Recording> => {
  if (isVoiceMessage(file)) {
    const { uri, recording } = await bringVoice(file)
    if (recording) {
      return { source: { uri }, seconds: recording.seconds, levels: loudness(recording, BARS) }
    }
    return { source: { uri }, seconds: await secondsOf({ uri }), levels: null }
  }
  const source = pictureSource(filePath(file))
  return { source, seconds: await secondsOf(source), levels: null }
})

/** An audio somebody shared can be heard at once. Its bars are drawn from the whole of it, which comes after. */
const wholes = fileReader(async (file): Promise<Recording> => {
  const known = await recordings.of(file)
  const uri = await downloadFile({ name: file.name, path: filePath(file) })
  const { seconds, levels } = await readSound(uri, BARS)
  const whole = { source: { uri }, seconds: seconds || known.seconds, levels }
  // From now on it is heard from the phone.
  return recordings.put(file, Promise.resolve(whole))
})

/** secondsOf asks how long an audio is, bringing only its beginning. A slow one plays all the same. */
async function secondsOf(source: AudioSource) {
  const probe = createAudioPlayer(source)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<number>((resolve, reject) => {
      const onStatus = ({ isLoaded, duration, error }: AudioStatus) => {
        if (error) reject(new Error(error))
        else if (isLoaded) resolve(duration)
      }
      probe.addListener('playbackStatusUpdate', onStatus)
      onStatus(probe.currentStatus)
      timer = setTimeout(() => resolve(0), LENGTH_WAIT_MS)
    })
  } finally {
    clearTimeout(timer)
    probe.remove()
  }
}

/** useRecording reads a recording for its bars and its length. The whole of it only comes once it is `seen`. */
export function useRecording(file: FileLike, seen = true) {
  const recording = recordings.useRead(file)
  const plain = recording?.levels === null
  const whole = wholes.useRead(file, seen && plain && file.size <= PREVIEW_MAX_BYTES)
  return whole ?? recording
}

// ---------------------------------------------------------------- playing

let player: AudioPlayer | null = null
/** The recording the player holds, which may not be the last one touched. */
let loaded: string | null = null

function onStatus(status: AudioStatus) {
  const { key, state } = usePlayback.getState()
  if (!key || key !== loaded) return
  if (status.error) {
    loaded = null
    stopPlayback()
    toast.error(t('globals.messages.somethingWentWrong'))
  } else if (status.didJustFinish) {
    // As in WhatsApp, one that ended goes back to its start.
    stopPlayback()
  } else if (status.playing) {
    usePlayback.setState({
      state: 'playing',
      position: status.currentTime,
      seconds: status.duration
    })
  } else if (state === 'playing') {
    usePlayback.setState({ state: 'paused', position: status.currentTime })
  }
}

/** playRecording plays a recording from where it was left, in the place of any other. */
export async function playRecording(file: FileLike) {
  const key = fileKey(file)
  const { key: before } = usePlayback.getState()
  usePlayback.setState(
    before === key
      ? { state: 'loading' }
      : { key, state: 'loading', position: 0, seconds: undefined }
  )
  if (loaded === key) {
    player?.play()
    return
  }
  player?.pause()
  try {
    const { source } = await recordings.of(file)
    // As in WhatsApp, heard with the ringer off too, and in the place of the music of another app.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' })
    const now = usePlayback.getState()
    // Another one was chosen meanwhile, or the conversation was closed.
    if (now.key !== key || now.state !== 'loading') return
    if (player) player.replace(source)
    else {
      player = createAudioPlayer(source, { updateInterval: UPDATE_MS })
      player.addListener('playbackStatusUpdate', onStatus)
    }
    loaded = key
    player.setPlaybackRate(useRate.getState().rate)
    if (now.position) await player.seekTo(now.position)
    // The app may have left meanwhile, and the player with it.
    if (loaded === key) player.play()
  } catch (error) {
    if (usePlayback.getState().key !== key) return
    stopPlayback()
    toast.error(error)
  }
}

export function pausePlayback() {
  player?.pause()
  if (usePlayback.getState().state !== 'paused') usePlayback.setState({ state: 'paused' })
}

/** stopPlayback ends what is sounding and goes back to its start. */
export function stopPlayback() {
  player?.pause()
  if (loaded) void player?.seekTo(0)
  usePlayback.setState({ key: null, state: 'paused', position: 0 })
}

/** letPlayerGo stops what is sounding, which can only go on with another player. */
function letPlayerGo() {
  pausePlayback()
  player?.remove()
  player = null
  loaded = null
}

/** closePlayer lets the phone's audio go, when the conversation is closed. */
export function closePlayer() {
  letPlayerGo()
  usePlayback.setState({ key: null, position: 0 })
}

// By itself the iPhone goes on with what was sounding as soon as the app comes back, hours later and behind the lock.
AppState.addEventListener('change', (state) => {
  if (state === 'background') letPlayerGo()
})

const AWAKE = 'gravacao'

// Nobody touches the phone while they listen: it would lock itself in the middle.
usePlayback.subscribe(({ key, state }, before) => {
  if (state === before.state) return
  if (key && state === 'playing') {
    useHeard.setState(({ keys }) => (keys.has(key) ? {} : { keys: new Set(keys).add(key) }))
  }
  if (state === 'playing') activateKeepAwakeAsync(AWAKE).catch(() => undefined)
  else if (before.state === 'playing') deactivateKeepAwake(AWAKE).catch(() => undefined)
})

/** seekRecording goes to a moment of a recording, even before it is played. */
export function seekRecording(file: FileLike, seconds: number) {
  const key = fileKey(file)
  if (usePlayback.getState().key === key) usePlayback.setState({ position: seconds })
  else {
    player?.pause()
    usePlayback.setState({ key, state: 'paused', position: seconds, seconds: undefined })
  }
  if (loaded === key) void player?.seekTo(seconds)
}

/** nextRate changes the speed of every recording: 1×, 1,5× and 2×. */
export function nextRate() {
  const { rate } = useRate.getState()
  const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]!
  useRate.setState({ rate: next })
  player?.setPlaybackRate(next)
}

export const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`

onSignOut(() => {
  closePlayer()
  useHeard.setState({ keys: new Set() })
})
