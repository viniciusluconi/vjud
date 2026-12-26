// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import texts from '../../../../../../i18n/pt-BR.json'

const api = vi.hoisted(() => ({
  getJunoMessages: vi.fn(),
  searchJunoMessages: vi.fn(),
  sendJunoMessage: vi.fn(),
  markJunoMessage: vi.fn(),
  deleteJunoMessages: vi.fn(),
  decideJunoApproval: vi.fn(),
  getJunoFiles: vi.fn(),
  stopJuno: vi.fn(),
  uploadMedia: vi.fn(),
  getJunoCommands: vi.fn(),
  getJunoConversations: vi.fn(),
  getJunoMemories: vi.fn(),
  deleteJunoMemory: vi.fn()
}))
vi.mock('@main/api', () => ({ default: api }))
// There is no microphone here: the recorder hands over what it recorded at the click.
vi.mock('@main/features/conversation/voice/useVoiceRecorder', () => ({ canRecordVoice: () => true }))
vi.mock('@main/features/conversation/voice/VoiceRecorder.vue', async () => {
  const { h } = await vi.importActual('vue')
  return {
    default: {
      props: { send: { type: Function, required: true } },
      emits: ['close'],
      setup: (props, { emit }) => () => h('button', {
        'aria-label': 'Enviar gravação',
        onClick: async () => (await props.send(Promise.resolve(new File(['x'], 'voz.ogg')))) !== false && emit('close')
      })
    }
  }
})
import { TooltipProvider } from '@shared-ui/components/ui/tooltip'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useJunoStore } from '@main/stores/juno'
import JunoView from './JunoView.vue'

const message = (id, fields = {}) => ({
  id,
  uuid: `m${id}`,
  created_at: '2026-12-24T12:00:00Z',
  role: 'assistant',
  status: 'done',
  content: '',
  html: '',
  error: '',
  steps: [],
  approval: null,
  reaction: '',
  feedback: '',
  starred: false,
  reply_to: null,
  attachments: [],
  ...fields
})
const page = (messages) => ({ data: { data: { messages, has_more: false } } })
const t = (key) => texts[key].split(' | ').at(-1)

const notices = vi.fn()
let app
let store
const settle = async () => {
  for (let i = 0; i < 6; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
  await nextTick()
}
const open = async (messages) => {
  api.getJunoMessages.mockResolvedValue(page(messages))
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:type', name: 'inbox', component: { render: () => null } }, {
      path: '/:type/:uuid', name: 'inbox-conversation', component: { render: () => null }
    }]
  })
  await router.push('/all')
  app = createApp({ components: { TooltipProvider, JunoView }, template: '<TooltipProvider><JunoView /></TooltipProvider>' })
  app.use(pinia).use(router).use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.config.globalProperties.emitter = { emit: notices, on() {}, off() {} }
  store = useJunoStore(pinia)
  app.mount(document.body.appendChild(document.createElement('div')))
  await settle()
}
const page$ = (selector) => document.querySelector(selector)
const button = (name) =>
  [...document.querySelectorAll('button')].find((el) => [el.textContent.trim(), el.getAttribute('aria-label')].includes(name))
const click = async (el) => {
  el.click()
  await settle()
}
const row = (id) => page$(`[data-juno-uuid="m${id}"]`)
const suggestions = () => page$(`[aria-label="${t('juno.suggestions')}"]`)

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  Element.prototype.scrollIntoView = vi.fn()
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn')
})
afterEach(() => {
  app.unmount()
  document.body.innerHTML = ''
  // A missing text, property or component is reported as a warning.
  expect(console.warn).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})

it('starts with the notice and suggestions, and sends the one that is picked', async () => {
  await open([])
  expect(document.body.textContent).toContain(t('juno.notice'))
  const suggestion = suggestions().querySelector('button')
  const text = texts['juno.suggestion.abilities.ask']
  api.sendJunoMessage.mockResolvedValue({
    data: { data: [message(1, { role: 'user', content: text }), message(2, { status: 'queued' })] }
  })
  await click(suggestion)
  expect(api.sendJunoMessage.mock.calls[0][0].content).toBe(text)
  expect(row(1).textContent).toContain(text)
  expect(suggestions()).toBeNull()
  expect(row(2).textContent).toContain(t('juno.thinking'))
})

