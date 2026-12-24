// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))
vi.mock('@main/composables/useMessageNavigation', () => ({ useMessageNavigation: () => ({}) }))
vi.mock('@main/stores/conversation', () => ({
  useConversationStore: () => ({ current: { uuid: 'conversation' } })
}))
vi.mock('@main/stores/messageActions', () => ({ useMessageActionsStore: () => ({}) }))
vi.mock('@main/features/conversation/message/messageActions.js', () => ({
  agentReaction: () => '',
  messageCapabilities: () => ({ react: true, forward: false }),
  messagePlainText: (message) => message.text
}))
const { slotOnly, named } = vi.hoisted(() => ({
  slotOnly: { render() { return this.$slots.default?.() } },
  named: (className) => ({ default: { render: () => h('div', { class: className }) } })
}))
vi.mock('@shared-ui/components/ui/tooltip', () => ({
  Tooltip: slotOnly,
  TooltipTrigger: slotOnly,
  TooltipContent: { render: () => null }
}))
vi.mock('@main/features/conversation/message/MessageReactionBar.vue', () => named('reactions'))
vi.mock('@main/features/conversation/message/ReactionEmojiPicker.vue', () => named('picker'))
vi.mock('@main/features/conversation/sidebar/SharedMediaThumb.vue', () => named('thumb'))
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import MediaViewer from './MediaViewer.vue'

const photo = (key) => ({
  key,
  senderName: 'Contato',
  message: { uuid: key, text: 'Segue o acordo assinado' },
  attachment: { url: `/${key}.jpg`, name: `${key}.jpg` }
})

let app
let viewer
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const find = (selector) => document.querySelector(`[role=dialog] ${selector}`)
const press = async (el, detail = 1) => {
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  await settle()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
  await settle()
}
const isOpen = () => viewer.items.length > 0
// The header's avatar is a picture too.
const PHOTO = 'img.object-contain'
const stage = () => find(PHOTO).parentElement
const arrow = (name) => find(`[aria-label="conversation.mediaViewer.${name}"]`)

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
beforeEach(async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  viewer = useMediaViewerStore()
  app = createApp(MediaViewer)
  app.use(pinia).mount(document.createElement('div'))
  viewer.open([photo('a'), photo('b')], 0, 'conversation')
  await settle()
})
afterEach(() => app.unmount())

// The app loads it with the first photo opened.
it('takes the focus and the keys when it comes already open', async () => {
  app.unmount()
  viewer.open([photo('a'), photo('b')], 0, 'conversation')
  app = createApp(MediaViewer)
  app.use(getActivePinia()).mount(document.createElement('div'))
  await settle()
  expect(document.activeElement).toBe(document.querySelector('[role=dialog]'))
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(viewer.index).toBe(1)
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(isOpen()).toBe(false)
})

it('closes on a click beside the photo', async () => {
  await press(stage())
  expect(isOpen()).toBe(false)
})

it('closes on a click beside the caption', async () => {
  await press(stage().parentElement)
  expect(isOpen()).toBe(false)
})

it('stays open on a click on the photo, its caption, the header or the strip', async () => {
  // The photo last: it zooms in, and the caption gives it the room.
  for (const selector of ['p.line-clamp-3', 'header', 'nav', 'nav ol', PHOTO]) {
    await press(find(selector))
    expect(isOpen(), selector).toBe(true)
  }
})

it('keeps the place of an arrow with nothing further that way', async () => {
  expect(arrow('previous').disabled).toBe(true)
  await press(arrow('next'))
  expect(viewer.index).toBe(1)
  expect(arrow('previous').disabled).toBe(false)
  expect(arrow('next').disabled).toBe(true)
  await press(arrow('next'))
  expect(isOpen()).toBe(true)
})

it('closes only the reactions when they are open', async () => {
  find('[aria-label="conversation.message.react"]').click()
  await settle()
  expect(document.querySelector('.reactions')).not.toBeNull()

  await press(stage())
  expect(document.querySelector('.reactions')).toBeNull()
  expect(isOpen()).toBe(true)

  await press(stage())
  expect(isOpen()).toBe(false)
})
