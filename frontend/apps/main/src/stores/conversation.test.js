// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { computed, createApp, h, nextTick, ref } from 'vue'
import { useConversationRead } from '@main/composables/useConversationRead'
import { useConversationStore } from './conversation'
import { useUsersStore } from '@main/stores/users'
import { useNotificationStore } from '@main/stores/notification'
import { WebSocketClient } from '@main/websocket'

const { api, me, route } = vi.hoisted(() => ({ me: { userID: 7, user: {}, teams: [], can: () => true }, route: { value: { params: { uuid: 'conversation-a' } } }, api: {
  getConversationMessage: vi.fn(), getConversationMessages: vi.fn(), updateAssigneeLastSeen: vi.fn(),
  markConversationAsUnread: vi.fn(), getConversation: vi.fn(), getAllConversations: vi.fn(), getUsersCompact: vi.fn(),
  getViewConversations: vi.fn(), getAssignedConversations: vi.fn(),
  getConversationMarks: vi.fn(), markConversation: vi.fn(), blockContact: vi.fn(),
  updateConversationStatus: vi.fn(), updateConversationPriority: vi.fn(), updateAssignee: vi.fn(), removeAssignee: vi.fn(), getSidebarCounts: vi.fn(), deleteMessage: vi.fn()
} }))
vi.mock('@main/api', () => ({ default: api }))
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: route }) }))
vi.mock('@main/stores/user', () => ({ useUserStore: () => me }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ emit: vi.fn() }) }))
vi.mock('@main/websocket', async importOriginal => ({
  ...await importOriginal(),
  subscribeToConversation: vi.fn(),
  sendTypingIndicator: vi.fn(),
  subscribeListReplace: vi.fn()
}))
vi.mock('@main/i18n', () => ({ getI18n: () => ({ global: { t: key => key } }) }))
vi.mock('@shared-ui/utils/http.js', () => ({ handleHTTPError: error => error }))

const oldMessage = { id: 1, uuid: 'old-message', created_at: '2026-01-01T00:00:00Z', type: 'incoming' }
const reply = { id: 2, uuid: 'new-reply', created_at: '2026-01-01T00:00:01Z', type: 'incoming', conversation_uuid: 'conversation-a' }
const activity = { id: 3, uuid: 'activity', created_at: '2026-01-01T00:00:02Z', type: 'activity', conversation_uuid: 'conversation-a' }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  api.getConversationMessage.mockReset()
  api.getConversationMessages.mockReset()
  route.value = { params: { uuid: 'conversation-a' } }
  api.getSidebarCounts.mockResolvedValue({ data: { data: {} } })
  api.getConversationMarks.mockResolvedValue({ data: { data: [] } })
})

const setup = () => {
  const store = useConversationStore()
  store.conversation.data = { uuid: 'conversation-a' }
  store.messages.data.addMessages('conversation-a', [oldMessage], 1, 1)
  store.conversations.data = [{ uuid: 'conversation-a', unread_message_count: 2, last_message_at: reply.created_at }]
  return store
}