it('shows a question as WhatsApp does and an answer with what it did', async () => {
  await open([
    message(1, { role: 'user', content: 'Veja <b> em https://exemplo.com e *avise*' }),
    message(2, {
      html: '<p>Pronto.</p>',
      steps: [
        { id: 's1', tool: 'find', label: 'Procurou conversas', status: 'done', action: false },
        { id: 's2', tool: 'send', label: 'Mensagem enviada para Ana', status: 'done', action: true, conversation_uuid: 'c1' }
      ]
    })
  ])
  expect(row(1).querySelector('p').textContent).toBe('Veja <b> em https://exemplo.com e avise')
  expect(row(1).querySelector('p a').getAttribute('href')).toBe('https://exemplo.com')
  expect(row(1).querySelector('p strong').textContent).toBe('avise')
  expect(row(2).querySelector('ul a').getAttribute('href')).toBe('/all/c1')
  expect(row(2).textContent).not.toContain('Procurou conversas')

  await click(button(t('juno.showDetails')))
  expect(page$('aside').textContent).toContain('Procurou conversas')
  expect(document.activeElement).toBe(button(texts['globals.messages.close']))
})

describe('the composer', () => {
  const box = () => page$('.chat-composer textarea')
  const type = async (text) => {
    box().value = text
    box().dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
  }
  const enter = async () => {
    box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await settle()
  }
  const answered = { data: { data: [message(8, { role: 'user', content: 'Oi' }), message(9, { status: 'queued' })] } }
  // Quotes the message, as its menu does.
  const quote = async (id) => {
    row(id).querySelector('.message-bubble').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    await settle()
    await click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === texts['conversation.message.reply']))
  }

  it('keeps for the next message what is typed after sending', async () => {
    await open([message(1, { role: 'user', content: 'Um' })])
    await quote(1)
    let sent
    api.sendJunoMessage.mockReturnValue(new Promise((resolve) => (sent = resolve)))
    await type('  Oi ')
    await enter()
    expect(api.sendJunoMessage).toHaveBeenCalledWith({ content: 'Oi', attachments: [], reply_to: 'm1', voice: false })
    expect(box().value).toBe('')
    expect(button(texts['conversation.reply.cancel'])).toBeUndefined()
    await type('E amanhã?')
    await enter()
    expect(api.sendJunoMessage).toHaveBeenCalledOnce()
    sent(answered)
    await settle()
    expect(box().value).toBe('E amanhã?')
    expect(row(8)).not.toBeNull()
  })

  it('gives back what did not go, before what was typed since', async () => {
    await open([message(1, { role: 'user', content: 'Um' })])
    await quote(1)
    let fail
    api.sendJunoMessage.mockReturnValue(new Promise((resolve, reject) => (fail = reject)))
    await type('Oi')
    await enter()
    await type('E amanhã?')
    fail(new Error('Sem conexão'))
    await settle()
    expect(box().value).toBe('Oi\nE amanhã?')
    expect(button(texts['conversation.reply.cancel'])).toBeDefined()
    expect(notices).toHaveBeenCalledExactlyOnceWith(EMITTER_EVENTS.SHOW_TOAST, expect.objectContaining({ variant: 'destructive' }))
  })

  it('asks with a recording made for Juno', async () => {
    await open([message(1, { role: 'user', content: 'Um' })])
    await click(button(texts['conversation.voice.record']))
    api.uploadMedia.mockResolvedValue({ data: { data: { id: 7, uuid: 'f7' } } })
    api.sendJunoMessage.mockRejectedValueOnce(new Error('Sem conexão')).mockResolvedValue(answered)
    await click(button('Enviar gravação'))
    expect(button('Enviar gravação')).toBeDefined()
    await click(button('Enviar gravação'))
    expect(api.sendJunoMessage).toHaveBeenLastCalledWith({ content: '', attachments: [7], reply_to: '', voice: true })
    expect(button('Enviar gravação')).toBeUndefined()
  })
})

it('asks before what needs a yes, and sends the answer', async () => {
  await open([
    message(1, { role: 'user', content: 'Apague' }),
    message(2, {
      status: 'waiting',
      approval: { id: 'a1', reason: 'delete', items: [{ title: 'Apagar a etiqueta', fields: [{ label: 'Nome', value: 'VIP' }] }] }
    })
  ])
  expect(row(2).textContent).toContain('Apagar a etiqueta')
  expect(row(2).textContent).toContain('Nome: VIP')
  api.decideJunoApproval.mockResolvedValue({})
  await click(button(t('juno.approval.confirmDelete')))
  expect(api.decideJunoApproval).toHaveBeenCalledWith({ id: 'a1', approved: true })

  store.onMessage(message(2, { status: 'done', html: '<p>Apagada.</p>' }))
  await settle()
  expect(row(2).textContent).toContain('Apagada.')
  expect(row(2).textContent).not.toContain('Nome: VIP')
})

