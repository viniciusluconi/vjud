// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import AdminLayout from './AdminLayout.vue'

// One component serves the new record and each saved one, as in the admin area.
const Form = {
  setup () {
    const name = ref('')
    return () => h('input', { value: name.value, onInput: (event) => (name.value = event.target.value) })
  }
}

let app, root, router
beforeEach(async () => {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/automations/new', name: 'new-automation', component: Form },
      { path: '/automations/:id/edit', name: 'edit-automation', component: Form },
      { path: '/help-center/:id/:locale', name: 'help-center-tree', component: Form }
    ]
  })
  root = document.createElement('div')
  app = createApp(AdminLayout)
  app.use(router)
})
afterEach(() => app.unmount())

const go = async (path) => {
  await router.push(path)
  if (!root.hasChildNodes()) app.mount(root)
  await nextTick()
}
const field = () => root.querySelector('input')
const write = async (text) => {
  field().value = text
  field().dispatchEvent(new Event('input'))
  await nextTick()
}

it('opens another record, and a new one, without what the previous had', async () => {
  await go('/automations/1/edit')
  await write('Boas-vindas')
  await go('/automations/2/edit')
  expect(field().value).toBe('')

  await write('Fora do horário')
  await go('/automations/new')
  expect(field().value).toBe('')
})

it('keeps the page when only the language of the help center changes', async () => {
  await go('/help-center/1/pt-BR')
  await write('Prazos')
  await go('/help-center/1/en-US')
  expect(field().value).toBe('Prazos')
})
