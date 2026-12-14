import { describe, expect, it } from 'vitest'
import { levelsOf } from './waveform'

describe('levelsOf', () => {
  it('scales the loudest slice to 1 and keeps silence at 0', () => {
    const samples = new Float32Array(4 * 64)
    samples.fill(0.5, 0, 64)
    samples.fill(0.25, 64, 128)
    const levels = levelsOf(samples, 4)
    expect(levels).toHaveLength(4)
    expect(levels[0]).toBeCloseTo(1)
    expect(levels[1]).toBeCloseTo(0.5)
    expect(levels[2]).toBe(0)
    expect(levels[3]).toBe(0)
  })

  it('returns flat bars for a silent recording', () => {
    expect(levelsOf(new Float32Array(100), 5)).toEqual([0, 0, 0, 0, 0])
  })
})