describe('message recovery after reconnect', () => {
  beforeEach(() => vi.useFakeTimers())

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  const openSocket = (reconnect = true) => {
    const client = new WebSocketClient()
    client.socket = {}
    client.reconnectAttempts = reconnect ? 1 : 0
    vi.spyOn(client, 'setupPing').mockImplementation(() => {})
    vi.spyOn(client, 'flushMessageQueue').mockImplementation(() => {})
    vi.spyOn(client, 'subscribeListReplace').mockImplementation(() => {})
    vi.spyOn(client, 'subscribeToConversation').mockImplementation(() => {})
    client.handleOpen({ target: client.socket })
    return client
  }

  it('refreshes the open conversation and refetches other cached conversations when opened', async () => {
    const store = setup()
    store.messages.data.addMessages('conversation-b', [{ ...oldMessage, uuid: 'b-old' }], 1, 1)
    store.conversation.data = { uuid: 'conversation-b' }
    route.value.params.uuid = 'conversation-b'
    const missedReply = { ...reply, uuid: 'b-missed', conversation_uuid: 'conversation-b' }
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [missedReply], page: 1, total_pages: 1 } } })
    const client = openSocket()
    await vi.advanceTimersByTimeAsync(0)

    expect(client.subscribeToConversation).toHaveBeenCalledWith('conversation-b')
    expect(store.conversationMessages.map(message => message.uuid)).toEqual(['b-missed'])
    expect(store.messages.data.getLastFetchedPage('conversation-a')).toBe(0)

    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage, reply], page: 1, total_pages: 1 } } })
    store.conversation.data = { uuid: 'conversation-a' }
    await store.fetchMessages('conversation-a')
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
  })

  it('resets pagination when more than one page arrived during the outage', async () => {
    const store = setup()
    store.messages.data.addMessages('conversation-a', [{ ...oldMessage, uuid: 'older-message' }], 2, 2)
    const missed = Array.from({ length: 45 }, (_, i) => ({ ...reply, id: i + 10, uuid: `missed-${i}` }))
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: missed.slice(15), page: 1, total_pages: 3 } } })
      .mockResolvedValueOnce({ data: { data: { results: [oldMessage, ...missed.slice(0, 15)], page: 2, total_pages: 3 } } })

    await store.refreshMessagesAfterReconnect()
    expect(store.messages.data.getLastFetchedPage('conversation-a')).toBe(1)
    expect(store.currentConversationHasMoreMessages).toBe(true)
    await store.fetchNextMessages()
    expect(api.getConversationMessages).toHaveBeenLastCalledWith('conversation-a', { page: 2, page_size: 30 })
    expect(store.conversationMessages).toHaveLength(46)
  })

  it('ignores a page response started before reconnection', async () => {
    const store = setup()
    store.messages.data.purgeConversation('conversation-a')
    const { promise, resolve } = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(promise)
      .mockResolvedValueOnce({ data: { data: { results: [reply], page: 1, total_pages: 2 } } })
    const pending = store.fetchMessages('conversation-a')
    await store.refreshMessagesAfterReconnect()
    resolve({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await pending

    expect(store.conversationMessages.map(message => message.uuid)).toEqual([reply.uuid])
    expect(store.currentConversationHasMoreMessages).toBe(true)
  })

  it('keeps the initial connection from clearing messages', async () => {
    const store = setup()
    openSocket(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(api.getConversationMessages).not.toHaveBeenCalled()
    expect(store.conversationMessages).toEqual([oldMessage])
  })

  it('invalidates histories without fetching when no conversation is open', async () => {
    const store = setup()
    store.conversation.data = null
    route.value.params = {}
    await store.refreshMessagesAfterReconnect()
    expect(api.getConversationMessages).not.toHaveBeenCalled()
    expect(store.messages.data.getLastFetchedPage('conversation-a')).toBe(0)
    expect(store.messages.data.getAllPagesMessages('conversation-a')).toEqual([oldMessage])
  })

  it('retains visible history after a failed refresh and retries page one when loading more', async () => {
    const store = setup()
    api.getConversationMessages.mockRejectedValueOnce(new Error('Disconnected'))
      .mockResolvedValueOnce({ data: { data: { results: [oldMessage, reply], page: 1, total_pages: 1 } } })
    await store.refreshMessagesAfterReconnect()
    expect(store.conversationMessages).toEqual([oldMessage])
    expect(store.currentConversationHasMoreMessages).toBe(true)

    await store.fetchNextMessages()
    expect(api.getConversationMessages).toHaveBeenLastCalledWith('conversation-a', { page: 1, page_size: 30 })
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
  })

  it('refreshes the navigation target while its metadata is still loading', async () => {
    const store = setup()
    route.value.params.uuid = 'conversation-b'
    const metadata = Promise.withResolvers()
    const oldPage = Promise.withResolvers()
    const message = { ...reply, uuid: 'b-missed', conversation_uuid: 'conversation-b' }
    api.getConversation.mockReturnValueOnce(metadata.promise)
    api.getConversationMessages.mockReturnValueOnce(oldPage.promise)
      .mockResolvedValueOnce({ data: { data: { results: [message], page: 1, total_pages: 1 } } })
    const pendingMetadata = store.fetchConversation('conversation-b')
    const pendingMessages = store.fetchMessages('conversation-b')

    await store.refreshMessagesAfterReconnect()
    metadata.resolve({ data: { data: { uuid: 'conversation-b' } } })
    oldPage.resolve({ data: { data: { results: [], page: 1, total_pages: 1 } } })
    await Promise.all([pendingMetadata, pendingMessages])
    expect(store.conversation.data.uuid).toBe('conversation-b')
    expect(store.conversationMessages.map(message => message.uuid)).toEqual(['b-missed'])
    expect(api.getConversationMessages).toHaveBeenLastCalledWith('conversation-b', { page: 1, page_size: 30 })
  })

  it('keeps the recovery request loading when a discarded request finishes', async () => {
    const store = setup()
    store.messages.data.purgeConversation('conversation-a')
    const oldPage = Promise.withResolvers()
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(oldPage.promise).mockReturnValueOnce(freshPage.promise)
    const pending = store.fetchMessages('conversation-a')
    await vi.advanceTimersByTimeAsync(350)
    expect(store.messages.loading).toBe(true)

    const recovery = store.refreshMessagesAfterReconnect()
    await vi.advanceTimersByTimeAsync(350)
    oldPage.resolve({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await pending
    await vi.advanceTimersByTimeAsync(600)
    expect(store.messages.fetching).toBe(true)
    expect(store.messages.loading).toBe(true)

    freshPage.resolve({ data: { data: { results: [reply], page: 1, total_pages: 1 } } })
    await recovery
    await vi.advanceTimersByTimeAsync(600)
    expect(store.messages.fetching).toBe(false)
    expect(store.messages.loading).toBe(false)
  })

  it('cancels pending loading timers when reconnecting without an open conversation', async () => {
    const store = setup()
    store.messages.data.purgeConversation('conversation-a')
    const oldPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(oldPage.promise)
    const pending = store.fetchMessages('conversation-a')
    store.conversation.data = null
    route.value.params = {}
    await store.refreshMessagesAfterReconnect()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(store.messages.loading).toBe(false)
    expect(store.messages.fetching).toBe(false)
    oldPage.resolve({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await pending
    expect(store.messages.fetching).toBe(false)
  })

  it('retains live messages arriving while invalidated history reloads', async () => {
    const store = setup()
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
    const recovery = store.refreshMessagesAfterReconnect()
    await vi.advanceTimersByTimeAsync(350)
    expect(store.messages.loading).toBe(false)
    store.messages.data.addMessage('conversation-a', reply)
    freshPage.resolve({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await recovery
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
  })

  it('recovers an abandoned reply after history refresh fails', async () => {
    const store = setup()
    const original = Promise.withResolvers()
    const replacement = Promise.withResolvers()
    api.getConversationMessage.mockReturnValueOnce(original.promise).mockReturnValueOnce(replacement.promise)
    const pending = store.updateConversationMessage(reply)
    api.getConversationMessages.mockRejectedValueOnce(new Error('Disconnected'))

    const recovery = store.refreshMessagesAfterReconnect()
    await vi.advanceTimersByTimeAsync(0)
    original.resolve({ data: { data: { ...reply, content: 'Stale reply' } } })
    await pending
    expect(store.hasPendingMessages).toBe(true)
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid])
    expect(api.getConversationMessage).toHaveBeenCalledTimes(2)

    replacement.resolve({ data: { data: { ...reply, content: 'Fresh reply' } } })
    await recovery
    expect(store.conversationMessages.find(message => message.uuid === reply.uuid).content).toBe('Fresh reply')
    expect(store.hasPendingMessages).toBe(false)
  })

  it('keeps a later activity unread until the abandoned reply is recovered', async () => {
    const store = setup()
    const original = Promise.withResolvers()
    const replacement = Promise.withResolvers()
    api.getConversationMessage.mockReturnValueOnce(original.promise).mockReturnValueOnce(replacement.promise)
    const pending = store.updateConversationMessage(reply)
    await store.updateConversationMessage(activity)
    api.getConversationMessages.mockRejectedValueOnce(new Error('Disconnected'))
    const acknowledge = vi.fn().mockResolvedValue()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    vi.stubGlobal('IntersectionObserver', class {
      observe () {}
      disconnect () {}
    })
    const app = createApp({
      setup () {
        const root = ref(document.createElement('div'))
        const marker = ref(document.createElement('div'))
        root.value.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 })
        marker.value.getBoundingClientRect = () => ({ top: 489, bottom: 490, height: 1 })
        useConversationRead({
          root, marker,
          conversationUUID: computed(() => store.current?.uuid),
          message: computed(() => store.conversationMessages.findLast(message => message.id > 0)),
          loading: computed(() => store.messages.loading || store.messages.fetching || store.messages.fetchingLatest || store.hasPendingMessages),
          acknowledge
        })
        return () => h('div')
      }
    })
    const host = document.createElement('div')
    app.mount(host)
    try {
      const recovery = store.refreshMessagesAfterReconnect()
      await vi.advanceTimersByTimeAsync(0)
      original.resolve({ data: { data: reply } })
      await pending
      await nextTick()
      expect(store.conversationMessages.some(message => message.uuid === reply.uuid)).toBe(false)
      expect(acknowledge).not.toHaveBeenCalled()

      replacement.resolve({ data: { data: reply } })
      await recovery
      await nextTick()
      expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid, activity.uuid])
      expect(acknowledge).toHaveBeenCalledExactlyOnceWith('conversation-a', activity.uuid)
    } finally {
      app.unmount()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  })

  it.each([
    ['before', false], ['before', true], ['after', true]
  ])('keeps a pending reply confirmed %s recovery (reply in fetched page: %s)', async (confirmation, inPage) => {
    const store = setup()
    const pendingUUID = store.addPendingMessage('conversation-a', '<p>My reply</p>', false /* isPrivate */, { id: 7 })
    const freshPage = Promise.withResolvers()
    const sent = { ...reply, uuid: 'sent-reply', status: 'sent', type: 'outgoing', sender_type: 'agent', sender_id: 7, echo_id: pendingUUID }
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
    const recovery = store.refreshMessagesAfterReconnect()
    if (confirmation === 'before') await store.updateConversationMessage(sent)
    freshPage.resolve({ data: { data: { results: inPage ? [oldMessage, sent] : [oldMessage], page: 1, total_pages: 1 } } })
    await recovery
    if (confirmation === 'after') await store.updateConversationMessage(sent)

    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, sent.uuid])
    if (inPage) expect(store.conversationMessages.find(message => message.uuid === sent.uuid).status).toBe('sent')
    expect(api.getConversationMessage).not.toHaveBeenCalled()
  })

  it('keeps an unconfirmed pending reply visible after recovery', async () => {
    const store = setup()
    const pendingUUID = store.addPendingMessage('conversation-a', '<p>My reply</p>', false /* isPrivate */, { id: 7 })
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await store.refreshMessagesAfterReconnect()
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, pendingUUID])
  })

  it('keeps a deleted private note deleted when an older recovery response arrives', async () => {
    const store = setup()
    const note = { ...reply, uuid: 'private-note', private: true, type: 'outgoing', content: 'Original note', text_content: 'Original note' }
    const oldHistory = [oldMessage, { ...note }]
    store.messages.data.addMessage('conversation-a', note)
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
    api.deleteMessage.mockResolvedValueOnce({ data: { data: { content: 'This note was deleted' } } })
    const recovery = store.refreshMessagesAfterReconnect()
    await store.deleteMessage('conversation-a', note.uuid)
    freshPage.resolve({ data: { data: { results: oldHistory, page: 1, total_pages: 1 } } })
    await recovery
    const messages = store.conversationMessages.filter(message => message.uuid === note.uuid)
    expect(messages).toHaveLength(1)
    expect(messages[0].content).toBe('This note was deleted')
    expect(messages[0].meta.deleted_at).toBeTruthy()
  })

  it.each([
    ['success', 'before'],
    ['success', 'after'], ['empty', 'after'], ['failure', 'after']
  ])('ignores a single message request completing with %s %s recovery finishes', async (outcome, timing) => {
    const store = setup()
    const singleMessage = Promise.withResolvers()
    api.getConversationMessage.mockReturnValueOnce(singleMessage.promise)
    const pending = store.updateConversationMessage(reply)
    const recoveryPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(recoveryPage.promise)
    const recovery = store.refreshMessagesAfterReconnect()
    const finishRecovery = async () => {
      recoveryPage.resolve({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
      await recovery
    }
    if (timing === 'after') await finishRecovery()

    if (outcome === 'failure') singleMessage.reject(new Error('Disconnected'))
    else singleMessage.resolve({ data: { data: outcome === 'success' ? reply : null } })
    await pending

    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid])
    expect(store.hasPendingMessages).toBe(timing === 'before')
    expect(api.getConversationMessages).toHaveBeenCalledTimes(1)
    if (timing === 'before') await finishRecovery()
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid])
    expect(store.hasPendingMessages).toBe(false)
  })

  it('keeps a newer single message request pending when an older request finishes', async () => {
    const store = setup()
    const oldRequest = Promise.withResolvers()
    const newRequest = Promise.withResolvers()
    api.getConversationMessage.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise)
    const oldPending = store.updateConversationMessage(reply)
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await store.refreshMessagesAfterReconnect()
    const newPending = store.updateConversationMessage(reply)

    oldRequest.resolve({ data: { data: reply } })
    await oldPending
    expect(store.hasPendingMessages).toBe(true)
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid])

    newRequest.resolve({ data: { data: reply } })
    await newPending
    expect(store.hasPendingMessages).toBe(false)
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
  })

  it('keeps send status updates received while history is refreshing', async () => {
    const store = setup()
    const sent = { ...reply, uuid: 'sent-reply', type: 'outgoing', sender_type: 'agent', status: 'pending' }
    const oldHistory = [oldMessage, { ...sent }]
    store.messages.data.addMessage('conversation-a', sent)
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
    const recovery = store.refreshMessagesAfterReconnect()
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-a', uuid: sent.uuid, status: 'sent' })
    freshPage.resolve({ data: { data: { results: oldHistory, page: 1, total_pages: 1 } } })
    await recovery
    expect(store.conversationMessages.find(message => message.uuid === sent.uuid).status).toBe('sent')
  })

  it('combines fresh server fields with live patches during recovery', async () => {
    const store = setup()
    const csat = { ...reply, uuid: 'csat', status: 'pending', meta: { is_csat: true } }
    store.messages.data.addMessage('conversation-a', csat)
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
    const recovery = store.refreshMessagesAfterReconnect()
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-a', uuid: csat.uuid, meta: { is_csat: true, rating: 0 } })
    store.messages.data.updateMessageField('conversation-a', csat.uuid, 'content', '')
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-a', uuid: csat.uuid, private: false })
    freshPage.resolve({ data: { data: { results: [oldMessage, { ...csat, status: 'sent', content: 'Stale content', meta: { is_csat: true }, private: true }], page: 1, total_pages: 1 } } })
    await recovery
    const messages = store.conversationMessages.filter(message => message.uuid === csat.uuid)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ status: 'sent', content: '', private: false, meta: { is_csat: true, rating: 0 } })
  })

  it('retains live patches for messages returned on a later page', async () => {
    const store = setup()
    const csat = { ...oldMessage, uuid: 'older-csat', status: 'pending', meta: { is_csat: true } }
    store.messages.data.addMessages('conversation-a', [csat], 2, 2)
    const freshPage = Promise.withResolvers()
    api.getConversationMessages.mockReturnValueOnce(freshPage.promise)
      .mockResolvedValueOnce({ data: { data: { results: [{ ...csat, status: 'sent', meta: { is_csat: true } }], page: 2, total_pages: 2 } } })
    const recovery = store.refreshMessagesAfterReconnect()
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-a', uuid: csat.uuid, meta: { is_csat: true, rating: 5 } })
    freshPage.resolve({ data: { data: { results: [reply], page: 1, total_pages: 2 } } })
    await recovery
    expect(store.conversationMessages.find(message => message.uuid === csat.uuid).meta.rating).toBe(5)
    await store.fetchNextMessages()
    const messages = store.conversationMessages.filter(message => message.uuid === csat.uuid)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ status: 'sent', meta: { rating: 5 } })
  })
})

