// Reads a voice message's waveform in the browser, the way WhatsApp draws it in its player.

export const BAR_COUNT = 40
// Reading every 16th sample is plenty for 40 bars and keeps long recordings quick.
const SAMPLE_STEP = 16

// One read per file for the whole session: the same message is drawn again on every visit.
const cache = new Map()

// levelsOf splits the samples into count slices and returns each slice's loudness, from 0 to 1.
export function levelsOf(samples, count = BAR_COUNT) {
  const size = Math.max(Math.floor(samples.length / count), 1)
  const levels = []
  for (let bar = 0; bar < count; bar++) {
    const end = Math.min((bar + 1) * size, samples.length)
    let sum = 0
    let n = 0
    for (let i = bar * size; i < end; i += SAMPLE_STEP) {
      sum += samples[i] * samples[i]
      n++
    }
    levels.push(n ? Math.sqrt(sum / n) : 0)
  }
  const loudest = Math.max(...levels)
  return levels.map((level) => (loudest > 0 ? level / loudest : 0))
}

async function read(url) {
  const AudioContext = window.OfflineAudioContext || window.webkitOfflineAudioContext
  if (!AudioContext) throw new Error('audio decoding is not supported')
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`audio download failed: ${response.status}`)
  const audio = await new AudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer())
  return { peaks: levelsOf(audio.getChannelData(0)), duration: audio.duration }
}

// loadWaveform resolves to { peaks, duration } for the audio at url.
export function loadWaveform(url) {
  if (!cache.has(url)) cache.set(url, read(url))
  return cache.get(url)
}
