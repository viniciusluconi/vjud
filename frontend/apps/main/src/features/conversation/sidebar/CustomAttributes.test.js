// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../../i18n/pt-BR.json'
import { TooltipProvider } from '@shared-ui/components/ui/tooltip'
import CustomAttributes from './CustomAttributes.vue'

const attributes = [
  { id: 1, key: 'vip', name: 'Prioritário', data_type: 'checkbox' },
  { id: 2, key: 'vara', name: 'Vara', data_type: 'text' }
]

let app
const changes = vi.fn()
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  document.body.innerHTML = '<div id="app"></div>'
  app = createApp({
    render: () => h(TooltipProvider, () => h(CustomAttributes, { attributes, customAttributes: { vip: false, vara: '2ª Cível' }, onChange: changes }))
  })
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.mount('#app')
})
afterEach(() => {
  app.unmount()
  changes.mockReset()
  vi.unstubAllGlobals()
})

const button = (name) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === name)
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
}

// A colleague may be changing another attribute at the same time.
it('tells only what changed', async () => {
  document.querySelector('[role="checkbox"]').click()
  await settle()
  expect(changes.mock.calls).toEqual([[{ vip: true }]])

  button('2ª Cível').click()
  await settle()
  const field = document.querySelector('[role="dialog"] input')
  field.value = '3ª Cível'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  // The field's own event is not the component's.
  field.dispatchEvent(new Event('change', { bubbles: true }))
  await settle()
  button('Salvar').click()
  await settle()
  expect(changes.mock.calls.slice(1)).toEqual([[{ vara: '3ª Cível' }]])
})

it('clears a value with null', async () => {
  button('2ª Cível').click()
  await settle()
  button('Remover').click()
  await settle()
  expect(changes.mock.calls).toEqual([[{ vara: null }]])
})