describe('the open conversation', () => {
  it('is the one on screen, not the last one that was left', () => {
    const store = setup()
    expect(store.isConversationOpen).toBe(true)

    setActivePinia(createPinia())
    route.value = { params: {} }
    expect(setup().isConversationOpen).toBe(false)
  })
})

describe('sidebar count refreshes', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('reuses counts across navigation for two minutes', async () => {
    const store = setup()
    await store.fetchSidebarCounts()
    vi.advanceTimersByTime(119_999)
    await store.fetchSidebarCounts()
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    await store.fetchSidebarCounts()
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(2)
  })

  it('coalesces navigation requests while a count request is running', async () => {
    const store = setup()
    let finish
    api.getSidebarCounts.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const first = store.fetchSidebarCounts()
    const second = store.fetchSidebarCounts()
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
    finish({ data: { data: { assigned: 3 } } })
    await Promise.all([first, second])
    expect(store.sidebarCounts.assigned).toBe(3)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
  })

  it('refreshes after a mutation even when an earlier count request is running', async () => {
    const store = setup()
    store.conversation.data.status = 'Open'
    let finish
    api.getSidebarCounts.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ data: { data: { assigned: 2 } } })
    api.updateConversationStatus.mockResolvedValueOnce()
    const pending = store.fetchSidebarCounts()
    await store.updateStatus('conversation-a', 'Resolved')
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
    finish({ data: { data: { assigned: 3 } } })
    await pending
    await Promise.resolve()
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(2)
    expect(store.sidebarCounts.assigned).toBe(2)
  })

  it('does not fetch counts for unrelated websocket bursts', () => {
    const store = setup()
    const client = new WebSocketClient()
    client.socket = {}
    vi.spyOn(store, 'handleConvPush').mockImplementation(() => {})
    vi.spyOn(store, 'mergeConversationUpdate').mockImplementation(() => {})
    vi.spyOn(useNotificationStore(), 'addNotification').mockImplementation(() => {})
    for (let n = 0; n < 100; n++) {
      for (const type of ['new_conversation', 'conversation_update', 'new_notification']) {
        client.handleMessage({ target: client.socket, data: JSON.stringify({
          type, data: { uuid: 'conversation-a', status: 'Open', notification_type: 'new_reply' }
        }) })
      }
    }
    expect(api.getSidebarCounts).not.toHaveBeenCalled()
  })

  it.each(['assignment', 'mention'])('refreshes real counts immediately for %s notifications', async notificationType => {
    const store = setup()
    store.sidebarCounts.assigned = 8
    store.sidebarCounts.mentioned = 5
    api.getSidebarCounts.mockResolvedValueOnce({ data: { data: { assigned: 2, mentioned: 1 } } })
    const client = new WebSocketClient()
    client.socket = {}
    client.handleMessage({ target: client.socket, data: JSON.stringify({
      type: 'new_notification', data: { notification_type: notificationType, is_read: false }
    }) })

    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
    expect(useNotificationStore().unreadCount).toBe(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(store.sidebarCounts.assigned).toBe(2)
    expect(store.sidebarCounts.mentioned).toBe(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
  })

  it('combines assignment and mention bursts and fetches final counts after ten seconds', async () => {
    const store = setup()
    api.getSidebarCounts.mockResolvedValueOnce({ data: { data: { assigned: 1, mentioned: 0 } } })
      .mockResolvedValueOnce({ data: { data: { assigned: 77, mentioned: 12 } } })
    const client = new WebSocketClient()
    client.socket = {}
    for (let n = 0; n < 100; n++) {
      client.handleMessage({ target: client.socket, data: JSON.stringify({
        type: 'new_notification', data: { notification_type: n % 2 ? 'mention' : 'assignment', is_read: false }
      }) })
    }

    expect(useNotificationStore().unreadCount).toBe(100)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(1)
    expect(store.sidebarCounts.assigned).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(2)
    expect(store.sidebarCounts.assigned).toBe(77)
    expect(store.sidebarCounts.mentioned).toBe(12)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(2)
  })

  it('limits continuous assignment events to one count refresh every ten seconds', async () => {
    setup()
    const starts = []
    const initialTime = Date.now()
    api.getSidebarCounts.mockImplementation(() => {
      starts.push(Date.now() - initialTime)
      return Promise.resolve({ data: { data: {} } })
    })
    const client = new WebSocketClient()
    client.socket = {}
    for (let n = 0; n < 35; n++) {
      client.handleMessage({ target: client.socket, data: JSON.stringify({
        type: 'new_notification', data: { notification_type: 'assignment', is_read: false }
      }) })
      await vi.advanceTimersByTimeAsync(1_000)
    }

    expect(starts).toEqual([0, 10_000, 20_000, 30_000])
    await vi.advanceTimersByTimeAsync(5_000)
    expect(starts).toEqual([0, 10_000, 20_000, 30_000, 40_000])
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.getSidebarCounts).toHaveBeenCalledTimes(5)
  })
})

