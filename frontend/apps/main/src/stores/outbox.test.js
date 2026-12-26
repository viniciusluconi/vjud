// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, ref } from 'vue'
import { useConversationStore } from './conversation'
import { useMessageActionsStore } from './messageActions'
import { useOutboxStore } from './outbox'
import { useDraftManager } from '@main/composables/useDraftManager'

const { api, emitter, linked, markAssignmentAsRead } = vi.hoisted(() => ({
  api: {
    sendMessage: vi.fn(), uploadMedia: vi.fn(), applyMacro: vi.fn(), saveDraft: vi.fn(), deleteDraft: vi.fn(),
    getConversationMessages: vi.fn(), getAllDrafts: vi.fn()
  },
  emitter: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
  linked: { value: { ready: false } },
  markAssignmentAsRead: vi.fn()
}))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: { value: { params: {} } } }) }))
vi.mock('@main/stores/user', () => ({
  useUserStore: () => ({ userID: 7, firstName: 'Bia', lastName: 'Reis', avatar: '', user: {}, can: () => true })
}))
vi.mock('@main/stores/notification', () => ({
  useNotificationStore: () => ({ markAssignmentAsReadForConversation: markAssignmentAsRead })
}))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => emitter }))
vi.mock('@main/websocket', () => ({
  subscribeToConversation: vi.fn(), sendTypingIndicator: vi.fn(), subscribeListReplace: vi.fn()
}))
vi.mock('@main/features/conversation/useWhatsAppLinkedReady.js', () => ({
  whatsAppLinkedStatus: () => Promise.resolve(linked.value)
}))
vi.mock('@main/i18n', () => ({
  getI18n: () => ({ global: { t: (key, params) => (params ? `${key} ${Object.values(params).join(' ')}` : key) } })
}))

const ana = { uuid: 'ana', inbox_channel: 'livechat', contact: { first_name: 'Ana', last_name: 'Lima' } }
const leo = {
  uuid: 'leo', inbox_channel: 'whatsapp', inbox_id: 3, contact: { first_name: 'Leo' },
  contact_last_inbound_at: new Date().toISOString()
}
const write = (text, more = {}) => ({ conversation: ana, type: 'reply', html: `<p>${text}</p>`, text, ...more })

// Answers each request when the test says so.
const deferred = (mock) => {
  const asked = []
  mock.mockImplementation((...args) => new Promise((resolve, reject) => asked.push({ args, resolve, reject })))
  return asked
}
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}
const stored = (uuid, more = {}) => ({ data: { data: { id: 1, uuid, created_at: '2026-12-25T10:00:00Z', ...more } } })
const refusal = (status, message = 'recusada') =>
  Object.assign(new Error(message), { response: { status, data: { message } } })
const notices = () => emitter.emit.mock.calls.filter(([event]) => event === 'show-toast').map(([, notice]) => notice)

let conversationStore
let outbox
const bubbles = (uuid) => (conversationStore.messages.data.getAllPagesMessages(uuid) || []).map((m) => m.uuid)
const contents = (uuid) => (conversationStore.messages.data.getAllPagesMessages(uuid) || []).map((m) => m.content)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  linked.value = { ready: false }
  for (const call of [api.saveDraft, api.deleteDraft, api.applyMacro, api.getAllDrafts]) call.mockResolvedValue({})
  URL.createObjectURL = vi.fn((file) => `blob:${file.name}`)
  URL.revokeObjectURL = vi.fn()
  conversationStore = useConversationStore()
  conversationStore.conversation.data = { ...ana }
  for (const uuid of ['ana', 'leo']) conversationStore.messages.data.addMessages(uuid, [], 1, 1)
  outbox = useOutboxStore()
})

afterEach(async () => {
  await settle()
})

