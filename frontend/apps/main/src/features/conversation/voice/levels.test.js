import { describe, expect, it } from 'vitest'
import { barsFor, extensionFor, latestLevels, levelOf, voiceFileName } from './levels'

describe('levelOf', () => {
  it('is zero for silence and grows with loudness up to one', () => {
    expect(levelOf(new Float32Array(128))).toBe(0)
    expect(levelOf(new Float32Array())).toBe(0)
    const quiet = levelOf(new Float32Array(128).fill(0.01))
    const loud = levelOf(new Float32Array(128).fill(0.2))
    expect(quiet).toBeGreaterThan(0)
    expect(loud).toBeGreaterThan(quiet)
    expect(levelOf(new Float32Array(128).fill(1))).toBe(1)
  })
})

describe('barsFor', () => {
  it('keeps the loudest level of each share', () => {
    expect(barsFor([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3])
  })

  it('stretches a short recording across every bar', () => {
    expect(barsFor([0.5, 1], 4)).toEqual([0.5, 0.5, 1, 1])
  })

  it('draws nothing recorded as flat', () => {
    expect(barsFor([], 3)).toEqual([0, 0, 0])
  })
})

describe('latestLevels', () => {
  it('keeps the newest levels', () => {
    expect(latestLevels([1, 2, 3, 4], 2)).toEqual([3, 4])
    expect(latestLevels([1], 3)).toEqual([1])
  })
})

describe('voice file names', () => {
  it('names the recording by its time', () => {
    expect(voiceFileName(new Date(2026, 11, 5, 9, 3, 7), 'ogg')).toBe('voice-20261205-090307.ogg')
  })

  it('picks the extension from the recorded type', () => {
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg')
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm')
    expect(extensionFor('audio/mp4')).toBe('m4a')
    expect(extensionFor('')).toBe('audio')
  })
})
