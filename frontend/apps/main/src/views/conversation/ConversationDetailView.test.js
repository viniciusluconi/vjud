// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref } from 'vue'
import mitt from 'mitt'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'

const containerWidth = ref(0)
const compactViewport = ref(false)

vi.mock('@vueuse/core', async (importOriginal) => ({
  ...await importOriginal(),
  useElementSize: () => ({ width: containerWidth, height: ref(600) }),
  useMediaQuery: () => compactViewport
}))
const store = reactive({
  conversation: { loading: false, data: null, errorMessage: '' },
  messages: { loading: false },
  // As in the store: never empty.
  get current() {
    return this.conversation.data || {}
  },
  fetchConversation: vi.fn(),
  fetchMessages: vi.fn()
})
vi.mock('@main/stores/conversation', () => ({ useConversationStore: () => store }))
vi.mock('@main/features/conversation/Conversation.vue', () => ({
  default: {
    props: ['detailsOpen'],
    emits: ['open-details', 'open-search'],
    setup: (props, { emit }) => () => h('div', { 'data-details-open': String(props.detailsOpen) }, [
      h('button', { 'data-test': 'open-search', onClick: () => emit('open-search') }),
      h('button', { 'data-test': 'open-details', onClick: () => emit('open-details') })
    ])
  }
}))
vi.mock('@main/features/conversation/sidebar/ConversationSideBar.vue', () => ({
  default: {
    props: ['searchOpen'],
    emits: ['close-search'],
    setup: (props, { emit }) => () => h('div', { 'data-search-open': String(props.searchOpen) }, [
      h('button', { 'data-test': 'close-search', onClick: () => emit('close-search') })
    ])
  }
}))

import ConversationDetailView from './ConversationDetailView.vue'

let app
let host
let emitter
let resizeObservers

const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTick()
}

const mount = async () => {
  host = document.createElement('div')
  document.body.append(host)
  emitter = mitt()
  app = createApp(ConversationDetailView, { uuid: 'conversa' })
  app.config.globalProperties.$t = (key) => key
  app.config.globalProperties.emitter = emitter
  app.mount(host)
  await settle()
}

const unmount = () => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
}

const sidebar = () => host.querySelector('[data-panel-collapsible]')

const resizeContainer = async (width) => {
  containerWidth.value = width
  for (const observer of resizeObservers) {
    observer.callback([...observer.targets].map((target) => ({
      target,
      contentRect: target.getBoundingClientRect()
    })))
  }
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  store.conversation = { loading: false, data: { uuid: 'conversa' }, errorMessage: '' }
  containerWidth.value = 0
  compactViewport.value = false
  resizeObservers = new Set()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) {
      this.callback = callback
      this.targets = new Set()
      resizeObservers.add(this)
    }
    observe(target) { this.targets.add(target) }
    unobserve(target) { this.targets.delete(target) }
    disconnect() { resizeObservers.delete(this) }
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    width: containerWidth.value || 4,
    height: 600,
    top: 0,
    left: 0,
    bottom: 600,
    right: containerWidth.value || 4
  }))
})

