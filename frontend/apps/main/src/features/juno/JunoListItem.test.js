// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import mitt from 'mitt'
import texts from '../../../../../../i18n/pt-BR.json'

const api = vi.hoisted(() => ({ getJunoMessages: vi.fn(), deleteJunoMessages: vi.fn() }))
vi.mock('@main/api', () => ({ default: api }))
import { useJunoStore } from '@main/stores/juno'
import JunoListItem from './JunoListItem.vue'

const answer = { id: 2, uuid: 'm2', created_at: '2026-12-24T12:00:00Z', role: 'assistant', status: 'done', html: '<p>Pronto.</p>' }
const emitter = mitt()
let app
let store
let router

const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 5))
  await nextTick()
}
const row = () => document.querySelector('[data-testid=juno-row]')
const question = () => document.querySelector('[role=alertdialog]')
const askToDelete = async () => {
  row().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }))
  await settle()
  document.querySelector('[role=menuitem]').click()
  await settle()
}
const confirm = async () => {
  [...question().querySelectorAll('button')].at(-1).click()
  await settle()
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = vi.fn()
})
beforeEach(async () => {
  vi.clearAllMocks()
  const pinia = createPinia()
  const component = { render: () => null }
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/:type', name: 'inbox', component },
      { path: '/:type/juno', name: 'inbox-juno-conversation', component },
      { path: '/:type/:uuid', name: 'inbox-conversation', component }
    ]
  })
  await router.push('/all/c1')
  api.getJunoMessages.mockResolvedValue({ data: { data: { messages: [answer], has_more: false } } })
  store = useJunoStore(pinia)
  await store.load()
  app = createApp({
    components: { JunoListItem },
    setup: () => ({ store }),
    template: '<JunoListItem v-if="store.last" :message="store.last" />'
  })
  app.config.globalProperties.emitter = emitter
  app.use(pinia).use(router).use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.mount(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

it('shows the last answer, those not read and what was left unsent', async () => {
  expect(row().textContent).toContain('Pronto.')
  expect(row().getAttribute('aria-current')).toBeNull()
  store.onMessage({ ...answer, id: 3, uuid: 'm3', html: '<p>Mais uma.</p>' })
  await settle()
  expect(row().querySelector(`[aria-label="${texts['juno.newAnswer']}"]`).textContent.trim()).toBe('1')
  store.draft = ' Envie para a Ana '
  await settle()
  expect(row().querySelector('p').textContent.trim()).toMatch(/^Rascunho:\s+Envie para a Ana$/)
  await router.push('/all/juno')
  await settle()
  expect(row().getAttribute('aria-current')).toBe('page')
  expect(row().querySelector('p').textContent).toContain('Mais uma.')
})

it('leaves the list when the conversation is deleted, and Juno is left if it was open', async () => {
  api.deleteJunoMessages.mockResolvedValue({ data: { data: { ids: [2] } } })
  store.draft = 'Oi'
  await askToDelete()
  // The question has the keyboard, not the row under it.
  expect(question().contains(document.activeElement)).toBe(true)
  await confirm()
  expect(api.deleteJunoMessages).toHaveBeenCalledWith({ all: true, keep_starred: false })
  expect([row(), question(), store.draft]).toEqual([null, null, ''])
  expect(router.currentRoute.value.fullPath).toBe('/all/c1')

  await router.push('/all/juno')
  store.onMessage({ ...answer, id: 4, uuid: 'm4' })
  api.deleteJunoMessages.mockResolvedValue({ data: { data: { ids: [4] } } })
  await settle()
  await askToDelete()
  await confirm()
  expect(row()).toBeNull()
  expect(router.currentRoute.value.fullPath).toBe('/all')
})

it('stays when the conversation could not be deleted', async () => {
  const toast = vi.fn()
  emitter.on('*', toast)
  api.deleteJunoMessages.mockRejectedValue({ response: { data: { message: 'Sem conexão' } } })
  await askToDelete()
  await confirm()
  expect(toast.mock.calls[0][1].description).toBe('Sem conexão')
  expect(row()).not.toBeNull()
})
