// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { getCase, fileOpened, events } = vi.hoisted(() => ({
  getCase: vi.fn(),
  fileOpened: vi.fn(),
  events: {}
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
vi.mock('@main/api/viajud', () => ({ default: { getCase }, fileUrl: (path) => `/files/${path}` }))
vi.mock('@main/stores/viajud', () => ({
  useViajudStore: () => ({ agent: { canWrite: false, userId: 1 } })
}))
vi.mock('@main/features/viajud/composables/useViajudActions', () => ({
  useViajudActions: () => ({})
}))
vi.mock('@main/features/viajud/composables/useViajudEvents', () => ({
  useViajudEvents: (listener) => (events.changed = listener)
}))
vi.mock('@main/features/viajud/composables/useViajudToast', () => ({
  errorMessage: String,
  useViajudToast: () => ({})
}))
vi.mock('@main/features/viajud/components/ViajudPage.vue', () => ({
  default: {
    setup:
      (props, { slots }) =>
      () =>
        h('main', slots.default?.())
  }
}))
vi.mock('@main/features/viajud/components/FilePane.vue', () => ({
  default: {
    props: ['file'],
    mounted: fileOpened,
    render() {
      return h('div', { class: 'pdf-document', tabindex: 0 }, this.file.name)
    }
  }
}))
const empty = vi.hoisted(() => () => ({ default: { render: () => null } }))
vi.mock('@main/features/viajud/cases/AnalysisTab.vue', empty)
vi.mock('@main/features/viajud/cases/CaseAlerts.vue', empty)
vi.mock('@main/features/viajud/cases/CaseHeader.vue', empty)
vi.mock('@main/features/viajud/cases/CaseOrientation.vue', empty)
vi.mock('@main/features/viajud/cases/FilesTab.vue', empty)
vi.mock('@main/features/viajud/cases/NoticesTab.vue', empty)
vi.mock('@main/features/viajud/cases/PetitionsTab.vue', empty)
import CaseView from './CaseView.vue'

const READY = {
  id: 4,
  numero: '0000001-00.2026.8.16.0000',
  status: 'concluido',
  versao: 1,
  arquivos: [{ tipo: 'peca_pdf', nome: 'Petição.pdf', caminho: 'peticao.pdf' }]
}

let app
let root
const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const serve = (item) => getCase.mockResolvedValue({ data: { data: item } })
const open = async (tab, item = READY) => {
  serve(item)
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(CaseView, { id: '4', tab })
  app.config.globalProperties.$t = (key) => key
  app.mount(root)
  await settle()
}
const click = async (el) => {
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  el.click()
  await settle()
}
const tab = (name) =>
  [...root.querySelectorAll('[role=tab]')].find((el) =>
    el.textContent.includes(`viajud.case.tab.${name}`)
  )
const button = (label) =>
  [...root.querySelectorAll('button')].find(
    (el) => (el.getAttribute('aria-label') || el.textContent.trim()) === label
  )
const wholeWindow = () => root.querySelector('[role=dialog]')
const pages = () => root.querySelector('.pdf-document')

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  app?.unmount()
  root?.remove()
  vi.clearAllMocks()
})

it('opens the petition over the whole window each time its tab is opened', async () => {
  await open('intimacoes')
  expect(wholeWindow()).toBeNull()

  await click(tab('peca'))
  expect(wholeWindow()).not.toBeNull()
  expect(document.activeElement).toBe(pages())

  await click(button('globals.terms.collapse'))
  expect(wholeWindow()).toBeNull()
  expect(pages().textContent).toBe('Petição.pdf')

  await click(tab('intimacoes'))
  await click(tab('peca'))
  expect(wholeWindow()).not.toBeNull()
  // The same viewer all along: the file was read once.
  expect(fileOpened).toHaveBeenCalledTimes(1)
})

it('expands a petition folded back into the page, by its button or its tab', async () => {
  await open('')
  expect(wholeWindow()).not.toBeNull()
  await click(button('globals.terms.collapse'))

  await click(button('globals.terms.expand'))
  expect(wholeWindow()).not.toBeNull()
  await click(button('globals.terms.collapse'))

  await click(tab('peca'))
  expect(wholeWindow()).not.toBeNull()
})

it('folds the petition with Escape, unless something is open over it', async () => {
  await open('peca')
  const palette = document.createElement('div')
  palette.setAttribute('role', 'dialog')
  document.body.append(palette)
  const escape = async (el) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
  }

  await escape(palette)
  expect(wholeWindow()).not.toBeNull()
  palette.remove()

  await escape(document.body)
  expect(wholeWindow()).toBeNull()
})

it('shows in the page a petition that gets ready with the tab open', async () => {
  await open('peca', { ...READY, status: 'gerando', arquivos: [] })
  expect(wholeWindow()).toBeNull()

  serve(READY)
  events.changed({ cases: new Set([4]) })
  await settle()
  expect(pages()).not.toBeNull()
  expect(wholeWindow()).toBeNull()
})
