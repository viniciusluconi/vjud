// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { createApp, h } from 'vue'
import Button from './Button.vue'

let app
const show = (props, slot) => {
  document.body.innerHTML = '<div id="app"></div>'
  app = createApp({ render: () => h(Button, props, { default: slot }) })
  app.mount('#app')
  return document.querySelector('#app > *')
}
afterEach(() => app.unmount())

it('gives its look to a link', () => {
  const link = show({ asChild: true, variant: 'ghost', size: 'icon' }, () => h('a', { href: '/x', class: 'mine' }, 'x'))
  expect(link.tagName).toBe('A')
  expect(link.className).toContain('size-10')
  expect(link.className).toContain('mine')
  expect(link.textContent).toBe('x')
})

it('hides its content behind the spinner while it works', () => {
  const button = show({ isLoading: true }, () => 'Salvar')
  expect(button.disabled).toBe(true)
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(button.querySelector('.invisible').textContent).toBe('Salvar')
})
