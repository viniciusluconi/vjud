// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { createPinia } from 'pinia'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))
vi.mock('@main/composables/useEmitter.js', () => ({ useEmitter: () => ({ emit: () => {} }) }))
vi.mock('@main/api/index.js', () => ({
  default: {
    getAllBusinessHours: vi.fn(async () => ({ data: { data: [{ id: 3, name: 'Escritório' }] } })),
    getAllSLAs: vi.fn(async () => ({ data: { data: [] } }))
  }
}))
// The whole list takes this simulated browser over a second to draw.
vi.mock('@main/features/emoji/emojiList.txt?raw', () => ({ default: '# people\n🚀\tfoguete\trocket' }))
import api from '@main/api/index.js'
import { TooltipProvider } from '@shared-ui/components/ui/tooltip'
import TeamForm from './TeamForm.vue'

let app
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const mount = async (props) => {
  app = createApp({ render: () => h(TooltipProvider, () => h(TeamForm, { submitForm: () => {}, ...props })) })
  app.config.globalProperties.$t = (key) => key
  app.use(createPinia())
  app.mount(document.body.appendChild(document.createElement('div')))
  await settle()
}
const emojiButton = () => document.getElementById(document.querySelector('label').htmlFor)

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

it('opens with the default emoji and the business hours to choose from', async () => {
  await mount({ initialValues: {}, isNewForm: true })
  expect(emojiButton().textContent).toContain('👥')
  expect(document.querySelector('input[name="name"]')).not.toBeNull()
  expect(document.querySelector('button[type="submit"]').textContent).toContain('globals.messages.create')
  expect(api.getAllBusinessHours).toHaveBeenCalled()
})

it('changes the emoji of a saved team', async () => {
  await mount({ initialValues: { name: 'Cíveis', emoji: '⚖️' } })
  expect(emojiButton().textContent).toContain('⚖️')
  emojiButton().click()
  await vi.waitFor(() => expect(document.querySelector('[data-emoji]')).not.toBeNull())
  document.querySelector('[data-emoji]').click()
  await settle()
  expect(emojiButton().textContent).toContain('🚀')
  expect(document.querySelector('[data-emoji]')).toBeNull()
})
