/** The recording is measured this often, as WhatsApp's waveform moves. */
export const TICK_MS = 100

/**
 * levelOf is how loud a moment is, from 0 to 1, from the decibels the microphone gives. The square root lifts
 * speech well over the noise of the room.
 */
export const levelOf = (decibels: number | undefined) =>
  decibels === undefined ? 0 : Math.min(1, Math.sqrt(10 ** (decibels / 20)) * 1.6)

/** barsOf draws the whole recording in so many bars, each the loudest moment of its part. */
export const barsOf = (levels: number[], bars: number) =>
  Array.from({ length: bars }, (_, bar) => {
    const from = Math.floor((bar * levels.length) / bars)
    const to = Math.max(from + 1, Math.floor(((bar + 1) * levels.length) / bars))
    return Math.max(0, ...levels.slice(from, to))
  })
