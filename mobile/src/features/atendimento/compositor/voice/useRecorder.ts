import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioMode,
  type RecordingOptions
} from 'expo-audio'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import { deleteFile } from '@/lib/files'
import { LEVEL_INTERVAL_MS, levelOf } from '@/shared/atendimento'
import { usePlayback } from '../../conversa/player'
import { clearRecordings } from '../upload'
import { joinPieces } from './join'

// The microphone, as WhatsApp's recorder uses it. The iPhone only closes a file when the recording stops, and one
// that is open cannot be heard: each pause ends a piece, and the pieces are joined to be heard and sent.

/** Opus becomes a voice message. AAC, only if the iPhone refuses the first, arrives as an audio file. */
export type Format = 'opus' | 'aac'

const voice = (extension: string, outputFormat: string, sampleRate: number): RecordingOptions => ({
  extension,
  sampleRate,
  numberOfChannels: 1,
  bitRate: 32_000,
  isMeteringEnabled: true,
  ios: { outputFormat, audioQuality: AudioQuality.HIGH },
  android: { outputFormat: 'aac_adts', audioEncoder: 'aac' },
  web: {}
})

const FORMATS: Record<Format, RecordingOptions> = {
  opus: voice('.caf', 'opus', 48_000),
  aac: voice('.aac', IOSOutputFormat.MPEG4AAC, 44_100)
}

/** Heard by the speaker, with the ringer off too, and without the music of another app, which goes on afterwards. */
const LISTENING: Partial<AudioMode> = {
  allowsRecording: false,
  playsInSilentMode: true,
  interruptionMode: 'doNotMix'
}

/** The iPhone tells the loudness in decibels, and the rule measures a sound: it gets one sample that loud. */
const soundOf = (decibels: number | undefined) =>
  Float32Array.from(decibels === undefined ? [] : [10 ** (decibels / 20)])

type RecorderState = 'starting' | 'recording' | 'paused'

/** Thrown when the person does not let the app use the microphone. */
export class MicrophoneDenied extends Error {}

export function useRecorder() {
  const recorder = useAudioRecorder(FORMATS.aac)
  const [state, setState] = useState<RecorderState>('starting')
  const [seconds, setSeconds] = useState(0)
  /** How loud each moment was. */
  const [levels, setLevels] = useState<number[]>([])
  const pieces = useRef<{ uris: string[]; seconds: number; format: Format }>({
    uris: [],
    seconds: 0,
    format: 'opus'
  })
  const joined = useRef<{ count: number; file: Promise<UploadFile> }>(null)
  /** The end of the last piece. There is none while it records. */
  const ended = useRef<Promise<void> | null>(Promise.resolve())
  const present = useRef(true)

  const prepare = async () => {
    const { current } = pieces
    try {
      await recorder.prepareToRecordAsync(FORMATS[current.format])
    } catch (error) {
      if (current.format === 'aac' || current.uris.length) throw error
      current.format = 'aac'
      await recorder.prepareToRecordAsync(FORMATS.aac)
    }
  }

  /** Begins, or goes on after a pause. One that cannot go on, as during a call, is as it was: paused. */
  const record = async () => {
    setState('starting')
    try {
      const { granted } = await requestRecordingPermissionsAsync()
      if (!granted) throw new MicrophoneDenied()
      await setAudioModeAsync({ ...LISTENING, allowsRecording: true })
      await prepare()
      // The conversation was closed meanwhile.
      if (!present.current) return
      recorder.record()
    } catch (error) {
      if (pieces.current.seconds) setState('paused')
      throw error
    }
    ended.current = null
    setState('recording')
  }

  const endPiece = async () => {
    setState('paused')
    pieces.current.seconds += recorder.getStatus().durationMillis / 1000
    setSeconds(pieces.current.seconds)
    await recorder.stop()
    if (recorder.uri) pieces.current.uris.push(recorder.uri)
    // A call that took the microphone also refuses this, and the piece is already kept.
    await setAudioModeAsync(LISTENING).catch(() => undefined)
  }

  const pause = () => (ended.current ??= endPiece())

  const forget = () => {
    joined.current?.file.then(({ uri }) => deleteFile(uri)).catch(() => undefined)
    joined.current = null
  }

  const isRecording = state === 'recording'
  useEffect(() => {
    if (!isRecording) return
    const stop = () => void pause().catch(() => undefined)
    // Nobody touches the screen while speaking, and an iPhone that locks itself ends the recording.
    activateKeepAwakeAsync('microfone').catch(() => undefined)
    const timer = setInterval(() => {
      const { isRecording: running, durationMillis, metering } = recorder.getStatus()
      // A call, or another app, took the microphone.
      if (!running) return stop()
      setSeconds(pieces.current.seconds + durationMillis / 1000)
      setLevels((before) => [...before, levelOf(soundOf(metering))])
    }, LEVEL_INTERVAL_MS)
    // Nothing is recorded with the app out of sight.
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'background') stop()
    })
    // Nor what the person hears meanwhile: a recording of the conversation takes the place of the microphone.
    const quiet = usePlayback.subscribe((now) => {
      if (now.state === 'loading') stop()
    })
    return () => {
      clearInterval(timer)
      app.remove()
      quiet()
      deactivateKeepAwake('microfone').catch(() => undefined)
    }
    // `pause` only depends on what is kept outside the drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording, recorder])

  useEffect(() => {
    present.current = true
    return () => {
      present.current = false
      clearRecordings()
      void setAudioModeAsync(LISTENING).catch(() => undefined)
    }
  }, [])

  return {
    state,
    seconds,
    levels,
    record,
    pause,
    /** Everything recorded so far, in one file. */
    file: () => {
      const { uris, format } = pieces.current
      if (joined.current?.count !== uris.length) {
        forget()
        const file = joinPieces(uris, format)
        joined.current = { count: uris.length, file }
        // One that failed is tried again the next time.
        file.catch(() => {
          joined.current = null
        })
      }
      return joined.current.file
    },
    /** Throws away what was recorded. */
    discard: async () => {
      await pause().catch(() => undefined)
      forget()
    }
  }
}