describe('sending', () => {
  it('shows each message at once and sends them one at a time, in the order they were written', async () => {
    const asked = deferred(api.sendMessage)
    const first = outbox.send(write('um'))
    const second = outbox.send(write('dois'))
    await settle()
    expect(contents('ana')).toEqual(['<p>um</p>', '<p>dois</p>'])
    expect(asked.map(({ args }) => args[1].message)).toEqual(['<p>um</p>'])

    asked[0].resolve(stored('m1'))
    await expect(first).resolves.toBe(true)
    await settle()
    expect(asked.map(({ args }) => args[1].message)).toEqual(['<p>um</p>', '<p>dois</p>'])
    asked[1].resolve(stored('m2'))
    await expect(second).resolves.toBe(true)
    expect(bubbles('ana')).toEqual(['m1', 'm2'])
    expect(markAssignmentAsRead).toHaveBeenCalledWith('ana')
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith('ana', 'reply')
  })

  it('sends to the conversation it was written in, whichever one is open', async () => {
    const asked = deferred(api.sendMessage)
    outbox.send(write('para a Ana'))
    conversationStore.conversation.data = { ...leo }
    await settle()
    expect(asked[0].args[0]).toBe('ana')
    asked[0].resolve(stored('m1'))
    await settle()
    expect(bubbles('ana')).toEqual(['m1'])
    expect(bubbles('leo')).toEqual([])
  })

  it('does not hold one conversation back for another', async () => {
    const asked = deferred(api.sendMessage)
    outbox.send(write('para a Ana'))
    outbox.send(write('para o Leo', { conversation: leo }))
    await settle()
    expect(asked.map(({ args }) => args[0])).toEqual(['ana', 'leo'])
    asked.forEach(({ resolve }, index) => resolve(stored(`m${index}`)))
  })

  it('sends a WhatsApp reply with files as one message per file, once each file is up', async () => {
    const asked = deferred(api.sendMessage)
    let finishUpload
    const photo = new File(['x'], 'foto.png', { type: 'image/png' })
    const sent = outbox.send(write('legenda', {
      conversation: leo,
      files: [
        { record: { id: 10, uuid: 'doc', filename: 'a.pdf', content_type: 'application/pdf', size: 1, url: '/uploads/doc' } },
        { file: photo, uploaded: new Promise((resolve) => { finishUpload = resolve }) }
      ]
    }))
    await settle()
    expect(asked).toHaveLength(1)
    expect(asked[0].args[1]).toMatchObject({ message: '<p>legenda</p>', attachments: [10] })
    const [, second] = conversationStore.messages.data.getAllPagesMessages('leo')
    expect(second.attachments).toMatchObject([{ name: 'foto.png', url: 'blob:foto.png', uploading: true }])

    asked[0].resolve(stored('m1'))
    await settle()
    expect(asked).toHaveLength(1)
    finishUpload({ id: 11, uuid: 'photo', filename: 'foto.png', content_type: 'image/png', size: 1, url: '/uploads/photo' })
    await settle()
    expect(asked[1].args[1]).toMatchObject({ message: '', attachments: [11] })
    asked[1].resolve(stored('m2', { attachments: [{ uuid: 'photo', name: 'foto.png', url: '/uploads/photo' }] }))
    await expect(sent).resolves.toBe(true)
    const last = conversationStore.messages.data.getAllPagesMessages('leo').at(-1)
    // The same place in the bubble, now with the server's copy.
    expect(last.attachments).toMatchObject([{ url: '/uploads/photo', render_key: second.attachments[0].render_key }])
  })

  it('lists who a private note mentions and nobody in a reply', async () => {
    api.sendMessage.mockResolvedValue(stored('m1'))
    const html = '<p><span data-type="agent" data-id="4">@Bia</span> veja</p>'
    await outbox.send(write('@Bia veja', { type: 'private_note', html }))
    await outbox.send(write('@Bia veja', { html }))
    expect(api.sendMessage.mock.calls.map(([, body]) => [body.private, body.mentions])).toEqual([
      [true, [{ id: 4, type: 'agent' }]],
      [false, []]
    ])
  })

  it('warns before the page closes only while something is on its way', async () => {
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const asked = deferred(api.sendMessage)
    expect(leaving()).toBe(false)
    outbox.send(write('um'))
    await settle()
    expect(leaving()).toBe(true)
    asked[0].resolve(stored('m1'))
    await settle()
    expect(leaving()).toBe(false)
  })
})

