// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
const { openPdf } = vi.hoisted(() => ({ openPdf: vi.fn() }))
vi.mock('./pdf', () => ({ openPdf, drawPage: vi.fn(), loadTextLayer: vi.fn() }))
import PdfDocument from './PdfDocument.vue'

const PAGE_WIDTH = 500
const page = { getViewport: () => ({ width: PAGE_WIDTH, height: 700 }) }
let app
let root

const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const wheel = async (options) => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...options })
  root.querySelector('.pdf-page').dispatchEvent(event)
  await settle()
  return event
}
const zoom = () => parseFloat(root.querySelector('.pdf-page').style.width) / fitWidth
let fitWidth

beforeEach(async () => {
  const observer = class {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', observer)
  vi.stubGlobal('IntersectionObserver', observer)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1048)
  openPdf.mockResolvedValue({
    promise: Promise.resolve({ numPages: 2, getPage: () => page }),
    destroy: vi.fn()
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({ render: () => h(PdfDocument, { src: '/acordo.pdf' }) })
  app.mount(root)
  await settle()
  fitWidth = parseFloat(root.querySelector('.pdf-page').style.width)
})

afterEach(() => {
  app.unmount()
  root.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('zooms the PDF, and not the app, with Ctrl and the wheel', async () => {
  const up = await wheel({ ctrlKey: true, deltaY: -100 })
  expect(up.defaultPrevented).toBe(true)
  expect(zoom()).toBeCloseTo(1.25)
  await wheel({ ctrlKey: true, deltaY: 100 })
  await wheel({ ctrlKey: true, deltaY: 100 })
  expect(zoom()).toBeCloseTo(0.75)
})

it('leaves the wheel alone without Ctrl', async () => {
  const event = await wheel({ deltaY: -100 })
  expect(event.defaultPrevented).toBe(false)
  expect(zoom()).toBeCloseTo(1)
})

it('adds up the small moves of a touchpad', async () => {
  for (let i = 0; i < 3; i++) await wheel({ ctrlKey: true, deltaY: -10 })
  expect(zoom()).toBeCloseTo(1)
  await wheel({ ctrlKey: true, deltaY: -10 })
  expect(zoom()).toBeCloseTo(1.25)
})

it('stops at the last zoom step without zooming the app', async () => {
  for (let i = 0; i < 12; i++) await wheel({ ctrlKey: true, deltaY: -100 })
  expect(zoom()).toBeCloseTo(3)
  expect((await wheel({ ctrlKey: true, deltaY: -100 })).defaultPrevented).toBe(true)
})
