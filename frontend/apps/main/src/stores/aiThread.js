import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { until } from '@vueuse/core'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { useUserStore } from './user'
import { permissions as perms } from '@main/constants/permissions.js'
import { isOpenItem, mergeMessages } from '@main/features/aiThread/aiThread.js'

const PAGE_SIZE = 40
// Counts come from the server; after a burst of messages one refetch settles them.
const REFRESH_DELAY = 600
// How long to wait for the signed-in agent before giving up on the threads.
const PERMISSION_WAIT = 10000

// The conversation between each AI assistant and the team, pinned above the conversation list.
export const useAIThreadStore = defineStore('aiThread', () => {
  const userStore = useUserStore()

  const threads = ref([])
  const loaded = ref(false)
  // Per assistant: the loaded messages (oldest first), whether older ones exist, and the open items.
  const pages = reactive({})
  const open = reactive({})
  // Per assistant: what the agent is writing to them.
  const drafts = reactive({})
  // And the conversations picked with "@" for it: { name, uuid, number }.
  const draftMentions = reactive({})
  // The assistant whose thread is on screen, so its messages count as read.
  const viewing = ref(0)
  let refreshTimer = null

  const canSee = computed(() => userStore.can(perms.CONVERSATIONS_READ_ALL))
  const totalUnread = computed(() => threads.value.reduce((sum, t) => sum + (t.unread || 0), 0))

  function threadOf (assistantID) {
    return threads.value.find((t) => Number(t.assistant_id) === Number(assistantID))
  }

  function pageOf (assistantID) {
    if (!pages[assistantID]) {
      pages[assistantID] = { list: [], hasMore: false, loading: false, loadingOlder: false, loaded: false, error: '' }
    }
    return pages[assistantID]
  }

  async function fetchThreads () {
    if (!canSee.value) return
    try {
      const resp = await api.getAIThreads()
      threads.value = resp.data.data || []
      loaded.value = true
      if (viewing.value) markRead(viewing.value)
    } catch {
      // The conversation list works without them.
    }
  }

  // The threads, once the signed-in agent's permissions say they may see them. The page can
  // open before the agent is loaded.
  let loading = null
  function ensureLoaded () {
    if (loaded.value) return Promise.resolve()
    if (!loading) {
      loading = until(canSee)
        .toBe(true, { timeout: PERMISSION_WAIT })
        .then(() => fetchThreads())
        .finally(() => {
          loading = null
        })
    }
    return loading
  }

  function scheduleRefresh () {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(fetchThreads, REFRESH_DELAY)
  }

  // The newest page; messages already loaded stay, so going back to a thread keeps its place.
  async function fetchMessages (assistantID) {
    const page = pageOf(assistantID)
    if (page.loading) return
    page.loading = !page.loaded
    page.error = ''
    try {
      const resp = await api.getAIThreadMessages(assistantID, { limit: PAGE_SIZE })
      const list = resp.data.data || []
      if (!page.loaded) page.hasMore = list.length === PAGE_SIZE
      page.list = mergeMessages(page.list, list)
      page.loaded = true
    } catch (err) {
      page.error = handleHTTPError(err).message
    } finally {
      page.loading = false
    }
  }

  async function fetchOlder (assistantID) {
    const page = pageOf(assistantID)
    if (page.loadingOlder || !page.hasMore || !page.list.length) return false
    page.loadingOlder = true
    try {
      const resp = await api.getAIThreadMessages(assistantID, { limit: PAGE_SIZE, before_id: page.list[0].id })
      const list = resp.data.data || []
      page.hasMore = list.length === PAGE_SIZE
      page.list = mergeMessages(page.list, list)
      return list.length > 0
    } catch {
      return false
    } finally {
      page.loadingOlder = false
    }
  }

  async function fetchOpen (assistantID) {
    try {
      const resp = await api.getAIThreadOpen(assistantID)
      open[assistantID] = resp.data.data || []
    } catch {
      open[assistantID] = open[assistantID] || []
    }
  }

  function upsertOpen (msg) {
    const list = open[msg.assistant_id]
    if (!list) return
    const rest = list.filter((m) => m.uuid !== msg.uuid)
    open[msg.assistant_id] = isOpenItem(msg) ? [...rest, msg] : rest
  }

  function addMessage (msg) {
    const page = pages[msg.assistant_id]
    if (page?.loaded) page.list = mergeMessages(page.list, [msg])
    upsertOpen(msg)
    const thread = threadOf(msg.assistant_id)
    if (thread && (!thread.last || thread.last.id <= msg.id)) thread.last = msg
  }

  // A message the user wrote or acted on, as the server answered.
  function applyMessage (msg) {
    if (!msg?.uuid) return
    addMessage(msg)
    scheduleRefresh()
  }

  function isOwn (msg) {
    return msg.author !== 'ai' && Number(msg.author_id) === Number(userStore.userID)
  }

  // From the websocket: a new message in a thread.
  function onNewMessage (msg) {
    if (!msg?.uuid) return
    addMessage(msg)
    const thread = threadOf(msg.assistant_id)
    if (thread && !isOwn(msg)) {
      if (Number(viewing.value) === Number(msg.assistant_id) && !document.hidden) {
        markRead(msg.assistant_id)
      } else {
        thread.unread = (thread.unread || 0) + 1
      }
    }
    scheduleRefresh()
  }

  // From the websocket: a message changed (decided, sent, cancelled...).
  function onMessageUpdate (msg) {
    if (!msg?.uuid) return
    const page = pages[msg.assistant_id]
    if (page?.loaded && page.list.some((m) => m.uuid === msg.uuid)) {
      page.list = mergeMessages(page.list, [msg])
    }
    upsertOpen(msg)
    const thread = threadOf(msg.assistant_id)
    if (thread?.last?.uuid === msg.uuid) thread.last = msg
    scheduleRefresh()
  }

  async function markRead (assistantID) {
    const thread = threadOf(assistantID)
    const page = pages[assistantID]
    const lastID = Math.max(thread?.last?.id || 0, page?.list?.at(-1)?.id || 0)
    if (!thread || !lastID) return
    const hadUnread = thread.unread > 0
    thread.unread = 0
    if (!hadUnread && lastID <= (thread.last_read_id || 0)) return
    thread.last_read_id = lastID
    try {
      await api.markAIThreadRead(assistantID, lastID)
    } catch {
      // The count comes back with the next refresh.
    }
  }

  function setViewing (assistantID) {
    viewing.value = Number(assistantID) || 0
  }

  async function send (assistantID, content, replyTo, mentions = []) {
    const resp = await api.sendAIThreadMessage(assistantID, {
      content,
      reply_to: replyTo || '',
      ...(mentions.length && { mentions: mentions.map(({ uuid, name }) => ({ uuid, name })) })
    })
    applyMessage(resp.data.data)
    return resp.data.data
  }

  async function act (assistantID, uuid, action) {
    try {
      const resp = await api.actOnAIThreadMessage(assistantID, uuid, action)
      applyMessage(resp.data.data)
      return resp.data.data
    } catch (err) {
      // The message changed meanwhile: show it as it is now.
      if (err?.response?.status === 409) fetchMessages(assistantID)
      throw err
    }
  }

  return {
    threads,
    loaded,
    pages,
    open,
    drafts,
    draftMentions,
    viewing,
    canSee,
    totalUnread,
    threadOf,
    pageOf,
    fetchThreads,
    ensureLoaded,
    fetchMessages,
    fetchOlder,
    fetchOpen,
    onNewMessage,
    onMessageUpdate,
    markRead,
    setViewing,
    send,
    act
  }
})