describe('macros', () => {
  const macro = { id: 5, actions: [{ type: 'add_tags', value: ['x'], display_value: ['x'] }] }

  it('runs the macro after its message', async () => {
    const asked = deferred(api.sendMessage)
    const sent = outbox.send(write('um', { macro }))
    await settle()
    expect(api.applyMacro).not.toHaveBeenCalled()
    asked[0].resolve(stored('m1'))
    await expect(sent).resolves.toBe(true)
    expect(api.applyMacro).toHaveBeenCalledExactlyOnceWith('ana', 5, macro.actions)
  })

  it('gives back only the actions when they fail, for the message is out', async () => {
    api.sendMessage.mockResolvedValue(stored('m1'))
    api.applyMacro.mockRejectedValue(refusal(500))
    await expect(outbox.send(write('um', { macro }))).resolves.toBe(true)
    expect(conversationStore.getDraft('ana', 'reply')).toEqual({ content: '', meta: { macro_id: 5, macro_actions: macro.actions } })
    expect(notices()).toHaveLength(1)
  })
})

describe('failing', () => {
  it('gives the message and those behind it back to the draft, in order, and says whose they were', async () => {
    const asked = deferred(api.sendMessage)
    const quote = { uuid: 'q1' }
    const first = outbox.send(write('um', { replyTo: quote }))
    const second = outbox.send(write('dois'))
    await settle()
    asked[0].reject(refusal(400, 'Conversa encerrada'))
    await expect(first).resolves.toBe(false)
    await expect(second).resolves.toBe(false)
    expect(asked).toHaveLength(1)
    expect(bubbles('ana')).toEqual([])
    expect(conversationStore.getDraft('ana', 'reply').content).toBe('<p>um</p><p>dois</p>')
    expect(useMessageActionsStore().getReplyTo('ana')).toEqual(quote)
    expect(notices()).toMatchObject([{ variant: 'destructive' }])
    expect(notices()[0].description).toContain('Ana Lima')
    // A refusal is an answer: nothing to look up.
    expect(api.getConversationMessages).not.toHaveBeenCalled()
  })

  it('goes back into the composer still showing the conversation, before what was typed since', async () => {
    const asked = deferred(api.sendMessage)
    const scope = effectScope()
    const files = ref([])
    const composer = scope.run(() => useDraftManager(ref('ana'), ref('reply'), {
      mediaFiles: files, setMediaFiles: (list) => { files.value = list }
    }))
    await conversationStore.fetchAllDrafts()
    await vi.waitFor(() => expect(composer.isLoading.value).toBe(false))
    const sent = outbox.send(write('um'))
    composer.htmlContent.value = '<p>dois</p>'
    await settle()
    asked[0].reject(refusal(422))
    await expect(sent).resolves.toBe(false)
    expect(composer.htmlContent.value).toBe('<p>um</p><p>dois</p>')
    scope.stop()
  })

  it('counts a message as sent when only its answer got lost', async () => {
    api.sendMessage.mockRejectedValue(new Error('Network Error'))
    api.getConversationMessages.mockImplementation(async () => ({
      data: { data: { results: [{ uuid: 'm1', content: '<p>um</p>', meta: { echo_id: bubbles('ana')[0] } }] } }
    }))
    await expect(outbox.send(write('um'))).resolves.toBe(true)
    expect(bubbles('ana')).toEqual(['m1'])
    expect(notices()).toEqual([])
  })

  it('goes on without a file that failed to upload, unless a text was written for it', async () => {
    api.sendMessage.mockResolvedValue(stored('m1'))
    const failed = () => ({ file: new File(['x'], 'foto.png', { type: 'image/png' }), uploaded: Promise.resolve(null) })
    const record = { id: 10, uuid: 'doc', filename: 'a.pdf', content_type: 'application/pdf', size: 1, url: '/uploads/doc' }
    await expect(outbox.send(write('', { html: '', files: [failed(), { record }] }))).resolves.toBe(true)
    expect(api.sendMessage.mock.calls[0][1].attachments).toEqual([10])

    await expect(outbox.send(write('legenda', { files: [failed()] }))).resolves.toBe(false)
    expect(api.sendMessage).toHaveBeenCalledTimes(1)
    expect(conversationStore.getDraft('ana', 'reply').content).toBe('<p>legenda</p>')
  })

  it('keeps a file still uploading for the draft when an earlier message fails', async () => {
    const asked = deferred(api.sendMessage)
    let finishUpload
    outbox.send(write('um'))
    outbox.send(write('', {
      html: '',
      files: [{ file: new File(['x'], 'foto.png', { type: 'image/png' }), uploaded: new Promise((resolve) => { finishUpload = resolve }) }]
    }))
    await settle()
    asked[0].reject(refusal(400))
    await settle()
    expect(conversationStore.getDraft('ana', 'reply').meta.attachments).toBeUndefined()
    finishUpload({ id: 11, uuid: 'photo', filename: 'foto.png', content_type: 'image/png', size: 1, url: '/uploads/photo' })
    await settle()
    expect(conversationStore.getDraft('ana', 'reply').meta.attachments).toMatchObject([{ uuid: 'photo' }])
  })

  it('does not try outside the WhatsApp window without a linked device, and does with one', async () => {
    api.sendMessage.mockResolvedValue(stored('m1'))
    const closed = { ...leo, contact_last_inbound_at: '2020-01-01T00:00:00Z' }
    await expect(outbox.send(write('um', { conversation: closed }))).resolves.toBe(false)
    expect(api.sendMessage).not.toHaveBeenCalled()
    expect(notices()[0].description).toContain('conversation.whatsapp.error.windowClosed')

    linked.value = { ready: true }
    await expect(outbox.send(write('um', { conversation: closed }))).resolves.toBe(true)
  })
})

