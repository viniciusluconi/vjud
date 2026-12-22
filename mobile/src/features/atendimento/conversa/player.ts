import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus
} from 'expo-audio'
import { useEffect, useState } from 'react'
import { create } from 'zustand'

import { t } from '@/i18n'
import { onSignOut } from '@/session'
import { toast } from '@/ui/toast'
import { filePath, isVoice, pictureSource, type FileLike } from './attachments'
import { loudness } from './opus'
import { bringVoice } from './voiceFile'

// The recordings of a conversation. There is one player for all of them, so only one sounds at a time.

/** What is known of a recording before it plays. */
interface Recording {
  source: AudioSource
  /** Zero when it is not known yet. */
  seconds: number
  /** The height of each bar, from 0 to 1; null when the sound could not be read. */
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

export const audioKey = (file: FileLike) => file.uuid || file.url

// ---------------------------------------------------------------- what is known of each one

const recordings = new Map<string, Promise<Recording>>()

async function read(file: FileLike): Promise<Recording> {
  if (isVoice(file)) {
    const { uri, recording } = await bringVoice(file)
    if (recording) {
      return { source: { uri }, seconds: recording.seconds, levels: loudness(recording, BARS) }
    }
    return { source: { uri }, seconds: await secondsOf({ uri }), levels: null }
  }
  const source = pictureSource(filePath(file))
  return { source, seconds: await secondsOf(source), levels: null }
}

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

function recordingOf(file: FileLike) {
  const key = audioKey(file)
  let recording = recordings.get(key)
  if (!recording) {
    recording = read(file)
    recordings.set(key, recording)
    // One that failed is tried again the next time it is needed.
    recording.catch(() => recordings.delete(key))
  }
  return recording
}

/** useRecording reads a recording when it comes to the screen, for its bars and its length. */
export function useRecording(file: FileLike) {
  const [recording, setRecording] = useState<Recording>()
  const key = audioKey(file)
  useEffect(() => {
    let current = true
    recordingOf(file).then(
      (found) => {
        if (current) setRecording(found)
      },
      () => undefined
    )
    return () => {
      current = false
    }
    // The file is the same while its key is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return recording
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
  const key = audioKey(file)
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
    const { source } = await recordingOf(file)
    // Heard with the ringer off too, as in WhatsApp.
    await setAudioModeAsync({ playsInSilentMode: true })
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
    player.play()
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

/** closePlayer lets the phone's audio go, when the conversation is closed. */
export function closePlayer() {
  usePlayback.setState({ key: null, state: 'paused', position: 0 })
  player?.pause()
  player?.remove()
  player = null
  loaded = null
}

/** seekRecording goes to a moment of a recording, even before it is played. */
export function seekRecording(file: FileLike, seconds: number) {
  const key = audioKey(file)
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

// The files brought from the server are deleted when the person leaves.
onSignOut(() => {
  closePlayer()
  recordings.clear()
})
