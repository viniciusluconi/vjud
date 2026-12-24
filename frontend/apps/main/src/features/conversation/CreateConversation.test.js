// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
const inboxStore = reactive({ whatsappOptions: [], fetchInboxes: () => {} })
vi.mock('@main/stores/inbox', () => ({ useInboxStore: () => inboxStore }))
const opened = vi.hoisted(() => ({ email: 0, whatsapp: 0 }))
const form = vi.hoisted(() => (channel) => ({
  default: {
    created: () => opened[channel]++,
    methods: { focus: () => {} },
    render: () => h('div', { class: channel })
  }
}))
vi.mock('./EmailConversationForm.vue', () => form('email'))
vi.mock('./WhatsAppConversationForm.vue', () => form('whatsapp'))
import CreateConversation from './CreateConversation.vue'

let app
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

const isShown = (channel) => document.querySelector(`.${channel}`)?.style.display !== 'none'

it('keeps the e-mail form, and what is in it, when the inboxes bring the WhatsApp tab', async () => {
  app = createApp({ render: () => h(CreateConversation, { modelValue: true }) })
  app.config.globalProperties.$t = (key) => key
  app.mount(document.body.appendChild(document.createElement('div')))
  await nextTick()
  expect(document.querySelector('[role="tab"]')).toBeNull()
  expect(isShown('email')).toBe(true)

  inboxStore.whatsappOptions = [{ label: 'WhatsApp', value: '1' }]
  await nextTick()
  await nextTick()
  expect(document.querySelectorAll('[role="tab"]')).toHaveLength(2)
  expect(opened).toEqual({ email: 1, whatsapp: 1 })
  expect(isShown('email')).toBe(true)
  expect(isShown('whatsapp')).toBe(false)
})