describe('conversation assignees', () => {
  const agent = { id: 2194, first_name: 'Agent', last_name: 'One', avatar_url: '/avatar.png', type: 'agent', availability_status: 'online' }

  it('loads list assignees and preserves selected agent labels without an id lookup', async () => {
    const store = useConversationStore()
    const users = useUsersStore()
    api.getAllConversations.mockResolvedValueOnce({ data: { data: {
      results: [{ uuid: 'conversation-a', assigned_user_id: agent.id, assignee: agent }],
      page: 1, total_pages: 1, total: 1
    } } })

    await store.fetchConversationsList(false, 'all')
    await users.ensureUserIDs([agent.id])

    expect(store.conversations.data).toHaveLength(1)
    expect(users.options).toContainEqual(expect.objectContaining({ value: '2194', label: 'Agent One', avatar_url: '/avatar.png' }))
    expect(api.getUsersCompact).not.toHaveBeenCalled()
  })

  it('loads the assignee when opening a conversation directly', async () => {
    const store = useConversationStore()
    const users = useUsersStore()
    api.getConversation.mockResolvedValueOnce({ data: { data: { uuid: 'conversation-a', assigned_user_id: agent.id, assignee: agent } } })

    await store.fetchConversation('conversation-a')
    await users.ensureUserIDs([agent.id])

    expect(users.users).toEqual([agent])
    expect(api.getUsersCompact).not.toHaveBeenCalled()
  })

  it.each(['new_conversation', 'new_message'])('uses assignee details from %s events without an id lookup', async type => {
    const store = setup()
    const users = useUsersStore()
    const client = new WebSocketClient()
    client.socket = {}
    vi.spyOn(store, 'updateConversationMessage').mockResolvedValue()
    const payload = { uuid: 'conversation-a', assigned_user_id: agent.id, assignee: agent }

    client.handleMessage({ target: client.socket, data: JSON.stringify({
      type, data: type === 'new_message' ? { ...reply, conversation: payload } : payload
    }) })
    await users.ensureUserIDs([agent.id])

    expect(users.users).toEqual([agent])
    expect(store.conversations.data[0].assigned_user_id).toBe(agent.id)
    expect(api.getUsersCompact).not.toHaveBeenCalled()
  })

  it.each([
    ['conversations:read_assigned', {}, false],
    ['conversations:read_assigned', { assigned_user_id: 7 }, true],
    ['conversations:read_assigned', { assigned_user_id: 8, assigned_team_id: 3 }, false],
    ['conversations:read_unassigned', {}, true],
    ['conversations:read_unassigned', { assigned_team_id: 3 }, false],
    ['conversations:read_team_inbox', { assigned_team_id: 3 }, true],
    ['conversations:read_team_inbox', { assigned_team_id: 3, assigned_user_id: 8 }, false],
    ['conversations:read_team_all', { assigned_team_id: 3, assigned_user_id: 8 }, true],
    ['conversations:read_team_all', { assigned_team_id: 4, assigned_user_id: 8 }, false],
    ['conversations:read_all', { assigned_team_id: 4, assigned_user_id: 8 }, true]
  ])('with only %s, a conversation given to %o is in the list of all: %s', (permission, assignment, stays) => {
    const before = { ...me }
    Object.assign(me, { teams: [{ id: 3 }], can: (asked) => asked === permission })
    try {
      const store = setup()
      store.setListStatus('', false)
      store.conversations.listType = 'all'
      store.conversations.total = 1
      store.conversations.data = [{ uuid: 'conversation-b', assigned_user_id: 7, assigned_team_id: 3 }]
      const listed = store.conversationsList.length
      store.handleConvPush({ uuid: 'conversation-b', assigned_user_id: null, assigned_team_id: null, ...assignment })
      expect(store.conversationsList).toHaveLength(stays ? 1 : 0)
      expect(store.conversations.total).toBe(1 + (stays ? 1 : 0) - listed)
    } finally {
      Object.assign(me, before)
    }
  })

  it('handles unassignment without adding an empty agent or changing another agent', () => {
    const store = setup()
    const users = useUsersStore()
    store.handleConvPush({ uuid: 'conversation-a', assigned_user_id: agent.id, assignee: { ...agent } })
    store.handleConvPush({ uuid: 'conversation-a', assigned_user_id: null, assignee: null })

    expect(store.conversations.data[0].assigned_user_id).toBeNull()
    expect(users.users).toEqual([agent])
    expect(api.getUsersCompact).not.toHaveBeenCalled()
  })
})

