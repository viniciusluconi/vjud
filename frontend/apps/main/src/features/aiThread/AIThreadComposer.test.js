// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createApp, nextTick, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../i18n/pt-BR.json'

const api = vi.hoisted(() => ({ sendAIThreadMessage: vi.fn(), getAIThreads: vi.fn(), getJunoCommands: vi.fn(), getJunoConversations: vi.fn() }))
vi.mock('@main/api', () => ({ default: api }))
import AIThreadComposer from './AIThreadComposer.vue'

const quoted = { uuid: 'q1', author: 'ai', content: 'Posso enviar o boleto?', meta: {} }
const notices = vi.fn()
let app
let replyTo
let assistant
const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
}
const box = () => document.querySelector('textarea')
const type = async (text) => {
  box().value = text
  box().dispatchEvent(new Event('input', { bubbles: true }))
  await settle()
}
const send = async () => {
  document.querySelector(`[aria-label="${texts['globals.messages.send']}"]`).click()
  await settle()
}

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  replyTo = ref(quoted)
  assistant = ref(8)
  app = createApp({
    components: { AIThreadComposer },
    setup: () => ({ replyTo, assistant }),
    template: '<AIThreadComposer v-model:reply-to="replyTo" :assistant-id="assistant" />'
  })
  app.use(createPinia()).use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.config.globalProperties.emitter = { emit: notices }
  app.mount(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

it('keeps for the next message what is typed after sending', async () => {
  let sent
  api.sendAIThreadMessage.mockReturnValue(new Promise((resolve) => (sent = resolve)))
  await type('Pode sim')
  await send()
  expect(api.sendAIThreadMessage).toHaveBeenCalledWith(8, { content: 'Pode sim', reply_to: 'q1' })
  expect([box().value, box().disabled, replyTo.value]).toEqual(['', false, null])
  expect(document.activeElement).toBe(box())
  await type('E avise a Ana')
  sent({ data: { data: { id: 1, uuid: 'm1', assistant_id: 8 } } })
  await settle()
  expect(box().value).toBe('E avise a Ana')
})

it('gives back what did not go, before what was typed since', async () => {
  let fail
  api.sendAIThreadMessage.mockReturnValue(new Promise((resolve, reject) => (fail = reject)))
  await type('Pode sim')
  await send()
  await type('E avise a Ana')
  fail(new Error('Sem conexão'))
  await settle()
  expect(box().value).toBe('Pode sim\nE avise a Ana')
  expect(replyTo.value).toEqual(quoted)
  expect(notices).toHaveBeenCalledOnce()
})

it('keeps what is written with the assistant it is for', async () => {
  let fail
  api.sendAIThreadMessage.mockReturnValue(new Promise((resolve, reject) => (fail = reject)))
  await type('Pode sim')
  await send()
  assistant.value = 9
  await settle()
  await type('Bom dia')
  fail(new Error('Sem conexão'))
  await settle()
  expect(box().value).toBe('Bom dia')
  assistant.value = 8
  await settle()
  expect(box().value).toBe('Pode sim')
})

const press = async (key) => {
  box().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await settle()
}
const options = () => [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent)

it('has the commands and the conversations of Juno', async () => {
  replyTo.value = null
  api.getJunoCommands.mockResolvedValue({
    data: {
      data: [
        { key: 'learn', name: 'aprender', description: 'Ensina', hint: 'o que lembrar', needs: 'text' },
        { key: 'summarize', name: 'resumir', description: 'Resume', hint: '@conversa', needs: 'conversation' }
      ]
    }
  })
  api.getJunoConversations.mockResolvedValue({ data: { data: [{ uuid: 'c1', number: '901', name: 'João Souza', phone: '', inbox: '' }] } })
  api.sendAIThreadMessage.mockResolvedValue({ data: { data: { id: 2, uuid: 'm2', assistant_id: 8 } } })
  box().focus()
  await type('/')
  expect(options()).toHaveLength(2)
  await press('ArrowDown')
  await press('Enter')
  expect(box().value).toBe('/resumir @')
  await vi.waitFor(() => expect(options()[0]).toContain('João Souza'))
  await press('Enter')
  expect(box().value).toBe('/resumir @João Souza ')
  expect(api.sendAIThreadMessage).not.toHaveBeenCalled()
  await press('Enter')
  expect(api.sendAIThreadMessage).toHaveBeenCalledWith(8, {
    content: '/resumir @João Souza',
    reply_to: '',
    mentions: [{ uuid: 'c1', name: 'João Souza' }]
  })
  expect(box().value).toBe('')
})
