import fs from 'node:fs'

import * as generator from '../../scripts/gerar-tema'
import { bubbles, colors, radius } from './values.generated'

test('the theme is the one the web has now', () => {
  // When this fails the web changed its colours or measures: run `npm run tema` and look at the screens.
  expect(fs.readFileSync(generator.OUTPUT, 'utf8')).toBe(generator.generate())
})

test("the colours are WhatsApp's", () => {
  expect(colors.light).toMatchObject({
    primary: '#171616',
    primaryText: '#1b8755',
    foreground: '#0a0a0a',
    background: '#ffffff',
    page: '#f7f5f3',
    chosen: '#f1eeeb',
    chatWallpaper: '#ffffff',
    chatBubbleIn: '#eeeeee',
    chatBubbleOut: '#2a91fd',
    chatTickRead: '#007bfc'
  })
  expect(colors.dark).toMatchObject({
    primary: '#fafafa',
    primaryForeground: '#0a0a0a',
    foreground: '#fafafa',
    background: '#161717',
    chatBubbleOut: '#06478d'
  })
})

test('a bubble only changes colours that the theme has', () => {
  for (const { light, dark } of Object.values(bubbles)) {
    expect(Object.keys(dark)).toEqual(Object.keys(light))
    for (const name of Object.keys(light)) expect(colors.light).toHaveProperty(name)
  }
})

test('both themes have the same names', () => {
  expect(Object.keys(colors.dark)).toEqual(Object.keys(colors.light))
})

test('the measures follow the 12-point radius', () => {
  expect(radius).toEqual({ sm: 8, md: 10, lg: 12, xl: 16 })
})
