// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../i18n/pt-BR.json'
import ContactNotes from './ContactNotes.vue'

const createContactNote = vi.hoisted(() => vi.fn(async () => ({})))
vi.mock('@main/api', () => ({
  default: { getContactNotes: async () => ({ data: { data: [] } }), createContactNote }
}))
vi.mock('@main/stores/user', () => ({ useUserStore: () => ({ can: () => true, userID: 1 }) }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ on () {}, off () {}, emit () {} }) }))
vi.mock('@main/components/editor/ConversationEditor.vue', () => ({
  default: {
    props: ['htmlContent', 'autoFocus'],
    emits: ['update:htmlContent'],
    setup: (props, { emit }) => () =>
      h('textarea', {
        value: props.htmlContent,
        'data-focus': String(props.autoFocus),
        onInput: (event) => emit('update:htmlContent', event.target.value)
      })
  }
}))

let app
const contactId = ref(1)
const settle = async () => {
  for (let i = 0; i < 8; i++) await nextTick()
}
const open = async (id) => {
  contactId.value = id
  await settle()
}
beforeEach(async () => {
  document.body.innerHTML = '<div id="app"></div>'
  contactId.value = 1
  app = createApp({ render: () => h(ContactNotes, { contactId: contactId.value, compact: true }) })
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.mount('#app')
  await settle()
})
afterEach(() => {
  app.unmount()
  createContactNote.mockClear()
})

const field = () => document.querySelector('textarea')
const button = (name) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === name)
const write = async (html) => {
  field().value = html
  field().dispatchEvent(new Event('input'))
  await settle()
}

it('brings an unfinished note back without taking the keyboard from the message', async () => {
  button('Nova nota').click()
  await settle()
  expect(field().dataset.focus).toBe('true')
  await write('<p>Ligar na segunda</p>')

  await open(2)
  expect(field()).toBeNull()
  await open(1)
  expect(field().value).toBe('<p>Ligar na segunda</p>')
  expect(field().dataset.focus).toBe('false')

  button('Cancelar').click()
  await settle()
  await open(2)
  await open(1)
  expect(field()).toBeNull()
})

it('neither keeps nor saves an empty note', async () => {
  button('Nova nota').click()
  await settle()
  await write('<p>Rascunho</p>')
  await open(2)
  await open(1)
  await write('<p></p>')
  expect(button('Salvar nota').disabled).toBe(true)
  document.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
  expect(createContactNote).not.toHaveBeenCalled()
  await open(2)
  await open(1)
  expect(field()).toBeNull()

  // A picture alone is a note.
  button('Nova nota').click()
  await settle()
  await write('<p><img src="/uploads/x"></p>')
  expect(button('Salvar nota').disabled).toBe(false)
  button('Cancelar').click()
  await settle()
})
