import { describe, expect, it } from 'vitest'
import { AVATAR_COLORS, avatarColor } from './avatar'

describe('avatarColor', () => {
  it('picks one of WhatsApp colours, the same one every time for a name', () => {
    const color = avatarColor('Maria Souza')
    expect(AVATAR_COLORS).toContain(color)
    expect(avatarColor('  maria   souza ')).toBe(color)
  })

  it('spreads names over the colours', () => {
    const names = Array.from({ length: 200 }, (_, i) => `Contato ${i}`)
    expect(new Set(names.map(avatarColor)).size).toBe(AVATAR_COLORS.length)
  })

  it('handles a missing name', () => {
    expect(AVATAR_COLORS).toContain(avatarColor(''))
    expect(AVATAR_COLORS).toContain(avatarColor(null))
  })
})
