import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import api from '@main/api'
import { isActive, mergeMessages } from '@main/features/juno/junoMessages'

const PAGE_SIZE = 40
// While an answer is due and nothing arrives over the WebSocket, ask for it.
const POLL_MS = 5000

// The agent's private conversation with Juno. Answers are written on the server and arrive over the
// WebSocket, whatever page is open.
export const useJunoStore = defineStore('juno', () => {
  const messages = ref([])
  const hasMore = ref(false)
  const loaded = ref(false)
  const loading = ref(false)
  const failed = ref(false)
  const loadingOlder = ref(false)
  // The conversation is on screen, and the answers that came while it was not.
  const viewing = ref(false)
  const unread = ref(new Set())
  // What is typed and not sent stays while the agent looks at other pages.
  const draft = ref('')
  // The conversations picked with "@" for it: { name, uuid, number }.
  const draftMentions = ref([])
  // What "/" offers.
  const commands = ref([])

  const working = computed(() => messages.value.some(isActive))
  const waiting = computed(() => messages.value.some((message) => message.status === 'waiting'))
  // The conversation is in the list from its first message until it is deleted.
  const last = computed(() => messages.value.at(-1))
  const oldest = () => messages.value[0]?.id

  let heardAt = 0
  let poll = null
  // What was deleted, as news of it may still be on the way.
  const gone = new Set()

  async function fetchPage (params) {
    const { data } = await api.getJunoMessages(params)
    const { messages: list, has_more } = data.data
    return { messages: (list || []).filter((message) => !gone.has(message.id)), has_more }
  }

  // The newest page. What was already loaded stays, so going back keeps the place.
  async function load () {
    if (loading.value) return
    loading.value = true
    failed.value = false
    try {
      const page = await fetchPage({ limit: PAGE_SIZE })
      const list = page.messages
      const connects = list.some((message) => messages.value.some((known) => known.uuid === message.uuid))
      if (!loaded.value || !connects) {
        messages.value = list
        hasMore.value = page.has_more
      } else {
        // What was deleted elsewhere is not in the page any more.
        const from = list[0].id
        messages.value = mergeMessages(messages.value.filter((message) => message.id < from), list)
      }
      loaded.value = true
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  const ensureLoaded = () => loaded.value || load()

  async function fetchOlder () {
    if (loadingOlder.value || !hasMore.value) return false
    loadingOlder.value = true
    try {
      const page = await fetchPage({ limit: PAGE_SIZE, before_id: oldest() })
      messages.value = mergeMessages(messages.value, page.messages)
      hasMore.value = page.has_more
      return true
    } catch {
      return false
    } finally {
      loadingOlder.value = false
    }
  }

  /** Loads the conversation back to a message, which a search or a quote points to. */
  async function reach (uuid) {
    if (messages.value.some((message) => message.uuid === uuid)) return true
    try {
      const page = await fetchPage({ from: uuid })
      messages.value = mergeMessages(messages.value, page.messages)
      hasMore.value = page.has_more
      return messages.value.some((message) => message.uuid === uuid)
    } catch {
      return false
    }
  }

  let askedCommands = null
  /** Fetches the commands once; after a failure, the next call tries again. */
  function loadCommands () {
    askedCommands ??= api.getJunoCommands().then(
      ({ data }) => (commands.value = data.data || []),
      () => (askedCommands = null)
    )
    return askedCommands
  }

  /**
   * Asks Juno. With `voice`, the file is a recording made for it: what it says is the question. `mentions` are the
   * conversations named in the text.
   */
  async function send ({ content, attachments = [], replyTo = '', voice = false, mentions = [] }) {
    const { data } = await api.sendJunoMessage({
      content,
      attachments,
      reply_to: replyTo,
      voice,
      ...(mentions.length && { mentions: mentions.map(({ uuid, name }) => ({ uuid, name })) })
    })
    // The WebSocket may already have brought a newer version of them.
    messages.value = mergeMessages(messages.value, data.data || [], { keep: true })
    loaded.value = true
  }

  const stop = () => api.stopJuno()
  const decide = (id, approved) => api.decideJunoApproval({ id, approved })

  function patch (uuid, fields) {
    messages.value = messages.value.map((message) => (message.uuid === uuid ? { ...message, ...fields } : message))
  }

  async function mark (message, fields) {
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, message[key]]))
    patch(message.uuid, fields)
    try {
      await api.markJunoMessage(message.uuid, fields)
    } catch (error) {
      patch(message.uuid, before)
      throw error
    }
  }

  async function remove (uuids) {
    const { data } = await api.deleteJunoMessages({ uuids })
    onDeleted(data.data)
  }

  async function clear (keepStarred = false) {
    const { data } = await api.deleteJunoMessages({ all: true, keep_starred: keepStarred })
    onDeleted(data.data)
  }

  /** The whole conversation, oldest first, to export it. */
  async function everything () {
    const all = []
    let more = true
    while (more) {
      const page = await fetchPage({ limit: 100, before_id: all[0]?.id })
      all.unshift(...page.messages)
      more = page.has_more && page.messages.length > 0
    }
    return all
  }

  // From the WebSocket: a message as it is now.
  function onMessage (message) {
    heardAt = Date.now()
    if (gone.has(message.id)) return
    if (loaded.value) messages.value = mergeMessages(messages.value, [message])
    if (message.role === 'assistant' && !viewing.value && ['waiting', 'done', 'failed'].includes(message.status)) {
      unread.value.add(message.uuid)
    }
  }

  // Messages deleted here or, from the WebSocket, in another tab.
  function onDeleted ({ ids }) {
    for (const id of ids) gone.add(id)
    for (const { id, uuid } of messages.value) if (gone.has(id)) unread.value.delete(uuid)
    messages.value = messages.value.filter((message) => !gone.has(message.id))
    // The ones left may be older than what was loaded.
    if (!messages.value.length && hasMore.value) load()
  }

  // From the WebSocket: an answer as far as it is written.
  function onText ({ uuid, html }) {
    heardAt = Date.now()
    patch(uuid, { html })
  }

  function setViewing (value) {
    viewing.value = value
    if (value) unread.value.clear()
  }

  watch(working, (value) => {
    clearInterval(poll)
    if (!value) return
    poll = setInterval(() => {
      if (Date.now() - heardAt >= POLL_MS) load()
    }, POLL_MS)
  })

  return {
    messages, last, hasMore, loaded, loading, failed, loadingOlder, working, waiting, unread, draft, draftMentions,
    commands, loadCommands, load, ensureLoaded, fetchOlder, reach, send, stop, decide, mark, remove, clear, everything,
    onMessage, onText, onDeleted, setViewing
  }
})