describe('conversation changes during navigation', () => {
  it('keeps a successful status change on its original conversation', async () => {
    const store = setup()
    const notifications = useNotificationStore()
    const markRead = vi.spyOn(notifications, 'markAssignmentAsReadForConversation')
    store.conversation.data.status = 'Open'
    let finish
    api.updateConversationStatus.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))

    const pending = store.updateStatus('conversation-a', 'Resolved')
    expect(store.conversation.data.status).toBe('Resolved')
    store.conversation.data = { uuid: 'conversation-b', status: 'Open' }
    finish()
    await pending

    expect(api.updateConversationStatus).toHaveBeenCalledExactlyOnceWith('conversation-a', { status: 'Resolved' })
    expect(store.conversation.data).toEqual({ uuid: 'conversation-b', status: 'Open' })
    expect(markRead).toHaveBeenCalledExactlyOnceWith('conversation-a')
  })

  it('keeps the next conversation unchanged when an earlier status request fails', async () => {
    const store = setup()
    const markRead = vi.spyOn(useNotificationStore(), 'markAssignmentAsReadForConversation')
    store.conversation.data.status = 'Open'
    let fail
    api.updateConversationStatus.mockImplementationOnce(() => new Promise((resolve, reject) => { fail = reject }))

    const pending = store.updateStatus('conversation-a', 'Resolved')
    store.conversation.data = { uuid: 'conversation-b', status: 'Snoozed' }
    fail(new Error('offline'))
    await pending

    expect(store.conversation.data).toEqual({ uuid: 'conversation-b', status: 'Snoozed' })
    expect(markRead).not.toHaveBeenCalled()
  })

  it('restores the previous status after a failure while the conversation stays open', async () => {
    const store = setup()
    store.conversation.data.status = 'Open'
    api.updateConversationStatus.mockRejectedValueOnce(new Error('offline'))

    await store.updateStatus('conversation-a', 'Resolved')

    expect(store.conversation.data.status).toBe('Open')
  })

  it('uses the requested conversation when another conversation is already open', async () => {
    const store = setup()
    store.conversation.data = { uuid: 'conversation-b', status: 'Open' }
    api.updateConversationStatus.mockResolvedValueOnce()

    await store.updateStatus('conversation-a', 'Resolved')

    expect(api.updateConversationStatus).toHaveBeenCalledExactlyOnceWith('conversation-a', { status: 'Resolved' })
    expect(store.conversation.data).toEqual({ uuid: 'conversation-b', status: 'Open' })
  })

  it.each(['user', 'team'])('keeps a pending %s assignment on its original conversation', async type => {
    const store = setup()
    store.conversation.data = { uuid: 'conversation-a', assigned_user_id: 7, assigned_team_id: 3 }
    const original = store.conversation.data
    let finish
    api.updateAssignee.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))

    const pending = store.updateAssignee(type, { assignee_id: 12 })
    store.conversation.data = { uuid: 'conversation-b', assigned_user_id: 8, assigned_team_id: 4 }
    finish()
    await pending

    expect(api.updateAssignee).toHaveBeenCalledExactlyOnceWith('conversation-a', type, { assignee_id: 12 })
    expect(original[`assigned_${type}_id`]).toBe(12)
    if (type === 'team') expect(original.assigned_user_id).toBeNull()
    expect(store.conversation.data).toEqual({ uuid: 'conversation-b', assigned_user_id: 8, assigned_team_id: 4 })
  })

  it.each(['user', 'team'])('keeps a pending %s removal on its original conversation', async type => {
    const store = setup()
    store.conversation.data = { uuid: 'conversation-a', assigned_user_id: 7, assigned_team_id: 3 }
    const original = store.conversation.data
    let finish
    api.removeAssignee.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))

    const pending = store.removeAssignee(type)
    store.conversation.data = { uuid: 'conversation-b', assigned_user_id: 8, assigned_team_id: 4 }
    finish()
    await pending

    expect(api.removeAssignee).toHaveBeenCalledExactlyOnceWith('conversation-a', type)
    expect(original[`assigned_${type}_id`]).toBeNull()
    expect(store.conversation.data).toEqual({ uuid: 'conversation-b', assigned_user_id: 8, assigned_team_id: 4 })
  })

  it('shows a new assignee and priority at once and takes back what the server refuses', async () => {
    const store = setup()
    const before = { assigned_user_id: 7, assigned_team_id: 3, priority: 'Low', priority_id: 1 }
    store.conversation.data = { uuid: 'conversation-a', ...before }
    for (const call of [api.updateAssignee, api.removeAssignee, api.updateConversationPriority]) {
      call.mockRejectedValueOnce(new Error('sem permissão'))
    }

    const team = store.updateAssignee('team', { assignee_id: 12 })
    expect(store.conversation.data).toMatchObject({ assigned_team_id: 12, assigned_user_id: null })
    await expect(team).resolves.toBe(false)
    expect(store.conversation.data).toMatchObject(before)

    const removal = store.removeAssignee('user')
    expect(store.conversation.data.assigned_user_id).toBeNull()
    await expect(removal).resolves.toBe(false)

    const priority = store.updatePriority({ name: 'High', value: 3 })
    expect(store.conversation.data).toMatchObject({ priority: 'High', priority_id: 3 })
    await expect(priority).resolves.toBe(false)
    expect(store.conversation.data).toMatchObject(before)
  })
})

describe('conversation read state', () => {
  it('blocks acknowledgements while an earlier reply body is still loading', async () => {
    const store = setup()
    let finish
    api.getConversationMessage.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const incoming = store.updateConversationMessage(reply)
    await store.updateConversationMessage(activity)
    expect(store.conversationMessages.at(-1).uuid).toBe('activity')
    expect(store.hasPendingMessages).toBe(true)
    finish({ data: { data: reply } })
    await incoming
    expect(store.hasPendingMessages).toBe(false)
  })

  it('keeps failed message loads unread until refreshed successfully', async () => {
    const store = setup()
    api.getConversationMessage.mockRejectedValueOnce(new Error('offline'))
    api.getConversationMessages.mockRejectedValueOnce(new Error('offline'))
    await store.updateConversationMessage(reply)
    await store.updateConversationMessage(activity)
    expect(store.hasPendingMessages).toBe(true)
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage, reply, activity] } } })
    await store.fetchMessages('conversation-a')
    expect(store.hasPendingMessages).toBe(false)
  })

  it('recovers a missing single-message response from the latest page', async () => {
    const store = setup()
    api.getConversationMessage.mockResolvedValueOnce({ data: { data: null } })
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage, reply] } } })
    await store.updateConversationMessage(reply)
    expect(store.hasPendingMessages).toBe(false)
    expect(store.conversationMessages.at(-1).uuid).toBe(reply.uuid)
  })

  it('stops blocking acknowledgements when a refresh shows the message no longer exists', async () => {
    const store = setup()
    api.getConversationMessage.mockRejectedValueOnce(new Error('not found'))
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage] } } })
    await store.updateConversationMessage(reply)
    expect(store.hasPendingMessages).toBe(false)
  })

  it('clears the list badge only when the read reaches the last message', () => {
    const store = setup()
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: oldMessage.created_at, read_version: 1 })
    expect(store.conversations.data[0].unread_message_count).toBe(2)
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 2 })
    expect(store.conversations.data[0].unread_message_count).toBe(0)
  })

  it('keeps an acknowledged cached reply read when its broadcasts arrive late', async () => {
    const store = setup()
    store.messages.data.addMessage('conversation-a', reply)
    api.updateAssigneeLastSeen.mockResolvedValueOnce({ data: { data: {
      conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 1
    } } })
    await store.updateAssigneeLastSeen('conversation-a', reply.uuid)
    const client = new WebSocketClient()
    client.socket = {}

    for (const message of [oldMessage, reply, reply]) {
      client.handleMessage({ target: client.socket, data: JSON.stringify({
        type: 'new_message', data: { ...message, conversation_uuid: 'conversation-a' }
      }) })
    }

    expect(store.conversations.data[0].unread_message_count).toBe(0)
    expect(api.getConversationMessage).not.toHaveBeenCalled()
  })

  it('keeps the latest cutoff when read events arrive out of order', () => {
    const store = setup()
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 2 })
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: oldMessage.created_at, read_version: 1 })
    store.incrementUnread('conversation-a', reply.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(0)
    store.incrementUnread('conversation-a', activity.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(1)
  })

  it.each([7, '7'])('keeps the sender unread count stable for replies and private notes (sender: %s)', senderID => {
    const store = setup()
    const client = new WebSocketClient()
    client.socket = {}
    vi.spyOn(store, 'updateConversationMessage').mockResolvedValue()
    for (const privateNote of [false, true]) {
      client.handleMessage({ target: client.socket, data: JSON.stringify({
        type: 'new_message', data: {
          ...reply, type: 'outgoing', sender_type: 'agent', sender_id: senderID,
          private: privateNote, conversation_uuid: 'conversation-a'
        }
      }) })
      expect(store.conversations.data[0].unread_message_count).toBe(2)
    }
    expect(store.updateConversationMessage).toHaveBeenCalledTimes(2)
  })

  it.each([
    { sender_type: 'agent', sender_id: 8 },
    { sender_type: 'contact', sender_id: 7 },
    { sender_type: 'agent', sender_id: 0 },
    { sender_type: 'agent' }
  ])('keeps unread updates for messages that cannot be identified as the sender own message (%j)', sender => {
    const store = setup()
    const client = new WebSocketClient()
    client.socket = {}
    vi.spyOn(store, 'updateConversationMessage').mockResolvedValue()
    client.handleMessage({ target: client.socket, data: JSON.stringify({
      type: 'new_message', data: { ...reply, ...sender, conversation_uuid: 'conversation-a' }
    }) })
    expect(store.conversations.data[0].unread_message_count).toBe(3)
  })

  it('preserves a read event received before the conversation enters the list', () => {
    const store = setup()
    const [row] = store.conversations.data
    store.conversations.data = []
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 1 })
    store.conversations.data = [{ ...row, unread_message_count: 0 }]
    store.incrementUnread('conversation-a', reply.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(0)
  })

  it('increments unread messages in conversations without a saved cutoff', () => {
    const store = setup()
    store.incrementUnread('conversation-a', reply.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(3)
    store.incrementUnread('missing-conversation', reply.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(3)
  })

  it('keeps mark unread after an older read event and accepts a fresh reread', async () => {
    const store = setup()
    const read = { conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 10 }
    const unread = { ...read, last_seen_at: oldMessage.created_at, read_version: 11, is_unread: true }
    store.applyConversationRead(read)
    api.markConversationAsUnread.mockResolvedValueOnce({ data: { data: unread } })

    await store.markAsUnread('conversation-a')
    expect(store.conversations.data[0].unread_message_count).toBe(1)
    store.applyConversationRead(read)
    store.applyConversationRead({ ...read, last_seen_at: oldMessage.created_at, read_version: 9 })
    expect(store.conversations.data[0].unread_message_count).toBe(1)

    store.applyConversationRead({ ...read, read_version: 12 })
    expect(store.conversations.data[0].unread_message_count).toBe(0)
    store.applyConversationRead(unread)
    expect(store.conversations.data[0].unread_message_count).toBe(0)
  })

  it('ignores a delayed mark unread response after a newer read event', async () => {
    const store = setup()
    let finishUnread
    api.markConversationAsUnread.mockImplementationOnce(() => new Promise(resolve => { finishUnread = resolve }))
    const pending = store.markAsUnread('conversation-a')
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 3 })
    finishUnread({ data: { data: {
      conversation_uuid: 'conversation-a', last_seen_at: oldMessage.created_at, read_version: 2, is_unread: true
    } } })
    await pending
    expect(store.conversations.data[0].unread_message_count).toBe(0)
  })

  it('applies mark unread from another tab and resets the cutoff', () => {
    const store = setup()
    store.applyConversationRead({ conversation_uuid: 'conversation-a', last_seen_at: reply.created_at, read_version: 1 })
    const client = new WebSocketClient()
    client.socket = {}
    client.handleMessage({ target: client.socket, data: JSON.stringify({ type: 'conversation_read', data: {
      conversation_uuid: 'conversation-a', last_seen_at: oldMessage.created_at, read_version: 2, is_unread: true
    } }) })
    expect(store.conversations.data[0].unread_message_count).toBe(1)
    store.incrementUnread('conversation-a', activity.created_at)
    expect(store.conversations.data[0].unread_message_count).toBe(2)
  })

  it.each([false, true])('retains an arriving reply while the first page loads (page includes reply: %s)', async includesReply => {
    const store = setup()
    store.messages.data.purgeConversation('conversation-a')
    let finishPage
    api.getConversationMessages.mockImplementationOnce(() => new Promise(resolve => { finishPage = resolve }))
    api.getConversationMessage.mockResolvedValueOnce({ data: { data: reply } })
    const firstPage = store.fetchMessages('conversation-a')

    await store.updateConversationMessage(reply)
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([reply.uuid])
    expect(store.hasPendingMessages).toBe(false)
    expect(store.messages.fetching).toBe(true)
    expect(store.messages.data.getLastFetchedPage('conversation-a')).toBe(0)

    finishPage({ data: { data: { results: includesReply ? [oldMessage, reply] : [oldMessage], page: 1, total_pages: 2 } } })
    await firstPage
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
    expect(store.messages.data.getLastFetchedPage('conversation-a')).toBe(1)
    expect(store.currentConversationHasMoreMessages).toBe(true)
  })

  it('loads history when only a live reply has been cached', async () => {
    const store = setup()
    store.messages.data.purgeConversation('conversation-a')
    api.getConversationMessage.mockResolvedValueOnce({ data: { data: reply } })
    await store.updateConversationMessage(reply)
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [oldMessage], page: 1, total_pages: 1 } } })
    await store.fetchMessages('conversation-a')
    expect(api.getConversationMessages).toHaveBeenCalledWith('conversation-a', { page: 1, page_size: 30 })
    expect(store.conversationMessages.map(message => message.uuid)).toEqual([oldMessage.uuid, reply.uuid])
  })
})

