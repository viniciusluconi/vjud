// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

const room = ref(1000)
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal()),
  useElementSize: () => ({ width: room })
}))
import ConversationWithPanel from './ConversationWithPanel.vue'

let app
let open
const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
}
const border = () => document.querySelector('[role="separator"]')
const panelPercent = () => Number(document.querySelector('[data-panel-collapsible]').getAttribute('data-panel-size'))
const savedWidth = () => Number(localStorage.getItem('conversationSidebarWidthV2'))
const mouse = async (type, clientX) => {
  document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 300 }))
  await settle()
}

beforeEach(async () => {
  localStorage.setItem('conversationSidebarWidthV2', '340')
  room.value = 1000
  open = ref(true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const width = this === border() ? 1 : room.value
    const left = this === border() ? room.value * (1 - panelPercent() / 100) : 0
    return { x: left, y: 0, left, right: left + width, top: 0, bottom: 600, width, height: 600 }
  })
  app = createApp({
    render: () =>
      h(ConversationWithPanel, { open: open.value, 'onUpdate:open': (value) => (open.value = value) }, {
        default: () => 'conversation',
        panel: () => 'panel'
      })
  })
  app.config.globalProperties.$t = (key) => key
  app.mount(document.body.appendChild(document.createElement('div')))
  await settle()
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('gives the panel more and less room as its border is dragged, and keeps the width', async () => {
  await mouse('mousedown', 660)
  await mouse('mousemove', 560)
  expect(panelPercent()).toBe(44)
  await mouse('mousemove', 300)
  expect(panelPercent()).toBe(45)
  await mouse('mousemove', 700)
  await mouse('mouseup', 700)
  expect(panelPercent()).toBe(30)
  expect(savedWidth()).toBeCloseTo(300)

  // A wider window does not change it.
  room.value = 1500
  await settle()
  expect(panelPercent()).toBe(20)
  expect(savedWidth()).toBeCloseTo(300)
})

it('closes when dragged past its narrowest, and comes back while the mouse is held', async () => {
  await mouse('mousedown', 660)
  await mouse('mousemove', 800)
  expect(panelPercent()).toBe(24)
  expect(open.value).toBe(true)
  await mouse('mousemove', 900)
  expect(panelPercent()).toBe(0)
  expect(open.value).toBe(false)
  expect(border().style.display).toBe('none')
  await mouse('mousemove', 640)
  expect(panelPercent()).toBe(36)
  expect(open.value).toBe(true)
  await mouse('mousemove', 990)
  await mouse('mouseup', 990)
  expect(open.value).toBe(false)

  open.value = true
  await settle()
  expect(panelPercent()).toBe(36)
})
