// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, ref } from 'vue'
import { useConversationStore } from '@main/stores/conversation'
import { draftOf, forgetSentDraft, joinDrafts, returnToDraft, useDraftManager } from './useDraftManager'

const { api } = vi.hoisted(() => ({ api: { saveDraft: vi.fn(), deleteDraft: vi.fn(), getAllDrafts: vi.fn() } }))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: { value: { params: {} } } }) }))
vi.mock('@main/stores/user', () => ({ useUserStore: () => ({ userID: 7, user: {}, can: () => true }) }))
vi.mock('@main/stores/notification', () => ({ useNotificationStore: () => ({}) }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ emit: vi.fn() }) }))
vi.mock('@main/websocket', () => ({
  subscribeToConversation: vi.fn(), sendTypingIndicator: vi.fn(), subscribeListReplace: vi.fn()
}))
vi.mock('@main/i18n', () => ({ getI18n: () => ({ global: { t: (key) => key } }) }))

const file = (uuid) => ({ id: 1, uuid, filename: `${uuid}.pdf`, size: 1, content_type: 'application/pdf', url: `/uploads/${uuid}` })
const action = (type, value) => ({ type, value: [value], display_value: [value] })
const settle = async () => {
  await nextTick()
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

let store
let scope
const uuid = ref(null)
const type = ref('reply')
const files = ref([])

const open = async (conversation) => {
  uuid.value = conversation
  scope = effectScope()
  const composer = scope.run(() =>
    useDraftManager(uuid, type, { mediaFiles: files, setMediaFiles: (list) => { files.value = list } })
  )
  await settle()
  return composer
}

beforeEach(async () => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  for (const call of Object.values(api)) call.mockResolvedValue({})
  store = useConversationStore()
  await store.fetchAllDrafts()
  type.value = 'reply'
  files.value = []
})

afterEach(() => {
  scope?.stop()
  scope = null
  vi.useRealTimers()
})

describe('joinDrafts', () => {
  it('puts the texts and files one after the other', () => {
    const first = draftOf({ html: '<p>um</p>', files: [file('a')] })
    const second = draftOf({ html: '<p>dois</p>', files: [file('b')] })
    const joined = joinDrafts(first, second)
    expect(joined.content).toBe('<p>um</p><p>dois</p>')
    expect(joined.meta.attachments.map((f) => f.uuid)).toEqual(['a', 'b'])
  })

  it('keeps the later of two actions of the same kind', () => {
    const first = draftOf({ macro: { id: 1, actions: [action('set_status', 'Open'), action('add_tags', 'x')] } })
    const second = draftOf({ macro: { id: 2, actions: [action('set_status', 'Resolved')] } })
    expect(joinDrafts(first, second).meta).toMatchObject({
      macro_id: 2,
      macro_actions: [action('set_status', 'Resolved'), action('add_tags', 'x')]
    })
  })

  it('leaves out an editor that is only an empty paragraph', () => {
    expect(joinDrafts(draftOf({ html: '<p></p>' }), draftOf({ html: '<p>dois</p>' })).content).toBe('<p>dois</p>')
    expect(joinDrafts(null, draftOf({ html: '<p>dois</p>' })).content).toBe('<p>dois</p>')
  })
})

