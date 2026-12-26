import { onScopeDispose, ref, shallowRef } from 'vue'
import { LEVEL_INTERVAL_MS, levelOf } from './levels'

// In order of preference: Ogg Opus as WhatsApp takes it (Firefox), WebM Opus to move into Ogg
// (Chrome, Edge), then what the browser has (Safari's MP4, sent as a plain audio file).
const PREFERRED_TYPES = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

// Whether this browser can record from the microphone at all: it needs a secure page.
export function canRecordVoice () {
  if (typeof window === 'undefined') return false
  return (
    typeof window.MediaRecorder !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    !!(window.AudioContext || window.webkitAudioContext)
  )
}

export function pickRecordingType (isSupported = (type) => window.MediaRecorder.isTypeSupported(type)) {
  return PREFERRED_TYPES.find((type) => isSupported(type)) || ''
}

/**
 * The microphone as WhatsApp's recorder uses it: record, pause, listen back, resume, finish.
 * state: idle, starting (asking for the microphone), recording, paused.
 */
export function useVoiceRecorder () {
  const state = ref('idle')
  // Milliseconds recorded, pauses left out.
  const elapsed = ref(0)
  // One loudness per tick while recording, for the waveform.
  const levels = shallowRef([])

  let session = 0
  let stream = null
  let context = null
  let analyser = null
  let samples = null
  let recorder = null
  let chunks = []
  let ticker = null
  let segmentStart = 0
  let recordedBefore = 0

  const tick = () => {
    if (state.value !== 'recording' || !analyser) return
    elapsed.value = recordedBefore + (performance.now() - segmentStart)
    analyser.getFloatTimeDomainData(samples)
    levels.value = [...levels.value, levelOf(samples)]
  }

  const release = () => {
    clearInterval(ticker)
    ticker = null
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null
      recorder.stop()
    }
    recorder = null
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    context?.close().catch(() => {})
    context = null
    analyser = null
  }

  // Lets the microphone go and forgets the recording.
  const reset = () => {
    session++
    release()
    chunks = []
    levels.value = []
    elapsed.value = 0
    recordedBefore = 0
    state.value = 'idle'
  }

  // Rejects with the browser's error when the microphone is refused (NotAllowedError) or missing.
  const start = async () => {
    if (state.value !== 'idle') return
    const current = ++session
    state.value = 'starting'
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      })
      // Discarded while the browser asked for the microphone.
      if (current !== session) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      stream = media
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      context = new AudioContextClass()
      if (context.state === 'suspended') await context.resume()
      if (current !== session) return

      // WhatsApp takes a voice message only as mono Opus, so a stereo microphone is mixed down first.
      const source = context.createMediaStreamSource(stream)
      const mono = context.createGain()
      mono.channelCount = 1
      mono.channelCountMode = 'explicit'
      mono.channelInterpretation = 'speakers'
      const destination = context.createMediaStreamDestination()
      destination.channelCount = 1
      analyser = context.createAnalyser()
      analyser.fftSize = 2048
      samples = new Float32Array(analyser.fftSize)
      source.connect(mono)
      mono.connect(destination)
      mono.connect(analyser)

      const mimeType = pickRecordingType()
      recorder = new MediaRecorder(destination.stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000
      })
      const recorded = chunks
      recorder.ondataavailable = (event) => {
        if (event.data?.size) recorded.push(event.data)
      }
      recorder.start()
      segmentStart = performance.now()
      state.value = 'recording'
      ticker = setInterval(tick, LEVEL_INTERVAL_MS)
    } catch (error) {
      if (current === session) reset()
      throw error
    }
  }

  const pause = () => {
    if (state.value !== 'recording') return
    tick()
    recorder.pause()
    recordedBefore = elapsed.value
    state.value = 'paused'
  }

  const resume = () => {
    if (state.value !== 'paused' || !recorder) return
    recorder.resume()
    segmentStart = performance.now()
    state.value = 'recording'
  }

  const typeOf = () => recorder?.mimeType || PREFERRED_TYPES.find((type) => chunks[0]?.type?.startsWith(type)) || ''

  // What is recorded so far, to listen to while paused.
  const snapshot = () =>
    new Promise((resolve) => {
      const type = typeOf()
      if (!recorder || recorder.state === 'inactive') {
        resolve(new Blob(chunks, { type }))
        return
      }
      recorder.addEventListener(
        'dataavailable',
        () => queueMicrotask(() => resolve(new Blob(chunks, { type }))),
        { once: true }
      )
      recorder.requestData()
    })

  // Ends the recording: resolves to { blob, duration } and lets the microphone go. A reset meanwhile takes nothing
  // from it.
  const finish = () =>
    new Promise((resolve) => {
      if (!recorder) {
        resolve(null)
        return
      }
      tick()
      const current = session
      const recorded = chunks
      const type = typeOf()
      const duration = elapsed.value
      clearInterval(ticker)
      ticker = null
      recorder.addEventListener(
        'stop',
        () =>
          queueMicrotask(() => {
            if (current === session) {
              recorder = null
              release()
              state.value = 'paused'
            }
            resolve({ blob: new Blob(recorded, { type }), duration })
          }),
        { once: true }
      )
      recorder.stop()
    })

  onScopeDispose(reset)

  return { state, elapsed, levels, start, pause, resume, snapshot, finish, reset }
}