it('searches with the cursor already in the box and goes to the message found', async () => {
  const found = message(1, { role: 'user', content: 'Quanto falta receber?' })
  await open([found, message(2, { html: '<p>Nada.</p>' })])
  await click(button(texts['globals.terms.search']))
  const box = page$('aside input')
  expect(document.activeElement).toBe(box)
  // What scrolls would cut the outline of a box at its top.
  expect(box.closest('.overflow-y-auto')).toBeNull()

  api.searchJunoMessages.mockResolvedValue({ data: { data: [found] } })
  box.value = 'receber'
  box.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 320))
  await settle()
  expect(api.searchJunoMessages).toHaveBeenCalledWith('receber')
  await click(page$('aside li button'))
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  expect(row(1).querySelector('.message-bubble').className).toContain('ring-primary')
})

it('lists the starred messages in plain text, or by the file they are', async () => {
  const starred = [message(1, { role: 'user', attachments: [{ content_type: 'image/png' }] }), message(2, { content: 'Use um **modelo aprovado**.' })]
  await open(starred)
  await click(page$('header button'))
  api.getJunoMessages.mockResolvedValue(page(starred))
  await click([...document.querySelectorAll('aside button')].find((el) => el.textContent.trim() === t('juno.starredMessages')))
  const lines = [...document.querySelectorAll('aside li button')].map((el) => el.lastElementChild.textContent.trim())
  expect(lines).toEqual(['Use um modelo aprovado.', 'Imagem'])
})

it('stars and deletes several messages at once', async () => {
  await open([message(1, { role: 'user', content: 'Um' }), message(2, { html: '<p>Dois</p>' })])
  await click(button(texts['globals.terms.more']))
  await click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === t('juno.selectMessages')))
  const boxes = () => [...document.querySelectorAll('[data-juno-uuid] [role="checkbox"]')]
  await click(boxes()[0])
  await click(boxes()[1])
  expect(boxes().map((el) => el.getAttribute('aria-checked'))).toEqual(['true', 'true'])

  api.deleteJunoMessages.mockResolvedValue({ data: { data: { ids: [1, 2] } } })
  await click(button(texts['globals.messages.delete']))
  await click([...document.querySelectorAll('[role="alertdialog"] button')].at(-1))
  expect(api.deleteJunoMessages).toHaveBeenCalledWith({ uuids: ['m1', 'm2'] })
  expect(boxes()).toEqual([])
  expect(row(1)).toBeNull()
})

it('deletes the conversation from its menu', async () => {
  await open([message(1, { role: 'user', content: 'Um' }), message(2, { html: '<p>Dois</p>' })])
  const deleteItem = async () => {
    await click(button(texts['globals.terms.more']))
    return [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === t('conversation.deleteChat'))
  }
  await click(await deleteItem())
  expect(page$('[role="alertdialog"]').textContent).toContain(t('juno.deleteChatDescription'))
  api.deleteJunoMessages.mockResolvedValue({ data: { data: { ids: [1, 2] } } })
  await click([...document.querySelectorAll('[role="alertdialog"] button')].at(-1))
  expect(api.deleteJunoMessages).toHaveBeenCalledWith({ all: true, keep_starred: false })
  expect(page$('[role="alertdialog"]')).toBeNull()
  expect(suggestions()).not.toBeNull()
  expect((await deleteItem()).hasAttribute('data-disabled')).toBe(true)
})

describe('the drawer', () => {
  const show = async (width) => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback) {
        this.callback = callback
      }
      observe(target) {
        this.callback([{ target, contentRect: { width, height: 600 } }], this)
      }
      unobserve() {}
      disconnect() {}
    })
    const border = () => page$('[role="separator"]')
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const left = this === border() ? width - (width * drawerPercent()) / 100 : 0
      return { x: left, y: 0, left, right: this === border() ? left + 1 : width, top: 0, bottom: 600, width, height: 600 }
    })
    localStorage.setItem('conversationSidebarWidthV2', '300')
    await open([message(1, { role: 'user', content: 'Um' })])
    await click(button(texts['globals.terms.search']))
  }
  const drawerPercent = () => Number(page$('[data-panel-collapsible]').getAttribute('data-panel-size'))
  const mouse = async (type, clientX) => {
    document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 300 }))
    await settle()
  }
  afterEach(() => {
    localStorage.clear()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  it('is dragged as the contact panel, and comes back with the same page', async () => {
    await show(1000)
    expect(drawerPercent()).toBe(30)
    await mouse('mousedown', 700)
    await mouse('mousemove', 600)
    expect(drawerPercent()).toBe(40)
    await mouse('mousemove', 950)
    expect(page$('aside')).toBeNull()
    await mouse('mousemove', 650)
    await mouse('mouseup', 650)
    expect(drawerPercent()).toBe(35)
    expect(page$('aside').getAttribute('aria-label')).toBe(texts['conversation.messageSearch.title'])
  })

  it('covers the conversation where both do not fit', async () => {
    await show(639)
    expect(drawerPercent()).toBe(0)
    expect(page$('aside').className).toContain('absolute inset-0')
  })
})