describe('voice messages', () => {
  const recording = new File(['x'], 'voz.ogg', { type: 'audio/ogg' })
  const message = { conversation: ana, type: 'reply', replyTo: null }

  it('sends the recording once it is up', async () => {
    api.uploadMedia.mockResolvedValue({ data: { data: { id: 12, uuid: 'voz', filename: 'voz.ogg', content_type: 'audio/ogg', size: 1, url: '/uploads/voz' } } })
    api.sendMessage.mockResolvedValue(stored('m1'))
    await expect(outbox.sendVoice(message, recording)).resolves.toBe(true)
    expect(api.sendMessage.mock.calls[0][1]).toMatchObject({ message: '', attachments: [12] })
  })

  it('offers to send again a recording that did not go up', async () => {
    api.uploadMedia.mockRejectedValueOnce(refusal(500))
    api.sendMessage.mockResolvedValue(stored('m1'))
    await outbox.sendVoice(message, recording)
    expect(api.sendMessage).not.toHaveBeenCalled()
    expect(bubbles('ana')).toEqual([])
    const [notice] = notices()
    expect(notice.description).toContain('conversation.voice.notSent')

    api.uploadMedia.mockResolvedValue({ data: { data: { id: 12, uuid: 'voz', filename: 'voz.ogg', content_type: 'audio/ogg', size: 1, url: '/uploads/voz' } } })
    notice.action.onClick()
    await vi.waitFor(() => expect(bubbles('ana')).toEqual(['m1']))
  })
})

describe('the composer', () => {
  it('is free for the next message while the last one is on its way', async () => {
    await nextTick()
    const asked = deferred(api.sendMessage)
    outbox.send(write('um'))
    conversationStore.setDraft('ana', 'reply', { content: '<p>dois</p>', meta: {} })
    await settle()
    asked[0].resolve(stored('m1'))
    await settle()
    // The next draft is already there: the sent one is not deleted over it.
    expect(api.deleteDraft).not.toHaveBeenCalled()
  })
})
