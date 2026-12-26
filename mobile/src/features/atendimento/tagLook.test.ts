import { iconOf, shownOver, textOver } from './tagLook'

test('a tag without an icon of its own, or with one this version does not know, has the label', () => {
  expect(iconOf('gavel')).toBe('gavel-rounded')
  for (const icon of [undefined, '', 'made-up']) expect(iconOf(icon)).toBe('sell-rounded')
})

test('the text over a tag stands out', () => {
  expect(textOver('#ffff00', ['#ffffff', '#0a0a0a'])).toBe('#0a0a0a')
  expect(textOver('#101080', ['#ffffff', '#0a0a0a'])).toBe('#ffffff')
})

test('a colour close to the background is moved away from it, and the others stay', () => {
  expect(shownOver('#ff0000', false)).toBe('#ff0000')
  expect(shownOver('#ff0000', true)).toBe('#ff0000')
  expect(shownOver('#ffffff', false)).not.toBe('#ffffff')
  expect(shownOver('#000000', true)).not.toBe('#000000')
})
