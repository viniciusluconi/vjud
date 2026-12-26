// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
vi.mock('@main/i18n', () => ({ getI18n: () => ({ global: { t: (key) => key } }) }))
vi.mock('@main/api/index.js', () => ({
  default: {
    getCustomAttributes: vi.fn(async (appliesTo) => ({
      data: { data: appliesTo === 'contact' ? [{ id: 7, key: 'cpf', name: 'CPF', data_type: 'text' }] : [] }
    }))
  }
}))
import PreChatFormConfig, { getDefaultPrechatFields } from './PreChatFormConfig.vue'

let app
const failures = []
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const mount = async (enabled) => {
  const audience = () => ({ enabled: true, title: '', fields: getDefaultPrechatFields() })
  const config = ref({ enabled, handoff_only: false, visitors: audience(), users: audience() })
  app = createApp({
    render: () =>
      h(PreChatFormConfig, { modelValue: config.value, 'onUpdate:modelValue': (value) => (config.value = value) })
  })
  app.config.errorHandler = (error) => failures.push(error)
  app.config.globalProperties.$t = (key) => key
  app.mount(document.body.appendChild(document.createElement('div')))
  await settle()
  return config
}
const button = (text) => [...document.querySelectorAll('button')].find((el) => el.textContent.includes(text))

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  expect(failures.splice(0)).toEqual([])
})

it('opens on a form already in use, with each field and its type', async () => {
  await mount(true)
  expect([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim())).toEqual([
    'admin.inbox.livechat.userSettings.visitors',
    'globals.terms.users'
  ])
  expect(document.body.textContent).toContain('globals.terms.email (globals.terms.default)')
  expect(button('CPF').textContent).toContain('admin.customAttributes.type.text')
})

it('turns on, takes a custom field and gives it back', async () => {
  const config = await mount(false)
  expect(document.querySelector('[role="tab"]')).toBeNull()
  document.querySelector('button[role="switch"]').click()
  await settle()
  button('CPF').click()
  await settle()
  expect(config.value.visitors.fields.at(-1)).toMatchObject({ key: 'cpf', type: 'text', custom_attribute_id: 7 })
  expect(button('CPF')).toBeUndefined()
  document.querySelector('button[aria-label="globals.terms.remove"]').click()
  await settle()
  expect(config.value.visitors.fields.map((field) => field.key)).toEqual(['name', 'email', 'phone'])
})
