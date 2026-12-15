// The recorder's waveform: one level per tick of the microphone, drawn as WhatsApp's bars.

// A level every tenth of a second, as WhatsApp's waveform moves while it records.
export const LEVEL_INTERVAL_MS = 100

/**
 * How loud a slice of the microphone signal is, from 0 to 1. The square root lifts speech
 * well clear of the room's hiss, which stays near zero and is drawn as dots.
 * @param {Float32Array} samples
 */
export function levelOf (samples) {
  if (!samples?.length) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / samples.length)
  return Math.min(1, Math.sqrt(rms) * 1.6)
}

/**
 * The recording's levels as `count` bars, each the loudest moment in its share,
 * for the paused recording drawn across the slider.
 * @param {number[]} levels
 * @param {number} count
 */
export function barsFor (levels, count) {
  if (!levels.length || count <= 0) return new Array(Math.max(count, 0)).fill(0)
  const bars = []
  for (let bar = 0; bar < count; bar++) {
    const start = Math.floor((bar * levels.length) / count)
    const end = Math.max(Math.floor(((bar + 1) * levels.length) / count), start + 1)
    bars.push(Math.max(...levels.slice(start, Math.min(end, levels.length))))
  }
  return bars
}

/**
 * The newest `count` levels for the live waveform, which fills from the right.
 * @param {number[]} levels
 * @param {number} count
 */
export function latestLevels (levels, count) {
  return levels.slice(Math.max(levels.length - count, 0))
}

// A recording's file name, by when it was made: voice-20261215-143005.ogg.
export function voiceFileName (date, extension) {
  const pad = (n) => String(n).padStart(2, '0')
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `voice-${stamp}.${extension}`
}

// The extension for what the browser recorded, when it could not be made Ogg.
export function extensionFor (type) {
  const base = (type || '').toLowerCase().split(';')[0]
  if (base === 'audio/ogg') return 'ogg'
  if (base === 'audio/webm') return 'webm'
  if (base === 'audio/mp4' || base === 'audio/aac') return 'm4a'
  return 'audio'
}
