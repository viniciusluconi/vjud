// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const { api, slotOnly, startDownload, goToMessage } = vi.hoisted(() => ({
  api: { getSharedFiles: vi.fn() },
  slotOnly: { render() { return this.$slots.default?.() } },
  startDownload: vi.fn(),
  goToMessage: vi.fn()
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key, locale: { value: 'pt-BR' } }) }))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ emit: vi.fn() }) }))
vi.mock('@main/composables/useMessageNavigation', () => ({ useMessageNavigation: () => ({ goToMessage, replyTo: vi.fn() }) }))
vi.mock('@main/stores/user', () => ({ useUserStore: () => ({ userID: 7, can: () => true }) }))
vi.mock('@main/stores/conversation', () => ({ useConversationStore: () => ({ current: null }) }))
vi.mock('@shared-ui/utils/file', async (importOriginal) => ({ ...(await importOriginal()), startDownload }))
vi.mock('@shared-ui/components/ui/tooltip', () => ({
  Tooltip: slotOnly,
  TooltipTrigger: slotOnly,
  TooltipContent: { render: () => null }
}))
// The menu's choices as plain buttons beside what opens it.
vi.mock('./MediaHubItemMenu.vue', () => ({
  default: {
    props: ['item', 'capabilities'],
    emits: ['select', 'goToMessage', 'reply', 'download', 'copy', 'forward'],
    render() {
      return [
        this.$slots.default?.(),
        ...['select', 'goToMessage', 'forward'].map((name) =>
          h('button', { 'data-menu': name, onClick: () => this.$emit(name) })
        )
      ]
    }
  }
}))
vi.mock('./MediaHubSortMenu.vue', () => ({ default: { render: () => null } }))
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useMediaHubStore } from '@main/stores/mediaHub'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import { useMessageActionsStore } from '@main/stores/messageActions'
import MediaHub from './MediaHub.vue'

const DAY = 86400000
const item = (name, daysAgo, more = {}) => ({
  message_uuid: `message-${name}`,
  conversation_uuid: `conversation-${name}`,
  created_at: new Date(Date.now() - daysAgo * DAY).toISOString(),
  type: 'incoming',
  sender_id: 3,
  sender_name: 'Maria',
  sender_avatar_url: '',
  text: '',
  can_reply: true,
  attachment: { uuid: name, name, content_type: 'image/jpeg', size: 1024, url: `/${name}`, thumbnail_url: '' },
  ...more
})
const LISTS = {
  media: [
    item('today.jpg', 0, { type: 'outgoing', sender_id: 7, sender_name: 'Vitor' }),
    item('yesterday.jpg', 1, { can_reply: false })
  ],
  docs: [
    item('contract.pdf', 0, { text: 'Segue o contrato' }),
    item('sheet.xlsx', 0)
  ].map((entry) => ({ ...entry, attachment: { ...entry.attachment, content_type: '' } })),
  links: [{ ...item('link', 0), attachment: undefined, url: 'https://www.site.com/pagina/' }]
}

let app
let hub
const settle = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}
const dialog = () => document.querySelector('[aria-labelledby=media-hub-title]')
const all = (selector) => [...dialog().querySelectorAll(selector)]
const click = async (el) => {
  el.click()
  await settle()
}
const escape = async () => {
  dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  await settle()
}
const tab = (kind) => click(document.getElementById(`media-hub-tab-${kind}`))
const button = (label) => dialog().querySelector(`button[aria-label="${label}"]`)

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
beforeEach(async () => {
  api.getSharedFiles.mockImplementation(async ({ kind }) => ({ data: { data: { results: LISTS[kind], has_more: false } } }))
  const pinia = createPinia()
  setActivePinia(pinia)
  hub = useMediaHubStore()
  hub.open()
  app = createApp({ render: () => (hub.isOpen ? h(MediaHub) : null) })
  app.use(pinia).mount(document.createElement('div'))
  await settle()
})
afterEach(() => {
  app.unmount()
  vi.clearAllMocks()
})

it('groups by period and opens the viewer on the picture clicked, oldest first', async () => {
  expect(all('section h3').map((el) => el.textContent)).toEqual(['globals.terms.yesterday'])
  expect(all('section .truncate').map((el) => el.textContent)).toEqual(['globals.terms.you', 'Maria'])

  await click(all('section button[aria-label^="conversation.media.image"]')[1])
  const viewer = useMediaViewerStore()
  expect(viewer.items.map((entry) => entry.attachment.name)).toEqual(['yesterday.jpg', 'today.jpg'])
  expect(viewer.items[viewer.index]).toMatchObject({
    conversationUUID: 'conversation-yesterday.jpg',
    capabilities: { reply: false, react: false, forward: true }
  })
})

it('opens or downloads documents, and links lead to their sites', async () => {
  await tab('docs')
  expect(all('li').map((row) => row.querySelector('p').textContent.trim())).toEqual(['“Segue o contrato”', 'mediaHub.noCaption'])
  await click(all('li button')[0])
  expect(useDocumentViewerStore().current).toMatchObject({
    conversationUUID: 'conversation-contract.pdf',
    message: { uuid: 'message-contract.pdf' }
  })
  await click([...all('li')[1].querySelectorAll('button')][0])
  expect(startDownload).toHaveBeenCalledWith(expect.objectContaining({ name: 'sheet.xlsx' }))

  await tab('links')
  expect(all('li a')[0].textContent.trim()).toBe('site.com/pagina')
  expect(all('li a')[0].getAttribute('href')).toBe('https://www.site.com/pagina/')
  expect(api.getSharedFiles.mock.calls.map(([params]) => params.kind)).toEqual(['media', 'docs', 'links'])
})

it('selects several and forwards them, then Escape leaves the selection before the dialog', async () => {
  await click(all('[data-menu=select]')[0])
  await click(all('[role=checkbox]')[1])
  expect(all('[role=checkbox]').map((el) => el.getAttribute('aria-checked'))).toEqual(['true', 'true'])
  expect(all('footer span')[0].textContent).toBe('2 kB')

  const actions = useMessageActionsStore()
  const forwardChosen = () => click(dialog().querySelector('footer button[aria-label="conversation.message.forward"]'))
  await forwardChosen()
  expect(actions.forwarding.messages.map((entry) => entry.message.uuid)).toEqual(['message-today.jpg', 'message-yesterday.jpg'])
  // Given up, the choice stays; sent, it is over.
  actions.closeForward()
  await settle()
  expect(dialog().querySelector('footer')).not.toBeNull()
  await forwardChosen()
  actions.forwarding.onSent()
  actions.closeForward()
  await settle()
  expect(dialog().querySelector('footer')).toBeNull()

  await click(all('[data-menu=select]')[0])
  await escape()
  expect(hub.isOpen).toBe(true)
  expect(dialog().querySelector('footer')).toBeNull()
  await escape()
  expect(hub.isOpen).toBe(false)
})

it('goes to the message from the menu and offers another try when the list fails', async () => {
  await click(all('[data-menu=goToMessage]')[0])
  expect(goToMessage).toHaveBeenCalledWith('conversation-today.jpg', 'message-today.jpg')

  api.getSharedFiles.mockRejectedValueOnce(new Error('offline'))
  await tab('docs')
  expect(dialog().textContent).toContain('mediaHub.failed')
  await click(all('[role=tabpanel] button')[0])
  expect(all('li')).toHaveLength(2)
  expect(button('globals.messages.close')).not.toBeNull()
})