describe('inbox chip', () => {
  beforeEach(() => localStorage.clear())

  const page = (results) => ({ data: { data: { results, page: 1, total_pages: 1, total: results.length } } })

  it('asks the server for the chosen inbox and keeps the list filters as they were', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page([]))
    await store.fetchConversationsList(false, 'all')

    store.setListInbox({ id: 3, name: 'WhatsApp Orvya', channel: 'whatsapp' })
    await vi.waitFor(() => expect(api.getAllConversations).toHaveBeenCalledTimes(2))

    const filters = JSON.parse(api.getAllConversations.mock.calls[1][0].filters)
    expect(filters).toContainEqual({ model: 'conversations', field: 'inbox_id', operator: 'equals', value: '3' })
    expect(store.conversations.listFilters).not.toContainEqual(expect.objectContaining({ field: 'inbox_id' }))
    expect(JSON.parse(localStorage.getItem('conversationListInbox'))).toEqual({ id: 3, name: 'WhatsApp Orvya', channel: 'whatsapp' })
  })

  it('shows and inserts only conversations from the chosen inbox', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page([]))
    await store.fetchConversationsList(false, 'all')
    store.setListInbox({ id: 3, name: 'WhatsApp Orvya', channel: 'whatsapp' }, false)

    store.handleConvPush({ uuid: 'from-livechat', inbox_name: 'Orvya', inbox_channel: 'livechat', status: 'Open' })
    store.handleConvPush({ uuid: 'from-whatsapp', inbox_name: 'WhatsApp Orvya', inbox_channel: 'whatsapp', status: 'Open' })

    expect(store.conversationsList.map((c) => c.uuid)).toEqual(['from-whatsapp'])

    store.setListInbox(null, false)
    store.handleConvPush({ uuid: 'from-livechat', inbox_name: 'Orvya', inbox_channel: 'livechat', status: 'Open' })
    expect(store.conversationsList.map((c) => c.uuid).sort()).toEqual(['from-livechat', 'from-whatsapp'])
  })
})

describe('unread chip', () => {
  beforeEach(() => localStorage.clear())

  const page = (results, total = results.length) =>
    ({ data: { data: { results, page: 1, total_pages: Math.ceil(total / 25), total } } })
  const row = (uuid, unread) => ({ uuid, status: 'Open', unread_message_count: unread, last_message_at: oldMessage.created_at })
  const listed = (store) => store.conversationsList.map((conv) => conv.uuid).sort()
  const read = (store, uuid) => store.applyConversationRead(
    { conversation_uuid: uuid, last_seen_at: reply.created_at, read_version: 1 }
  )

  it('asks the server for the unread ones only, and leaves the inbox chip', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page([]))
    await store.fetchConversationsList(false, 'all')
    expect(api.getAllConversations.mock.calls[0][0]).not.toHaveProperty('unread')
    store.setListInbox({ id: 3, name: 'WhatsApp Orvya', channel: 'whatsapp' }, false)

    store.showUnreadOnly()
    await vi.waitFor(() => expect(api.getAllConversations).toHaveBeenCalledTimes(2))
    expect(api.getAllConversations.mock.calls[1][0].unread).toBe(true)
    expect(store.conversations.inbox).toBeNull()

    store.setListInbox(null)
    await vi.waitFor(() => expect(api.getAllConversations).toHaveBeenCalledTimes(3))
    expect(api.getAllConversations.mock.calls[2][0]).not.toHaveProperty('unread')
    expect(store.conversations.unreadOnly).toBe(false)
  })

  it('drops a conversation read here, but not while it is open', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page([row('a', 2), row('b', 1)]))
    store.showUnreadOnly()
    await store.fetchConversationsList(false, 'all')

    store.conversation.data = { uuid: 'a' }
    read(store, 'a')
    expect(listed(store)).toEqual(['a', 'b'])
    store.conversation.data = { uuid: 'b' }
    expect(listed(store)).toEqual(['b'])
  })

  it('counts them as they are read and written to', async () => {
    const store = useConversationStore()
    api.getSidebarCounts.mockResolvedValue({ data: { data: { unread: 7 } } })
    api.getAllConversations.mockResolvedValue(page([row('a', 2), row('b', 0)]))
    await store.fetchConversationsList(false, 'all')
    await store.fetchSidebarCounts()
    expect(store.sidebarCounts.unread).toBe(7)

    api.getSidebarCounts.mockImplementation(() => new Promise(() => {}))
    read(store, 'a')
    expect(store.sidebarCounts.unread).toBe(6)
    store.incrementUnread('b', reply.created_at)
    store.incrementUnread('b', reply.created_at)
    expect(store.sidebarCounts.unread).toBe(7)
  })

  it('asks again for the page that moved up as conversations were read', async () => {
    const store = useConversationStore()
    const rows = Array.from({ length: 25 }, (_, i) => row(`c${i}`, 1))
    api.getAllConversations.mockResolvedValue(page(rows, 60))
    store.showUnreadOnly()
    await store.fetchConversationsList(false, 'all')
    read(store, 'c0')
    await store.fetchNextConversations()
    expect(api.getAllConversations.mock.calls.at(-1)[0].page).toBe(1)
  })

  it('keeps what that page brings while one that was read is still open', async () => {
    const store = useConversationStore()
    const rows = Array.from({ length: 26 }, (_, i) => row(`c${i}`, 1))
    api.getAllConversations.mockResolvedValueOnce(page(rows.slice(0, 25), 60))
    store.showUnreadOnly()
    await store.fetchConversationsList(false, 'all')
    store.conversation.data = { uuid: 'c0' }
    read(store, 'c0')
    api.getAllConversations.mockResolvedValueOnce(page(rows.slice(1), 59))
    store.fetchNextConversations()
    await vi.waitFor(() => expect(store.conversationsList).toHaveLength(26))
    api.getAllConversations.mockResolvedValueOnce(page([], 59))
    store.fetchNextConversations()
    expect(api.getAllConversations.mock.calls.at(-1)[0].page).toBe(2)
  })
})

