import { describe, expect, it } from 'vitest'
import { AVATAR_COLORS, avatarColor, avatarLetter } from './avatar'

describe('avatarLetter', () => {
  it('takes the first letter of a name, as WhatsApp does', () => {
    expect(avatarLetter('daniel alves')).toBe('D')
    expect(avatarLetter('  Érica')).toBe('É')
  })

  it('leaves numbers and symbols to the person icon', () => {
    expect(avatarLetter('+55 11 91234 5678')).toBe('')
    expect(avatarLetter('5511912345678')).toBe('')
    expect(avatarLetter('😀 Ana')).toBe('')
    expect(avatarLetter('')).toBe('')
    expect(avatarLetter(undefined)).toBe('')
  })
})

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
