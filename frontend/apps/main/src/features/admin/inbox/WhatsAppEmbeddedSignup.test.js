// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createApp, h } from 'vue'
import WhatsAppEmbeddedSignup from './WhatsAppEmbeddedSignup.vue'

const { api, toast } = vi.hoisted(() => ({
  api: {
    getWhatsAppEmbeddedSignupConfig: vi.fn(),
    getWhatsAppPortfolioNumbers: vi.fn(),
    connectWhatsAppPortfolioNumber: vi.fn(),
    connectWhatsAppEmbeddedSignup: vi.fn()
  },
  toast: vi.fn()
}))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
vi.mock('@main/stores/user', () => ({ useUserStore: () => ({ can: () => false }) }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ emit: toast }) }))

const TEXT = 'admin.inbox.whatsapp.embeddedSignup.'
const reply = (data) => Promise.resolve({ data: { data } })
const settled = () => new Promise((resolve) => setTimeout(resolve))
const connected = vi.fn()
const failures = []
let app

const open = async (authResponse) => {
  window.FB = { init: vi.fn(), login: vi.fn((done) => done({ authResponse })) }
  app = createApp({ render: () => h(WhatsAppEmbeddedSignup, { onConnected: connected }) })
  app.config.errorHandler = (error) => failures.push(error)
  app.config.globalProperties.$t = (key) => key
  app.mount(document.body.appendChild(document.createElement('div')))
  await settled()
}
const buttons = (text) =>
  [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === TEXT + text)
const press = async (text, index = 0) => {
  buttons(text)[index].click()
  await settled()
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getWhatsAppEmbeddedSignupConfig.mockReturnValue(
    reply({ configured: true, app_id: 'APP', config_id: 'QR', login_config_id: 'LOGIN' })
  )
})

afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  delete window.FB
  expect(failures.splice(0)).toEqual([])
})

test('a number Meta has not put on the Cloud API cannot be connected', async () => {
  api.getWhatsAppPortfolioNumbers.mockReturnValue(
    reply([
      { id: '1', platform_type: 'ON_PREMISE', is_on_biz_app: true },
      { id: '2', platform_type: 'CLOUD_API', is_on_biz_app: true },
      { id: '3', is_on_biz_app: false }
    ])
  )
  api.connectWhatsAppPortfolioNumber.mockReturnValue(reply({ id: 9 }))
  await open({ accessToken: 'person' })
  await press('portfolio.own')
  await press('connect')

  expect(window.FB.login.mock.calls[0][1]).toEqual({ config_id: 'LOGIN' })
  expect(buttons('connectNumber').map((b) => b.disabled)).toEqual([true, false, false])
  const rows = [...document.querySelectorAll('ul li')].map((li) => li.textContent)
  expect(rows[0]).toContain('error.notOnCloudAPI')
  expect(rows[1]).toContain('onBusinessApp')
  expect(rows[2]).toContain('notOnBusinessApp')

  await press('connectNumber', 1)
  expect(api.connectWhatsAppPortfolioNumber).toHaveBeenCalledWith({
    access_token: 'person',
    phone_number_id: '2',
    name: '',
    sync_contacts: true,
    sync_history: true
  })
  expect(connected).toHaveBeenCalledWith({ id: 9 })
})

test('the QR code connection sends the code with what Meta says of the session', async () => {
  api.connectWhatsAppEmbeddedSignup.mockReturnValue(reply({ id: 9 }))
  await open({ code: 'CODE' })
  await press('connect')
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: 'https://www.facebook.com',
      data: JSON.stringify({
        type: 'WA_EMBEDDED_SIGNUP',
        event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
        data: { waba_id: 'WABA' }
      })
    })
  )
  await settled()
  expect(api.connectWhatsAppEmbeddedSignup).toHaveBeenCalledWith({
    code: 'CODE',
    waba_id: 'WABA',
    phone_number_id: '',
    business_app: true,
    name: '',
    sync_contacts: true,
    sync_history: true
  })
  expect(connected).toHaveBeenCalledWith({ id: 9 })
})

test('giving up in the window of Meta says so and connects nothing', async () => {
  await open(null)
  await press('connect')
  expect(document.body.textContent).toContain(TEXT + 'cancelled')
  expect(api.connectWhatsAppEmbeddedSignup).not.toHaveBeenCalled()
  expect(buttons('connect')[0].disabled).toBe(false)
})