describe('older conversations', () => {
  beforeEach(() => localStorage.clear())

  const page = (number, uuids) => ({ data: { data: {
    results: uuids.map((uuid) => ({ uuid, status: 'Open', last_message_at: oldMessage.created_at })),
    page: number, total_pages: 2, total: uuids.length * 2
  } } })

  it('come after the ones shown, and a failure keeps these until another try', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValueOnce(page(1, ['a', 'b']))
    await store.fetchConversationsList(false, 'all')

    api.getAllConversations.mockRejectedValueOnce(new Error('offline'))
    store.fetchNextConversations()
    await vi.waitFor(() => expect(store.conversations.fetchFailed).toBe(true))
    expect(store.conversations).toMatchObject({ fetching: false, hasMore: true, errorMessage: '' })
    expect(store.conversationsList).toHaveLength(2)

    api.getAllConversations.mockResolvedValueOnce(page(2, ['c', 'd']))
    store.fetchNextConversations()
    await vi.waitFor(() => expect(store.conversationsList).toHaveLength(4))
    expect(store.conversations).toMatchObject({ fetchFailed: false, hasMore: false })
    expect(api.getAllConversations.mock.calls.at(-1)[0].page).toBe(2)
  })
})

describe('list menu', () => {
  beforeEach(() => localStorage.clear())

  const page = (...uuids) => ({
    data: {
      data: {
        results: uuids.map((uuid) => ({ uuid, status: 'Open', assigned_user_id: 7, last_message_at: oldMessage.created_at })),
        page: 1,
        total_pages: 1,
        total: uuids.length
      }
    }
  })
  const listed = (store) => store.conversationsList.map((conv) => conv.uuid).sort()

  it('shows one list at a time and goes back to every conversation', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page('a', 'b'))
    api.getAssignedConversations.mockResolvedValue(page('a'))
    api.getViewConversations.mockResolvedValue(page('b'))
    await store.fetchConversationsList(false, 'all')
    store.setListInbox({ id: 3, name: 'WhatsApp Orvya', channel: 'whatsapp' }, false)

    store.showList({ type: 'assigned' })
    await vi.waitFor(() => expect(listed(store)).toEqual(['a']))
    expect(store.conversations.inbox).toBeNull()

    store.showList({ type: 'view', viewID: 5 })
    await vi.waitFor(() => expect(listed(store)).toEqual(['b']))
    expect(api.getViewConversations.mock.calls[0][0]).toBe(5)

    store.setListInbox(null)
    await vi.waitFor(() => expect(listed(store)).toEqual(['a', 'b']))
    expect(store.conversations).toMatchObject({ listType: 'all', viewID: 0, teamID: 0 })
  })

  it('lets the server say what a view holds, but keeps the open conversation', async () => {
    const store = useConversationStore()
    api.getViewConversations.mockResolvedValue(page('a', 'b', 'c'))
    store.showList({ type: 'view', viewID: 5 })
    await vi.waitFor(() => expect(listed(store)).toEqual(['a', 'b', 'c']))

    store.conversation.data = { uuid: 'b' }
    api.getViewConversations.mockResolvedValue(page('c', 'd'))
    store.handleConvPush({ uuid: 'd', status: 'Open' })
    await vi.waitFor(() => expect(listed(store)).toEqual(['b', 'c', 'd']))
  })
})

it('a note whose live event came before its answer is no longer on its way', async () => {
  const store = setup()
  const bubble = store.addPendingMessage('conversation-a', '<p>Olá {{nome}}</p>', true, { id: 7 })
  const { uuid, id, created_at } = { ...reply, uuid: 'note' }
  await store.updateConversationMessage({ conversation_uuid: 'conversation-a', echo_id: bubble, uuid, id, created_at })
  store.replacePendingMessage('conversation-a', bubble, { uuid, id, created_at, status: 'sent', content: '<p>Olá Ana</p>' })
  const notes = store.conversationMessages.filter(message => message.private)
  expect(notes).toEqual([expect.objectContaining({ uuid, status: 'sent', content: '<p>Olá Ana</p>', render_key: bubble })])
})

describe('sent messages whose answer was lost', () => {
  const author = { id: 7, first_name: 'Bia' }

  it('finds one the server has by its bubble', async () => {
    const store = setup()
    const bubble = store.addPendingMessage('conversation-a', '<p>oi</p>', false, author)
    api.getConversationMessages.mockResolvedValueOnce({
      data: { data: { results: [{ ...reply, uuid: 'sent', meta: { echo_id: bubble } }] } }
    })
    await expect(store.wasPendingDelivered('conversation-a', bubble)).resolves.toBe(true)
    expect(store.conversationMessages.map(message => message.uuid)).toContain('sent')
    expect(store.conversationMessages.map(message => message.uuid)).not.toContain(bubble)
  })

  it('does not look one up that the live connection already showed', async () => {
    const store = setup()
    const bubble = store.addPendingMessage('conversation-a', '<p>oi</p>', false, author)
    store.replacePendingMessage('conversation-a', bubble, { uuid: 'sent' })
    await expect(store.wasPendingDelivered('conversation-a', bubble)).resolves.toBe(true)
    expect(api.getConversationMessages).not.toHaveBeenCalled()
  })

  it('counts one the server does not have, or cannot tell, as not sent', async () => {
    const store = setup()
    const bubble = store.addPendingMessage('conversation-a', '<p>oi</p>', false, author)
    api.getConversationMessages.mockResolvedValueOnce({ data: { data: { results: [reply] } } })
    await expect(store.wasPendingDelivered('conversation-a', bubble)).resolves.toBe(false)
    api.getConversationMessages.mockRejectedValueOnce(new Error('offline'))
    await expect(store.wasPendingDelivered('conversation-a', bubble)).resolves.toBe(false)
  })
})