describe('useDraftManager', () => {
  it('opens each conversation with its own text, files and macro, all at once', async () => {
    const macro = { id: 4, actions: [action('add_tags', 'x')] }
    store.setDraft('a', 'reply', draftOf({ html: '<p>de A</p>', files: [file('a')], macro }))
    store.setDraft('b', 'reply', draftOf({ html: '<p>de B</p>' }))
    const composer = await open('a')
    expect(composer.htmlContent.value).toBe('<p>de A</p>')
    expect(files.value.map((f) => f.uuid)).toEqual(['a'])
    expect(store.getMacro('reply')).toMatchObject(macro)

    uuid.value = 'b'
    await settle()
    expect(composer.htmlContent.value).toBe('<p>de B</p>')
    expect(files.value).toEqual([])
    expect(store.getMacro('reply')).toEqual({})
  })

  it('saves what was typed when the agent moves on, and when the composer closes', async () => {
    const composer = await open('a')
    composer.htmlContent.value = '<p>de A</p>'
    uuid.value = 'b'
    await settle()
    expect(store.getDraft('a', 'reply').content).toBe('<p>de A</p>')
    expect(api.saveDraft).toHaveBeenCalledWith('a', 'reply', expect.objectContaining({ content: '<p>de A</p>' }))

    composer.htmlContent.value = '<p>de B</p>'
    scope.stop()
    expect(store.getDraft('b', 'reply').content).toBe('<p>de B</p>')
  })

  it('keeps the text and the formatting apart per message type', async () => {
    const composer = await open('a')
    composer.htmlContent.value = '<p>resposta</p>'
    type.value = 'private_note'
    await settle()
    expect(composer.htmlContent.value).toBe('')
    composer.htmlContent.value = '<p>nota</p>'
    type.value = 'reply'
    await settle()
    expect(composer.htmlContent.value).toBe('<p>resposta</p>')
    expect(store.getDraft('a', 'private_note').content).toBe('<p>nota</p>')
  })

  it('says when the draft just switched to is open, so what is put in then stays', async () => {
    const composer = await open('a')
    composer.htmlContent.value = '<p>nota</p>'
    type.value = 'private_note'
    await composer.draftOpened()
    composer.htmlContent.value = '<p>da IA</p>'
    await settle()
    expect(composer.htmlContent.value).toBe('<p>da IA</p>')
    expect(store.getDraft('a', 'reply').content).toBe('<p>nota</p>')
  })

  it('empties the composer for the next message and leaves the server its copy until it is sent', async () => {
    store.setDraft('a', 'reply', draftOf({ html: '<p>um</p>', files: [file('a')] }))
    const composer = await open('a')
    composer.takeDraft()
    expect(composer.htmlContent.value).toBe('')
    expect(files.value).toEqual([])
    expect(store.getDraft('a', 'reply')).toBeUndefined()
    await settle()
    expect(api.deleteDraft).not.toHaveBeenCalled()

    forgetSentDraft('a', 'reply')
    await settle()
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith('a', 'reply')
  })

  it('does not delete a draft that took the place of the sent one', async () => {
    await open('a')
    store.setDraft('a', 'reply', draftOf({ html: '<p>dois</p>' }))
    forgetSentDraft('a', 'reply')
    await settle()
    expect(api.deleteDraft).not.toHaveBeenCalled()
  })

  it('writes to the server in order, so a late save cannot bring back a deleted draft', async () => {
    let finishSave
    api.saveDraft.mockImplementationOnce(() => new Promise((resolve) => { finishSave = resolve }))
    returnToDraft('z', 'reply', draftOf({ html: '<p>um</p>' }))
    await settle()
    store.removeDraft('z', 'reply')
    forgetSentDraft('z', 'reply')
    await settle()
    expect(api.deleteDraft).not.toHaveBeenCalled()
    finishSave({})
    await settle()
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith('z', 'reply')
  })
})

describe('returnToDraft', () => {
  it('goes into the composer when it shows the conversation, before or after what is there', async () => {
    const composer = await open('a')
    composer.htmlContent.value = '<p>dois</p>'
    expect(returnToDraft('a', 'reply', draftOf({ html: '<p>um</p>' }))).toBe(true)
    expect(composer.htmlContent.value).toBe('<p>um</p><p>dois</p>')
    expect(returnToDraft('a', 'reply', draftOf({ files: [file('x')] }), { after: true })).toBe(true)
    expect(composer.htmlContent.value).toBe('<p>um</p><p>dois</p>')
    expect(files.value.map((f) => f.uuid)).toEqual(['x'])
  })

  it('goes under it otherwise, for another conversation or message type', async () => {
    await open('a')
    store.setDraft('b', 'reply', draftOf({ html: '<p>dois</p>' }))
    expect(returnToDraft('b', 'reply', draftOf({ html: '<p>um</p>' }))).toBe(false)
    expect(store.getDraft('b', 'reply').content).toBe('<p>um</p><p>dois</p>')
    expect(returnToDraft('a', 'private_note', draftOf({ html: '<p>nota</p>' }))).toBe(false)
    expect(store.getDraft('a', 'private_note').content).toBe('<p>nota</p>')
  })
})
