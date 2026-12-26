import fs from 'node:fs'

import * as generator from '../../scripts/gerar-tema'
import { colors, radius } from './values.generated'

test('the theme is the one the web has now', () => {
  // When this fails the web changed its colours or measures: run `npm run tema` and look at the screens.
  expect(fs.readFileSync(generator.OUTPUT, 'utf8')).toBe(generator.generate())
})

test("the colours are WhatsApp's", () => {
  expect(colors.light).toMatchObject({
    primary: '#1daa61',
    primaryText: '#1b8755',
    foreground: '#0a0a0a',
    chatWallpaper: '#f5f1eb',
    chatBubbleOut: '#d9fdd3',
    chatTickRead: '#007bfc'
  })
  expect(colors.dark).toMatchObject({
    primary: '#21c063',
    primaryForeground: '#0a0a0a',
    foreground: '#fafafa',
    chatBubbleOut: '#144d37'
  })
})

test('on the iPhone the dark theme is black, and what is chosen is grey', () => {
  expect(colors.dark).toMatchObject({ background: '#0a0a0a', page: '#0a0a0a', chosen: '#424445' })
  expect(colors.light).toMatchObject({ background: '#ffffff', page: '#f7f5f3', chosen: '#d9d9d9' })
})

test('both themes have the same names', () => {
  expect(Object.keys(colors.dark)).toEqual(Object.keys(colors.light))
})

test('the measures follow the 12-point radius', () => {
  expect(radius).toEqual({ sm: 8, md: 10, lg: 12, xl: 16 })
})
