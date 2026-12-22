import fs from 'node:fs'

import * as generator from '../../scripts/gerar-tema'
import { colors, radius, text } from './values.generated'

test('the theme is the one the web has now', () => {
  // When this fails the web changed its colours or measures: run `npm run tema` and look at the screens.
  expect(fs.readFileSync(generator.OUTPUT, 'utf8')).toBe(generator.generate())
})

test('the colours are the ones of the visual identity', () => {
  expect(colors.light).toMatchObject({
    primary: '#216bd4',
    ring: '#2781f6',
    foreground: '#0b2236',
    accent: '#ebf3fd',
    mutedForeground: '#56626e',
    chatBubbleOut: '#eff0eb'
  })
  expect(colors.dark).toMatchObject({
    background: '#0b2236',
    primary: '#7ac0ff',
    foreground: '#ebf3fd'
  })
})

test('both themes have the same names', () => {
  expect(Object.keys(colors.dark)).toEqual(Object.keys(colors.light))
})

test('the measures follow the 12-point radius', () => {
  expect(radius).toEqual({ sm: 8, md: 10, lg: 12, xl: 16 })
  expect(text.heading).toMatchObject({ size: 16, weight: 600, lineHeight: 24 })
})