describe('the last message of a row', () => {
  const author = { id: 7, first_name: 'Bia' }
  const later = '2030-01-01T00:00:00Z'
  const row = (store) => store.withSending(store.conversations.data[0])
  const info = (uuid) => ({ uuid, type: 'outgoing', private: false, status: 'sent', provider_status: '' })

  it('is the one on its way, which goes back when it does not leave', () => {
    const store = setup()
    store.conversations.data[0].last_message = 'antes'
    const bubble = store.addPendingMessage('conversation-a', '<p>oi <b>Ana</b></p>', false, author)
    expect(row(store)).toMatchObject({ last_message: 'oi Ana', last_message_info: { uuid: bubble, type: 'outgoing', status: 'pending' } })
    // The row itself waits for the server.
    expect(store.conversations.data[0].last_message).toBe('antes')
    store.removePendingMessage('conversation-a', bubble)
    expect(row(store)).toEqual(store.conversations.data[0])
    expect(row(store).last_message).toBe('antes')
  })

  it('is the newest of the ones on their way', () => {
    const store = setup()
    const first = store.addPendingMessage('conversation-a', '<p>um</p>', false, author)
    store.addPendingMessage('conversation-a', '<p>dois</p>', true, author)
    expect(row(store)).toMatchObject({ last_message: 'dois', last_message_info: { private: true } })
    store.replacePendingMessage('conversation-a', first, { uuid: 'sent', created_at: later })
    expect(row(store).last_message).toBe('dois')
  })

  it('stays once the server has it, without going back to the previous one', () => {
    const store = setup()
    const bubble = store.addPendingMessage('conversation-a', '<p>oi</p>', false, author)
    store.replacePendingMessage('conversation-a', bubble, { uuid: 'sent', created_at: later })
    expect(store.conversations.data[0]).toMatchObject({
      last_message: 'oi', last_message_at: later, last_message_info: { uuid: 'sent', status: 'pending' }
    })
  })

  it('leaves the row the server already sent as it is', () => {
    const store = setup()
    const bubble = store.addPendingMessage('conversation-a', '<p>oi</p>', false, author)
    Object.assign(store.conversations.data[0], { last_message: 'oi', last_message_at: later, last_message_info: info('sent') })
    store.replacePendingMessage('conversation-a', bubble, { uuid: 'sent', created_at: later })
    expect(store.conversations.data[0].last_message_info.status).toBe('sent')
  })

  it('follows how far it got, with the conversation open or not', () => {
    const store = setup()
    store.conversations.data.push({ uuid: 'conversation-b', last_message_info: info('far') })
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-b', uuid: 'far', meta: { provider_status: 'read' } })
    expect(store.conversations.data[1].last_message_info).toEqual({ ...info('far'), provider_status: 'read' })
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-b', uuid: 'far', status: 'failed' })
    expect(store.conversations.data[1].last_message_info.status).toBe('failed')
    // Another message of the conversation is not the last one.
    store.mergeMessageUpdate({ conversation_uuid: 'conversation-b', uuid: 'older', status: 'sent' })
    expect(store.conversations.data[1].last_message_info.status).toBe('failed')
  })

  it('names the file of a message or a draft without a text', () => {
    const store = setup()
    expect(store.messagePreview({ content: '<p> </p>', attachments: [{ content_type: 'audio/ogg' }] })).toBe('globals.terms.audio')
    expect(store.messagePreview({ content: '<p><img src="x"></p>' })).toBe('globals.terms.image')
    expect(store.messagePreview({ content: '<p>oi</p>', attachments: [{ content_type: 'image/png' }] })).toBe('oi')
    expect(store.messagePreview({})).toBe('')
  })
})

describe('a conversation that does not open', () => {
  it('leaves nothing of the previous one on screen and keeps the reason', async () => {
    const store = setup()
    store.conversation.data = { uuid: 'conversation-b' }
    api.getConversation.mockRejectedValueOnce(new Error('sem acesso'))
    await store.fetchConversation('conversation-x')
    expect(store.conversation.data).toBeNull()
    expect(store.conversation.errorMessage).toBe('sem acesso')

    api.getConversation.mockResolvedValueOnce({ data: { data: { uuid: 'conversation-x' } } })
    await store.fetchConversation('conversation-x')
    expect(store.conversation.data.uuid).toBe('conversation-x')
    expect(store.conversation.errorMessage).toBe('')
  })
})

describe('what the agent marks on a conversation', () => {
  beforeEach(() => localStorage.clear())

  const row = (uuid, change) => ({
    uuid, status: 'Open', unread_message_count: 0, last_message_at: oldMessage.created_at, contact: { id: 9, enabled: true }, ...change
  })
  const page = (results, total = results.length, number = 1) =>
    ({ data: { data: { results, page: number, total_pages: Math.ceil(total / 25), total } } })
  const marked = (uuid, change) =>
    ({ conversation_uuid: uuid, favorite: false, archived: false, muted_until: null, ...change })
  const listed = (store) => store.conversationsList.map((conv) => conv.uuid)

  it('takes what is archived out of the list, unpinned, also when it is marked in another tab', async () => {
    const store = useConversationStore()
    api.getAllConversations.mockResolvedValue(page([row('a', { pinned: true }), row('b'), row('c')]))
    await store.fetchConversationsList(false, 'all')
    api.markConversation.mockResolvedValue({ data: { data: marked('a', { archived: true }) } })
    await store.setMarks('a', { archived: true })
    expect(api.markConversation).toHaveBeenCalledWith('a', { archived: true })
    expect(listed(store)).toEqual(['b', 'c'])
    expect(store.conversations.data[0].pinned).toBe(false)
    store.applyConversationMarks(marked('b', { archived: true }))
    expect(listed(store)).toEqual(['c'])
    expect(store.archivedCount).toBe(2)
  })

  it('asks the server for the archived and the favorite ones', async () => {
    const store = useConversationStore()
    api.getConversationMarks.mockResolvedValue({ data: { data: [marked('a', { archived: true }), marked('b', { favorite: true })] } })
    await store.fetchConversationMarks()
    api.getAllConversations.mockResolvedValue(page([row('a')]))
    await store.fetchConversationsList(false, 'archived')
    expect(api.getAllConversations.mock.calls.at(-1)[0].archived).toBe(true)
    expect(listed(store)).toEqual(['a'])
    api.getAllConversations.mockResolvedValue(page([row('b')]))
    store.showFavorites()
    await vi.waitFor(() => expect(listed(store)).toEqual(['b']))
    expect(api.getAllConversations.mock.calls.at(-1)[0].favorites).toBe(true)
  })

  it('reads again the page that moved up as conversations were archived, and goes on', async () => {
    const store = useConversationStore()
    const rows = Array.from({ length: 60 }, (_, i) => row(`c${i}`))
    api.getAllConversations.mockResolvedValueOnce(page(rows.slice(0, 25), 60))
    await store.fetchConversationsList(false, 'all')
    store.applyConversationMarks(marked('c0', { archived: true }))
    api.getAllConversations.mockResolvedValueOnce(page(rows.slice(1, 26), 59))
    store.fetchNextConversations()
    await vi.waitFor(() => expect(listed(store)).toHaveLength(25))
    expect(api.getAllConversations.mock.calls.at(-1)[0].page).toBe(1)
    api.getAllConversations.mockResolvedValueOnce(page(rows.slice(26, 51), 59, 2))
    store.fetchNextConversations()
    await vi.waitFor(() => expect(listed(store)).toHaveLength(50))
    expect(api.getAllConversations.mock.calls.at(-1)[0].page).toBe(2)
  })

  it('knows until when a conversation is muted, and changes a blocked contact in every row', async () => {
    const store = useConversationStore()
    store.applyConversationMarks(marked('a', { muted_until: '9999-01-01T00:00:00Z' }))
    store.applyConversationMarks(marked('b', { muted_until: '2020-01-01T00:00:00Z' }))
    expect([store.isMuted('a'), store.isMuted('b'), store.isMuted('c')]).toEqual([true, false, false])
    store.conversations.data = [row('a'), row('b', { contact: { id: 8, enabled: true } })]
    await store.setContactBlocked(9, true)
    expect(api.blockContact).toHaveBeenCalledWith(9, { enabled: false })
    expect(store.conversations.data.map(({ contact }) => contact.enabled)).toEqual([false, true])
  })
})