describe('the lists over the box', () => {
  const commands = [
    { key: 'learn', name: 'aprender', description: 'Ensina algo para a IA lembrar em todos os chats', hint: 'o que lembrar ou como agir', needs: 'text' },
    { key: 'today', name: 'hoje', description: 'Prazos, audiências e clientes esperando', hint: '', needs: '' },
    { key: 'summarize', name: 'resumir', description: 'Resume uma conversa', hint: '@conversa', needs: 'conversation' }
  ]
  const conversations = [
    { uuid: 'c1', number: '901', name: 'João Souza', phone: '+55 45 99990-0001', inbox: 'Escritório', last_message_at: '2026-12-24T12:00:00Z' },
    { uuid: 'c2', number: '902', name: 'Joana Dias', phone: '+55 45 99990-0002', inbox: 'Escritório', last_message_at: null }
  ]
  const box = () => page$('textarea')
  const type = async (text) => {
    box().value = text
    box().dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
  }
  const press = async (key) => {
    box().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await settle()
  }
  const options = () => [...document.querySelectorAll('[role="option"]')]
  beforeEach(async () => {
    api.getJunoCommands.mockResolvedValue({ data: { data: commands } })
    api.getJunoConversations.mockResolvedValue({ data: { data: conversations } })
    await open([message(1, { html: '<p>Oi! Como posso ajudar?</p>', content: 'Oi! Como posso ajudar?' })])
    box().focus()
  })

  it('has the commands', async () => {
    await type('/')
    expect(options().map((el) => el.querySelector('.font-semibold').textContent)).toEqual(['/aprender', '/hoje', '/resumir'])
    expect(box().getAttribute('aria-activedescendant')).toBe(options()[0].id)
    await press('Escape')
    expect(options()).toEqual([])
  })

  it('has the conversations, which go with the message', async () => {
    api.sendJunoMessage.mockReturnValue(new Promise(() => {}))
    await type('/resumir @jo')
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    await settle()
    options()[1].click()
    await settle()
    expect(box().value).toBe('/resumir @Joana Dias ')
    await press('Enter')
    expect(api.sendJunoMessage).toHaveBeenCalledWith({
      content: '/resumir @Joana Dias', attachments: [], reply_to: '', voice: false, mentions: [{ uuid: 'c2', name: 'Joana Dias' }]
    })
  })

  it('says what to write after a command', async () => {
    await type('/')
    await press('Enter')
    expect(box().value).toBe('/aprender ')
    expect(options()).toEqual([])
    expect(document.body.textContent).toContain('o que lembrar ou como agir')
  })
})

it('shows what the AI remembers and forgets it', async () => {
  const memory = (id, fields) => ({ id, content: 'Fechado de 20/12 a 6/1.', knowledge_base_id: null, can_delete: true, ...fields })
  api.getJunoMemories.mockResolvedValue({
    data: { data: [memory(1, { scope: 'everyone', title: 'Recesso', knowledge_base_id: 4 }), memory(2, { scope: 'me', title: 'Respostas curtas', content: 'Seja breve.' }), memory(3, { scope: 'team', title: 'Metas', can_delete: false })] }
  })
  api.deleteJunoMemory.mockResolvedValue({ data: { data: true } })
  await open([message(1, { html: '<p>Oi</p>' })])
  await click(button(t('juno.info')))
  await click(button(t('juno.memory.title')))
  const forget = (title) => button(t('juno.memory.forget').replace('{title}', title))
  expect(forget('Metas')).toBeUndefined()
  await click(forget('Recesso'))
  await click(button(t('globals.messages.delete')))
  expect(api.deleteJunoMemory).toHaveBeenCalledWith(1)
  expect(forget('Recesso')).toBeUndefined()
  expect(forget('Respostas curtas')).toBeTruthy()
})
