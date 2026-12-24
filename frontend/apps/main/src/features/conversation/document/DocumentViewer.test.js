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
  messagePlainText: () => ''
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
// A two-page PDF, or none when the file cannot be read.
const { openPdf } = vi.hoisted(() => ({ openPdf: vi.fn() }))
vi.mock('./pdf', () => ({ openPdf, drawPage: vi.fn(), loadTextLayer: vi.fn() }))
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import DocumentViewer from './DocumentViewer.vue'

const page = { getViewport: () => ({ width: 595, height: 842 }) }
const pdf = { promise: Promise.resolve({ numPages: 2, getPage: () => page }), destroy: vi.fn() }

let app
let viewer
const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const find = (selector) => document.querySelector(`[role=dialog] ${selector}`)
const press = async (el) => {
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  await settle()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  await settle()
}
const open = async () => {
  viewer.open({
    attachment: { uuid: 'file', url: '/acordo.pdf', name: 'Acordo.pdf' },
    message: { uuid: 'message' },
    conversationUUID: 'conversation'
  })
  await settle()
}

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn()
  const observer = class { observe() {} unobserve() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', observer)
  vi.stubGlobal('IntersectionObserver', observer)
})
beforeEach(async () => {
  openPdf.mockResolvedValue(pdf)
  const pinia = createPinia()
  setActivePinia(pinia)
  viewer = useDocumentViewerStore()
  app = createApp(DocumentViewer)
  app.use(pinia).mount(document.createElement('div'))
})
afterEach(() => app.unmount())

// The app loads it with the first document opened.
it('takes the focus and the keys when it comes already open', async () => {
  app.unmount()
  app = createApp(DocumentViewer)
  await open()
  app.use(getActivePinia()).mount(document.createElement('div'))
  await settle()
  expect(document.querySelector('[role=dialog]').contains(document.activeElement)).toBe(true)
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(viewer.current).toBeNull()
})

it('closes on a click on the grey around the pages', async () => {
  await open()
  for (const el of [find('.pdf-page'), find('.textLayer'), find('.pdf-controls'), find('header')]) {
    await press(el)
    expect(viewer.current, el.className).not.toBeNull()
  }
  await press(find('.pdf-document'))
  expect(viewer.current).toBeNull()
})

it('only goes to the page typed when the click leaves the page field', async () => {
  await open()
  const field = find('.pdf-controls input')
  field.value = '2'
  field.focus()
  find('.pdf-document').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
  await settle()
  find('.pdf-document').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  await settle()
  expect(field.value).toBe('2')
  expect(viewer.current).not.toBeNull()

  await press(find('.pdf-document'))
  expect(viewer.current).toBeNull()
})

it('closes only the reactions when they are open', async () => {
  await open()
  find('[aria-label="conversation.message.react"]').click()
  await settle()
  expect(document.querySelector('.reactions')).not.toBeNull()

  await press(find('.pdf-document'))
  expect(document.querySelector('.reactions')).toBeNull()
  expect(viewer.current).not.toBeNull()

  await press(find('.pdf-document'))
  expect(viewer.current).toBeNull()
})

it('closes on a click around the card of a file that cannot be read', async () => {
  openPdf.mockRejectedValue(new Error('damaged'))
  await open()
  const card = find('.bg-card')
  await press(card)
  expect(viewer.current).not.toBeNull()
  await press(card.parentElement)
  expect(viewer.current).toBeNull()
})
