// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import texts from '../../../../../../i18n/pt-BR.json'

vi.mock('@main/api', () => ({ default: {} }))
import AIThreadBubble from './AIThreadBubble.vue'

const base = { created_at: '2026-12-24T12:00:00Z', updated_at: '2026-12-24T12:00:00Z', assistant_id: 8, status: '', meta: {} }
const messages = [
  { ...base, id: 1, uuid: 'm1', author: 'agent', author_id: 5, author_name: 'Ana', kind: 'message', content: '/resumir @João Souza', meta: { mentions: [{ uuid: 'c1', name: 'João Souza', number: '901' }] } },
  { ...base, id: 2, uuid: 'm2', author: 'ai', kind: 'note', status: 'done', content: '*João* quer o boleto.', meta: { html: '<p><strong>João</strong> quer o <a href="/inboxes/all/conversation/c1">boleto</a>.</p>' } },
  { ...base, id: 3, uuid: 'm3', author: 'ai', kind: 'note', status: 'working', content: 'Lendo a conversa…', meta: { text: 'Lendo a conversa…' } }
]
let app
let router

beforeAll(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
})
beforeEach(async () => {
  vi.spyOn(console, 'warn')
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:type', name: 'inbox', component: { render: () => null } }, { path: '/:type/:uuid', name: 'inbox-conversation', component: { render: () => null } }]
  })
  await router.push('/all')
  app = createApp({
    components: { AIThreadBubble },
    setup: () => ({ messages }),
    template: '<div class="chat-wallpaper space-y-3 p-6"><AIThreadBubble v-for="m in messages" :key="m.uuid" :message="m" show-tail /></div>'
  })
  app.use(createPinia()).use(router).use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.config.globalProperties.emitter = { emit() {}, on() {}, off() {} }
  app.mount(document.body.appendChild(document.createElement('div')))
  await nextTick()
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  expect(console.warn).not.toHaveBeenCalled()
})
const bubble = (uuid) => document.querySelector(`[data-thread-uuid="${uuid}"]`)

it('opens the conversation a team message mentions', async () => {
  const link = bubble('m1').querySelector('a[data-conversation="c1"]')
  expect(link.textContent).toBe('@João Souza')
  link.click()
  await vi.waitFor(() => expect(router.currentRoute.value.params.uuid).toBe('c1'))
})

it('shows an answer with its links, and what is being done for the next', async () => {
  expect(bubble('m2').querySelector('strong').textContent).toBe('João')
  expect(bubble('m2').textContent).not.toContain('*')
  await vi.waitFor(() => expect(bubble('m3').querySelector('[role="status"]').textContent).toContain('Lendo a conversa…'))
})
