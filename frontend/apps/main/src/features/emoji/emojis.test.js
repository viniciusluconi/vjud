import { beforeEach, describe, expect, it } from 'vitest'
import { loadEmojis, recentEmojis, rememberEmoji, searchEmojis, takesTone, TONES, withTone } from './emojis'

const all = (categories) => categories.flatMap((category) => category.emojis)

describe('loadEmojis', () => {
  it('has every WhatsApp emoji once, by category', async () => {
    const categories = await loadEmojis('pt-BR', 'Bandeira')
    expect(categories.map(({ key, emojis }) => [key, emojis.length])).toMatchInlineSnapshot(`
      [
        [
          "people",
          462,
        ],
        [
          "nature",
          214,
        ],
        [
          "food",
          130,
        ],
        [
          "activities",
          122,
        ],
        [
          "travel",
          131,
        ],
        [
          "objects",
          226,
        ],
        [
          "symbols",
          302,
        ],
        [
          "flags",
          260,
        ],
      ]
    `)
    expect(new Set(all(categories).map(({ emoji }) => emoji)).size).toBe(1847)
  })

  it.each(['pt-BR', 'en-US'])('has words to find each one by in %s', async (locale) => {
    const categories = await loadEmojis(locale, 'Flag')
    expect(all(categories).filter(({ words }) => !words.length)).toEqual([])
  })
})

describe('searchEmojis', () => {
  const search = async (text, locale = 'pt-BR', flag = 'Bandeira') => searchEmojis(await loadEmojis(locale, flag), text)

  it('finds by whole words first, then by how words start', async () => {
    const cats = await search('gato')
    expect(cats).toHaveLength(12)
    expect(cats).toContain('🐈')
    const love = await search('cora')
    expect(love).toContain('❤️')
  })

  it('ignores accents and case, and needs every word typed', async () => {
    expect(await search('CORAÇAO vermelho')).toContain('❤️')
    expect(await search('coracao vermelho')).not.toContain('💙')
  })

  it('finds a flag by its country, in the language of the panel', async () => {
    expect(await search('bandeira brasil')).toEqual(['🇧🇷'])
    expect(await search('alemanha')).toEqual(['🇩🇪'])
    expect(await search('germany', 'en-US', 'Flag')).toEqual(['🇩🇪'])
  })

  it('finds nothing for blanks or for a word that no emoji has', async () => {
    expect(await search('  ')).toEqual([])
    expect(await search('xyzxyz')).toEqual([])
  })
})

describe('skin tones', () => {
  it('goes on people and hands only', () => {
    expect(['👍', '🧑‍⚖️', '🕵️', '👩‍❤️‍👨', '🤝'].every(takesTone)).toBe(true)
    // A family, one that already has a tone, and things without skin.
    expect(['🧑‍🧑‍🧒', '👍🏽', '😀', '❤️', '🇧🇷'].some(takesTone)).toBe(false)
  })

  it('colours everyone in the emoji', () => {
    expect(withTone('👍', '')).toBe('👍')
    expect(withTone('👍', TONES[3])).toBe('👍🏽')
    expect(withTone('☝️', TONES[1])).toBe('☝🏻')
    expect(withTone('🕵️‍♀️', TONES[5])).toBe('🕵🏿‍♀️')
    expect(withTone('👩‍❤️‍👨', TONES[2])).toBe('👩🏼‍❤️‍👨🏼')
  })
})

describe('rememberEmoji', () => {
  beforeEach(() => (recentEmojis.value = []))

  it('keeps the last 24, each once and the newest first', () => {
    const picked = Array.from({ length: 30 }, (_, index) => String.fromCodePoint(0x1f600 + index))
    picked.forEach(rememberEmoji)
    rememberEmoji(picked[20])
    expect(recentEmojis.value).toHaveLength(24)
    expect(recentEmojis.value.slice(0, 2)).toEqual([picked[20], picked[29]])
    expect(new Set(recentEmojis.value).size).toBe(24)
  })
})
