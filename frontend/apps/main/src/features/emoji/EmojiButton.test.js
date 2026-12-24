// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))
const slotOnly = vi.hoisted(() => ({ render() { return this.$slots.default?.() } }))
vi.mock('@shared-ui/components/ui/tooltip', () => ({
  Tooltip: slotOnly,
  TooltipTrigger: slotOnly,
  TooltipContent: { render: () => null }
}))
// The whole list takes this simulated browser over a second to draw.
vi.mock('./emojiList.txt?raw', () => ({
  default: [
    '# people',
    '😀\trosto sorrindo\tgrinning face',
    '😂\trosto chorando de rir\tface with tears of joy',
    '👍\tjoinha positivo\tthumbs up',
    '😺\tgato sorrindo\tgrinning cat',
    '# nature',
    '🐱\tgato rosto\tcat face',
    '🐈\tgato\tcat'
  ].join('\n')
}))
import EmojiButton from './EmojiButton.vue'
import { emojiTones, recentEmojis } from './emojis'

const picked = vi.fn()
const composerEscape = vi.fn()
let app
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const click = async (el, detail = 1) => {
  el.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true }), { pointerType: 'mouse' }))
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  if (el.dispatchEvent(down)) el.focus()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
  await settle()
}
const press = async (key, el = document.activeElement) => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await settle()
}
const trigger = () => document.querySelector('[aria-label="globals.messages.addEmoji"]')
const search = () => document.querySelector('input[placeholder="emoji.search"]')
// This browser's selectors do not match emoji.
const emoji = (text) => [...document.querySelectorAll('[data-emoji]')].find((el) => el.dataset.emoji === text)
const tones = () => [...document.querySelectorAll('[aria-label="emoji.skinTone"] button')]
const type = async (text) => {
  search().value = text
  search().dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
beforeEach(async () => {
  recentEmojis.value = []
  emojiTones.value = {}
  const host = document.body.appendChild(document.createElement('div'))
  app = createApp({
    render: () => h('div', { onKeydown: (event) => event.key === 'Escape' && composerEscape() }, [
      h(EmojiButton, { onSelect: picked }),
      h('textarea')
    ])
  })
  app.mount(host)
  document.querySelector('textarea').focus()
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

it('picks one emoji after another and leaves the cursor in the message', async () => {
  await click(trigger())
  await vi.waitFor(() => expect(emoji('😀')).toBeTruthy())
  await click(emoji('😀'))
  await click(emoji('😂'))
  expect(picked.mock.calls).toEqual([['😀'], ['😂']])
  expect(recentEmojis.value).toEqual(['😂', '😀'])
  expect(document.activeElement.tagName).toBe('TEXTAREA')
})

it('asks for a skin tone the first time and keeps it from then on', async () => {
  await click(trigger())
  await vi.waitFor(() => expect(emoji('👍')).toBeTruthy())
  await click(emoji('👍'))
  expect(picked).not.toHaveBeenCalled()
  expect(tones().map((button) => button.textContent.trim())).toEqual(['👍', '👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿'])

  await click(tones()[3])
  await click(emoji('👍'))
  expect(picked.mock.calls).toEqual([['👍🏽'], ['👍🏽']])
  expect(emoji('👍').textContent.trim()).toBe('👍🏽')
  expect(document.activeElement.tagName).toBe('TEXTAREA')
})

it('searches from the keyboard: Enter picks the first one, the arrows go through them', async () => {
  trigger().focus()
  await press('Enter')
  await click(trigger(), 0)
  await vi.waitFor(() => expect(emoji('😀')).toBeTruthy())
  search().focus()
  await type('gato')
  await press('Enter', search())
  expect(picked).toHaveBeenCalledTimes(1)

  await press('ArrowDown', search())
  const first = document.activeElement
  expect(first.dataset.emoji).toBe(picked.mock.calls[0][0])
  await press('ArrowRight')
  expect(document.activeElement).toBe(first.nextElementSibling)
})

it('closes with Escape one thing at a time, without the composer noticing', async () => {
  await click(trigger())
  await vi.waitFor(() => expect(emoji('👍')).toBeTruthy())
  await click(emoji('👍'))
  expect(tones()).toHaveLength(6)
  await press('Escape')
  expect(tones()).toHaveLength(0)
  expect(search()).toBeTruthy()
  await press('Escape')
  expect(search()).toBeNull()
  expect(composerEscape).not.toHaveBeenCalled()
  await press('Escape')
  expect(composerEscape).toHaveBeenCalledTimes(1)
})