afterEach(() => {
  unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('conversation sidebar preferences', () => {
  it('remembers keyboard resizing through a constrained container and collapse', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    localStorage.setItem('conversationSidebarWidthV2', '340')
    containerWidth.value = 1000
    await mount()
    const handle = host.querySelector('[role="separator"]')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    await settle()
    handle.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }))
    const savedWidth = Number(localStorage.getItem('conversationSidebarWidthV2'))
    expect(savedWidth).toBeGreaterThan(340)
    await resizeContainer(650)
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(savedWidth)
    await resizeContainer(1000)
    expect(Number(sidebar().getAttribute('data-panel-size'))).toBeCloseTo(savedWidth / 10)
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await settle()
    handle.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }))
    expect(sidebar().getAttribute('data-state')).toBe('collapsed')
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(savedWidth)
    emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)
    await settle()
    expect(Number(sidebar().getAttribute('data-panel-size'))).toBeCloseTo(savedWidth / 10)
  })

  it('restores the saved width after the container constrains the sidebar', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    localStorage.setItem('conversationSidebarWidthV2', '340')
    containerWidth.value = 1000
    await mount()
    await resizeContainer(650)
    expect(Number(sidebar().getAttribute('data-panel-size'))).toBeCloseTo(45)
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
    await resizeContainer(1000)
    expect(Number(sidebar().getAttribute('data-panel-size'))).toBeCloseTo(34)
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
  })

  it.each([true, false])('keeps the saved open state %s when returning from search', async (open) => {
    localStorage.setItem('conversationSidebarOpen', String(open))
    localStorage.setItem('conversationSidebarWidthV2', '340')
    for (let visit = 0; visit < 2; visit++) {
      await mount()
      expect(localStorage.getItem('conversationSidebarOpen')).toBe(String(open))
      expect(localStorage.getItem('conversationSidebarWidthV2')).toBe('340')
      containerWidth.value = 1000
      await settle()
      expect(sidebar().getAttribute('data-state')).toBe(open ? 'expanded' : 'collapsed')
      expect(localStorage.getItem('conversationSidebarOpen')).toBe(String(open))
      expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
      unmount()
      containerWidth.value = 0
    }
  })

  it('keeps the desktop preference when switching to a drawer and back', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    await mount()
    containerWidth.value = 1000
    await settle()
    compactViewport.value = true
    await settle()
    expect(sidebar()).toBeNull()
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('true')
    compactViewport.value = false
    await settle()
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('true')
  })

  it('keeps the width when the user closes and reopens the sidebar', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    localStorage.setItem('conversationSidebarWidthV2', '340')
    await mount()
    containerWidth.value = 1000
    await settle()
    emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)
    await settle()
    expect(sidebar().getAttribute('data-state')).toBe('collapsed')
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('false')
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
    emitter.emit(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE)
    await settle()
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('true')
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
  })

  it('keeps the desktop preference when the conversation area becomes narrow', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    localStorage.setItem('conversationSidebarWidthV2', '340')
    await mount()
    containerWidth.value = 1000
    await settle()
    containerWidth.value = 600
    await settle()
    expect(sidebar()).toBeNull()
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('true')
    expect(Number(localStorage.getItem('conversationSidebarWidthV2'))).toBeCloseTo(340)
    containerWidth.value = 1000
    await settle()
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(localStorage.getItem('conversationSidebarOpen')).toBe('true')
  })
})

describe('search in the conversation', () => {
  const click = async (name) => {
    host.querySelector(`[data-test="${name}"]`).click()
    await settle()
  }
  const searchOpen = () => host.querySelector('[data-search-open]').getAttribute('data-search-open')
  const detailsOpen = () => host.querySelector('[data-details-open]').getAttribute('data-details-open')

  it('opens a closed panel, and closes it again', async () => {
    localStorage.setItem('conversationSidebarOpen', 'false')
    containerWidth.value = 1000
    await mount()
    await click('open-search')
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(searchOpen()).toBe('true')
    expect(detailsOpen()).toBe('false')
    await click('close-search')
    expect(sidebar().getAttribute('data-state')).toBe('collapsed')
    expect(searchOpen()).toBe('false')
  })

  it('goes back to the contact details it was opened over', async () => {
    localStorage.setItem('conversationSidebarOpen', 'true')
    containerWidth.value = 1000
    await mount()
    await click('open-search')
    expect(searchOpen()).toBe('true')
    await click('close-search')
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(searchOpen()).toBe('false')
    expect(detailsOpen()).toBe('true')
  })

  it('gives way to the contact details when the contact is clicked', async () => {
    localStorage.setItem('conversationSidebarOpen', 'false')
    containerWidth.value = 1000
    await mount()
    await click('open-search')
    await click('open-details')
    expect(sidebar().getAttribute('data-state')).toBe('expanded')
    expect(searchOpen()).toBe('false')
    expect(detailsOpen()).toBe('true')
  })
})

it('says why a conversation did not open, and tries again when asked', async () => {
  store.conversation = { loading: false, data: null, errorMessage: 'Sem permissão' }
  containerWidth.value = 1000
  await mount()
  expect(host.querySelector('[role="alert"]').textContent).toContain('Sem permissão')
  expect(sidebar()).toBeNull()
  store.fetchConversation.mockClear()
  host.querySelector('[role="alert"] button').click()
  expect(store.fetchConversation).toHaveBeenCalledWith('conversa')
  store.conversation = { loading: false, data: { uuid: 'conversa' }, errorMessage: '' }
  await settle()
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(sidebar()).not.toBeNull()
})
