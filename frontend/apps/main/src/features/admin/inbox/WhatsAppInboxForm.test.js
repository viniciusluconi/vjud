// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))
import WhatsAppInboxForm from './WhatsAppInboxForm.vue'

let app
const failures = []
const mount = async (initialValues) => {
  app = createApp({ render: () => h(WhatsAppInboxForm, { initialValues, submitForm: vi.fn() }) })
  app.config.errorHandler = (error) => failures.push(error)
  app.config.globalProperties.$t = (key) => key
  app.mount(document.body.appendChild(document.createElement('div')))
  for (let i = 0; i < 5; i++) await nextTick()
  return document.body.textContent
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  expect(failures.splice(0)).toEqual([])
})

const inbox = { name: 'ODSign', channel: 'whatsapp', config: { phone_number_id: '1', waba_id: '2' } }

it('says when the customers\' messages do not arrive for the wrong app secret', async () => {
  const text = await mount({ ...inbox, app_secret_invalid: true })
  expect(text).toContain('admin.inbox.whatsapp.appSecretInvalid')
  expect(text).not.toContain('admin.inbox.whatsapp.tokenInvalid')
})

it('says nothing of an inbox that works', async () => {
  const text = await mount(inbox)
  expect(text).not.toContain('admin.inbox.whatsapp.appSecretInvalid')
  expect(text).not.toContain('admin.inbox.whatsapp.tokenInvalid')
})
