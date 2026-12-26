// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { createApp, h } from 'vue'

import Input from './Input.vue'

let app
const autocomplete = (props) => {
  app = createApp({ render: () => h(Input, props) })
  app.mount(document.body.appendChild(document.createElement('div')))
  return document.querySelector('input').getAttribute('autocomplete')
}
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
})

it('keeps the password of the site out of the secrets of the settings', () => {
  expect(autocomplete({ type: 'password' })).toBe('new-password')
})

it('lets the login take the password of the site', () => {
  expect(autocomplete({ type: 'password', autocomplete: 'current-password' })).toBe('current-password')
})

it('leaves other fields to the browser', () => {
  expect(autocomplete({ type: 'text' })).toBeNull()
})
