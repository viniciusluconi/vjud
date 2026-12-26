import { defineStore } from 'pinia'
import { computed, reactive, ref, watch, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { TYPING_RECEIVE_TIMEOUT } from '@shared-ui/composables/useTypingIndicator.js'
import { deepMerge } from '@shared-ui/utils/object.js'
import { computeRecipientsFromMessage } from '@main/utils/email-recipients'
import { extractEmailAddress, resolveEmailSender, sendableAddresses } from '@main/utils/email-sender'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents'
import { subscribeToConversation, sendTypingIndicator, subscribeListReplace } from '@main/websocket'
import { playNotificationSound } from '@shared-ui/composables/useNotificationSound'
import MessageCache from '@main/utils/conversation-message-cache'
import { getI18n } from '@main/i18n'
import { statusLabel, priorityLabel } from '@main/utils/conversation-labels'
import { fileText } from '@main/features/conversation/message/attachment/attachmentKinds'
import { CONVERSATION_LIST_TYPE, CONVERSATION_DEFAULT_STATUSES, TAG_ACTION } from '@/constants/conversation'
import { permissions as perms } from '@/constants/permissions'
import { useThrottleFn, useStorage } from '@vueuse/core'
import { useUserStore } from '@/stores/user'
import { useUsersStore } from '@/stores/users'
import { useNotificationStore } from '@/stores/notification'
import { delayedLoading } from '@/utils/delayed-loading'
import api from '@main/api'

export const useConversationStore = defineStore('conversation', () => {
  const CONV_LIST_PAGE_SIZE = 25
  const MESSAGE_LIST_PAGE_SIZE = 30
  // The server stops counting here too.
  const MAX_UNREAD_COUNT = 100
  const priorities = ref([])
  const statuses = ref([])
  const currentTo = ref([])
  const currentBCC = ref([])
  const currentCC = ref([])
  const currentFrom = ref('')
  const currentFromOptions = ref([])
  const macros = ref({})
  const drafts = ref(new Map())
  // In-memory, resets on reload.
  const selectedDraftType = ref(new Map())
  let resolveDraftsReady
  const draftsReady = new Promise((resolve) => { resolveDraftsReady = resolve })
  const userStore = useUserStore()
  const usersStore = useUsersStore()
  const notificationStore = useNotificationStore()
  const router = useRouter()
  const isViewingConversation = (uuid) => router.currentRoute.value.params.uuid === uuid

  const selectedUUIDs = ref(new Set())
  const readStates = new Map()

  const sidebarCounts = reactive({
    assigned: 0,
    mentioned: 0,
    unassigned: 0,
    all: 0,
    // Conversations with something the agent has not read.
    unread: 0,
    views: {}
  })

  // Navigation reuses recent counts. Mutations force a refresh.
  const SIDEBAR_COUNTS_TTL = 120_000
  const SIDEBAR_COUNTS_NOTIFICATION_THROTTLE = 10_000
  let sidebarCountsRequest = null
  let sidebarCountsFetchedAt = 0
  let sidebarCountsForceQueued = false

  async function fetchSidebarCounts ({ force = false } = {}) {
    if (sidebarCountsRequest) {
      // A request already in flight may have read the DB before this caller's mutation committed.
      if (force) sidebarCountsForceQueued = true
      return sidebarCountsRequest
    }
    if (!force && Date.now() - sidebarCountsFetchedAt < SIDEBAR_COUNTS_TTL) return

    sidebarCountsRequest = (async () => {
      try {
        const resp = await api.getSidebarCounts()
        const data = resp?.data?.data
        if (!data) return
        sidebarCounts.assigned = data.assigned || 0
        sidebarCounts.mentioned = data.mentioned || 0
        sidebarCounts.unassigned = data.unassigned || 0
        sidebarCounts.all = data.all || 0
        sidebarCounts.unread = data.unread || 0
        sidebarCounts.views = data.views || {}
        sidebarCountsFetchedAt = Date.now()
      } catch {
        // The sidebar works without counts.
      } finally {
        sidebarCountsRequest = null
        if (sidebarCountsForceQueued) {
          sidebarCountsForceQueued = false
          fetchSidebarCounts({ force: true })
        }
      }
    })()

    return sidebarCountsRequest
  }

  const refreshSidebarCounts = useThrottleFn(
    () => fetchSidebarCounts({ force: true }),
    SIDEBAR_COUNTS_NOTIFICATION_THROTTLE,
    true /** trailing **/
  )

  const priorityOptions = computed(() => {
    return priorities.value.map(p => ({ label: priorityLabel(p.name), name: p.name, value: p.id }))
  })
  const statusOptions = computed(() => {
    return statuses.value.map(s => ({ label: statusLabel(s.name), name: s.name, value: s.id }))
  })
  const statusOptionsNoSnooze = computed(() =>
    statuses.value.filter(s => s.name !== CONVERSATION_DEFAULT_STATUSES.SNOOZED).map(s => ({
      label: statusLabel(s.name),
      name: s.name,
      value: s.id
    }))
  )

  let lastClickedUUID = null

  const selectedCount = computed(() => selectedUUIDs.value.size)
  const allSelected = computed(() => {
    const list = conversationsList.value
    return list.length > 0 && selectedUUIDs.value.size === list.length
  })

  function toggleSelect (uuid, shiftKey = false) {
    const next = new Set(selectedUUIDs.value)

    if (shiftKey && lastClickedUUID && lastClickedUUID !== uuid) {
      const list = conversationsList.value
      const lastIdx = list.findIndex(c => c.uuid === lastClickedUUID)
      const curIdx = list.findIndex(c => c.uuid === uuid)
      if (lastIdx !== -1 && curIdx !== -1) {
        const start = Math.min(lastIdx, curIdx)
        const end = Math.max(lastIdx, curIdx)
        for (let i = start; i <= end; i++) {
          next.add(list[i].uuid)
        }
      }
    } else {
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
    }

    lastClickedUUID = uuid
    selectedUUIDs.value = next
  }

  function selectAll () {
    selectedUUIDs.value = new Set(conversationsList.value.map(c => c.uuid))
  }

  function clearSelection () {
    selectedUUIDs.value = new Set()
    lastClickedUUID = null
  }

  function isSelected (uuid) {
    return selectedUUIDs.value.has(uuid)
  }

  // TODO: Move to constants.
  const sortFieldMap = {
    oldest: {
      model: 'conversations',
      field: 'last_message_at',
      order: 'asc'
    },
    newest: {
      model: 'conversations',
      field: 'last_message_at',
      order: 'desc'
    },
    started_first: {
      model: 'conversations',
      field: 'created_at',
      order: 'asc'
    },
    started_last: {
      model: 'conversations',
      field: 'created_at',
      order: 'desc'
    },
    waiting_longest: {
      model: 'conversations',
      field: 'waiting_since',
      order: 'asc'
    },
    next_sla_target: {
      model: 'conversations',
      field: 'next_sla_deadline_at',
      order: 'asc'
    },
    priority_first: {
      model: 'conversations',
      field: 'priority_id',
      order: 'desc'
    }
  }

  const sortFieldI18nKeys = {
    oldest: 'conversation.sort.oldestActivity',
    newest: 'conversation.sort.newestActivity',
    started_first: 'conversation.sort.startedFirst',
    started_last: 'conversation.sort.startedLast',
    waiting_longest: 'conversation.sort.waitingLongest',
    next_sla_target: 'conversation.sort.nextSLATarget',
    priority_first: 'conversation.sort.priorityFirst'
  }

  const persistedListStatus = useStorage('conversationListStatus', CONVERSATION_DEFAULT_STATUSES.OPEN)
  const persistedListSortField = useStorage('conversationListSortField', 'newest')
  // The inbox chip picked above the list ({ id, name, channel }), kept across reloads like WhatsApp's chips.
  const persistedListInbox = useStorage('conversationListInbox', null, undefined, {
    serializer: { read: (v) => (v ? JSON.parse(v) : null), write: (v) => JSON.stringify(v) }
  })
  if (!sortFieldMap[persistedListSortField.value]) {
    persistedListSortField.value = 'newest'
  }

  let typingTimeout = null
  const typingByUUID = reactive({})
  const typingTimeoutsByUUID = new Map()

  const conversations = reactive({
    data: [],
    listType: null,
    // One flat list like WhatsApp: every status, latest activity first.
    status: '',
    // The chip above the list, one at a time as in WhatsApp: an inbox, { id, name, channel }, only what is unread, or
    // the list of listType, teamID and viewID.
    inbox: persistedListInbox.value,
    unreadOnly: false,
    sortField: 'newest',
    listFilters: [],
    viewID: 0,
    teamID: 0,
    loading: false,
    fetching: false,
    initialized: false,
    page: 1,
    // Loaded rows that left the server's list since, by a change of marks: the ones after them moved up.
    left: 0,
    hasMore: false,
    total: 0,
    errorMessage: '',
    // The last request failed with rows already shown: scrolling does not ask again by itself.
    fetchFailed: false
  })

  const conversation = reactive({
    data: null,
    loading: false,
    errorMessage: '',
    isTyping: false
  })

  const messages = reactive({
    data: new MessageCache(),
    pending: new Map(),
    fetchingLatest: false,
    loading: false,
    fetching: false,
    page: 1,
    // To trigger reactivity on the messages cache, simpler than making MessageCache reactive.
    version: 0,
  })

  // The messages on their way of each conversation, the newest last.
  const sending = reactive(new Map())

  // Convos whose message cache is stale; drained lazily by fetchMessages on next open.
  let staleConversationUUIDs = new Set()
  let messageCacheGeneration = 0
  const messageLoadingGuards = new Set()
  const CONVERSATION_CACHE_MAX = 50
  const conversationDataCache = new Map()

  function cacheConversationData (uuid, data) {
    if (!uuid || !data) return
    if (conversationDataCache.has(uuid)) conversationDataCache.delete(uuid)
    conversationDataCache.set(uuid, data)
    while (conversationDataCache.size > CONVERSATION_CACHE_MAX) {
      const oldest = conversationDataCache.keys().next().value
      if (oldest === conversation.data?.uuid) break
      conversationDataCache.delete(oldest)
    }
  }
  // Bumped on resetConversations() so in-flight requests can drop stale responses.
  let contextSeq = 0
  const emitter = useEmitter()

  const incrementMessageVersion = () => setTimeout(() => messages.version++, 0)

  function setListStatus (status, fetch = true) {
    conversations.status = status
    // Views clear the status, so only a real selection updates the remembered one.
    if (status) {
      persistedListStatus.value = status
    }
    if (fetch) reloadConversationsList()
  }

  const getListStatus = computed(() => {
    return conversations.status
  })

  function setListSortField (field) {
    if (conversations.sortField === field) return
    conversations.sortField = field
    persistedListSortField.value = field
    reloadConversationsList()
  }

  const getListSortField = computed(() => {
    const i18n = getI18n()
    const t = i18n?.global?.t || ((key) => key.split('.').pop())
    return t(sortFieldI18nKeys[conversations.sortField])
  })


  async function fetchStatuses () {
    if (statuses.value.length > 0) return
    try {
      const response = await api.getStatuses()
      statuses.value = response.data.data.map(status => ({
        ...status,
        id: status.id.toString()
      }))
      // A remembered status can point at one that has since been deleted.
      if (conversations.status && !statuses.value.some(s => s.name === conversations.status)) {
        setListStatus(CONVERSATION_DEFAULT_STATUSES.OPEN)
      }
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  async function fetchPriorities () {
    if (priorities.value.length > 0) return
    try {
      const response = await api.getPriorities()
      priorities.value = response.data.data.map(priority => ({
        ...priority,
        id: priority.id.toString()
      }))
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  function matchesAssignmentScope (conv) {
    switch (conversations.listType) {
      case CONVERSATION_LIST_TYPE.ASSIGNED:
        return conv.assigned_user_id === userStore.userID
      case CONVERSATION_LIST_TYPE.UNASSIGNED:
        return !conv.assigned_user_id && !conv.assigned_team_id
      case CONVERSATION_LIST_TYPE.TEAM_UNASSIGNED:
        return Number(conv.assigned_team_id) === Number(conversations.teamID) && !conv.assigned_user_id
      case CONVERSATION_LIST_TYPE.ALL:
      case CONVERSATION_LIST_TYPE.FAVORITES:
      case CONVERSATION_LIST_TYPE.ARCHIVED:
        return canRead(conv)
      default:
        return null
    }
  }

  // The server's rule. It also tells who loses sight of a conversation given to someone else, which then leaves the list.
  function canRead ({ assigned_user_id: agentID, assigned_team_id: teamID }) {
    const { can, teams, userID } = userStore
    if (can(perms.CONVERSATIONS_READ_ALL)) return true
    if (agentID && agentID === userID && can(perms.CONVERSATIONS_READ_ASSIGNED)) return true
    if (!teamID) return !agentID && can(perms.CONVERSATIONS_READ_UNASSIGNED)
    return teams.some((team) => team.id === teamID) &&
      (can(perms.CONVERSATIONS_READ_TEAM_ALL) || (!agentID && can(perms.CONVERSATIONS_READ_TEAM_INBOX)))
  }

  // Only the server knows what a saved view or the mentions hold.
  const isServerList = () =>
    [CONVERSATION_LIST_TYPE.VIEW, CONVERSATION_LIST_TYPE.MENTIONED].includes(conversations.listType)

  function belongsToList (conv) {
    const matched = matchesAssignmentScope(conv)
    return (
      (matched === null ? true : matched) &&
      matchesListMarks(conv) &&
      matchesListInbox(conv) &&
      matchesListUnread(conv)
    )
  }

  // What the agent archived is only in its own list. Until the marks are read, the server's answer is what counts.
  function matchesListMarks ({ uuid }) {
    const { favorite, archived } = marksOf(uuid)
    switch (conversations.listType) {
      case CONVERSATION_LIST_TYPE.ALL:
        return !archived
      case CONVERSATION_LIST_TYPE.FAVORITES:
        return !marks.value || (!!favorite && !archived)
      case CONVERSATION_LIST_TYPE.ARCHIVED:
        return !marks.value || !!archived
      default:
        return true
    }
  }

  // The open conversation stays in the list of the unread ones after it is read, as in WhatsApp.
  function matchesListUnread (conv) {
    return !conversations.unreadOnly || conv.unread_message_count > 0 || conv.uuid === conversation.data?.uuid
  }

  // List rows and live pushes carry the inbox's name and channel, not its id.
  function matchesListInbox (conv) {
    const inbox = conversations.inbox
    if (!inbox) return true
    if (conv.inbox_id) return Number(conv.inbox_id) === Number(inbox.id)
    return conv.inbox_name === inbox.name && conv.inbox_channel === inbox.channel
  }

  const inboxFilter = (inbox) => ({
    model: 'conversations',
    field: 'inbox_id',
    operator: 'equals',
    value: String(inbox.id)
  })

  // inbox: { id, name, channel } or null for every conversation. Changing it reloads the list from the first page.
  function setListInbox (inbox, fetch = true) {
    setListChip({ inbox }, fetch)
  }

  function showFavorites () {
    setListChip({ listType: CONVERSATION_LIST_TYPE.FAVORITES })
  }

  function showUnreadOnly () {
    setListChip({ unreadOnly: true })
  }

  // One of the lists of useConversationLists: { type, teamID, viewID }, its type one of CONVERSATION_LIST_TYPE.
  function showList ({ type, teamID, viewID }) {
    setListChip({ listType: type, teamID, viewID })
  }

  // What the chips above the list choose is one thing at a time, as in WhatsApp: whatever is not given goes back to all.
  function setListChip (
    { inbox = null, unreadOnly = false, listType = CONVERSATION_LIST_TYPE.ALL, teamID = 0, viewID = 0 },
    fetch = true
  ) {
    const next = inbox ? { id: Number(inbox.id), name: inbox.name, channel: inbox.channel } : null
    const chosen = { unreadOnly, listType, teamID: Number(teamID), viewID: Number(viewID) }
    const changed =
      Number(conversations.inbox?.id || 0) !== Number(next?.id || 0) ||
      Object.entries(chosen).some(([key, value]) => conversations[key] !== value)
    Object.assign(conversations, chosen, { inbox: next })
    persistedListInbox.value = next
    if (fetch && changed) reloadConversationsList()
  }

  function reloadConversationsList () {
    resetConversations()
    reFetchConversationsList()
  }

  function compareRows (a, b) {
    // The agent's pinned conversations stay on top, as WhatsApp keeps pinned chats.
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
    const field = sortFieldMap[conversations.sortField]?.field
    if (!a[field] && !b[field]) return 0
    if (!a[field]) return 1       // null goes last
    if (!b[field]) return -1
    const order = sortFieldMap[conversations.sortField]?.order
    return order === 'asc'
      ? new Date(a[field]) - new Date(b[field])
      : new Date(b[field]) - new Date(a[field])
  }

  const conversationsList = computed(() => {
    if (!conversations.data) return []
    return conversations.data.filter(isInCurrentList).sort(compareRows)
  })

  const currentConversationHasMoreMessages = computed(() => {
    return messages.data.hasMore(conversation.data?.uuid)
  })

  const conversationMessages = computed(() => {
    return messages.data.getAllPagesMessages(conversation.data?.uuid)
  })

  function applyConversationRead (state) {
    const { conversation_uuid: uuid, last_seen_at: lastSeenAt, read_version: readVersion, is_unread: isUnread } = state
    const previous = readStates.get(uuid)
    if (previous && readVersion <= previous.read_version) return
    readStates.set(uuid, state)
    notificationStore.refreshConversationRead(uuid)
    const row = conversations.data.find(conv => conv.uuid === uuid)
    if (row && isUnread) {
      setRowUnread(row, Math.max(1, row.unread_message_count || 0))
    } else if (row && Date.parse(row.last_message_at) <= Date.parse(lastSeenAt)) {
      setRowUnread(row, 0)
    }
    refreshSidebarCounts()
  }

  // The count of unread conversations follows at once what is on screen. The server's own count comes right after.
  function setRowUnread (row, count) {
    const rose = Math.sign(count) - Math.sign(row.unread_message_count || 0)
    row.unread_message_count = count
    sidebarCounts.unread = Math.max(0, sidebarCounts.unread + rose)
  }

  async function markAsUnread (uuid) {
    try {
      const response = await api.markConversationAsUnread(uuid)
      applyConversationRead(response.data.data)
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  // Pins are the agent's own: the row and the agent's other tabs follow the server's answer.
  function applyConversationPin ({ conversation_uuid: uuid, pinned }) {
    const row = conversations.data?.find(conv => conv.uuid === uuid)
    if (row) row.pinned = pinned
  }

  async function setPinned (uuid, pinned) {
    const row = conversations.data?.find(conv => conv.uuid === uuid)
    const previous = row?.pinned
    if (row) row.pinned = pinned
    try {
      const response = await api.pinConversation(uuid, { pinned })
      applyConversationPin(response.data.data)
    } catch (error) {
      if (row) row.pinned = previous
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  // What the agent marked on the conversations, by uuid, only for themselves: { favorite, archived, muted_until }.
  // Null until it is read.
  const marks = ref(null)
  const marksOf = (uuid) => marks.value?.[uuid] || {}
  const isMuted = (uuid) => Date.parse(marksOf(uuid).muted_until) > Date.now()
  const archivedCount = computed(() => Object.values(marks.value || {}).filter(({ archived }) => archived).length)

  async function fetchConversationMarks () {
    if (!userStore.can(perms.CONVERSATIONS_READ)) return
    try {
      const response = await api.getConversationMarks()
      marks.value = Object.fromEntries(response.data.data.map((mark) => [mark.conversation_uuid, mark]))
    } catch {
      // The lists still come right from the server; the next connection asks again.
    }
  }

  function applyConversationMarks (state) {
    const { conversation_uuid: uuid } = state
    const row = conversations.data?.find(conv => conv.uuid === uuid)
    const wasListed = !!row && isInCurrentList(row)
    marks.value = { ...marks.value, [uuid]: state }
    if (wasListed && !isInCurrentList(row)) {
      conversations.left++
      conversations.total = Math.max(0, conversations.total - 1)
    }
  }

  // changes: { favorite, archived, mute }, as the server takes them.
  async function setMarks (uuid, changes) {
    try {
      const response = await api.markConversation(uuid, changes)
      applyConversationMarks(response.data.data)
      if ('archived' in changes) {
        if (changes.archived) applyConversationPin({ conversation_uuid: uuid, pinned: false })
        fetchSidebarCounts({ force: true })
      }
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  // Blocks the contact of a conversation, or takes the block off. The server tells no one, so the rows are changed here.
  async function setContactBlocked (contactID, blocked) {
    await api.blockContact(contactID, { enabled: !blocked })
    const shown = [...(conversations.data || []), conversation.data].filter(conv => conv?.contact?.id === contactID)
    for (const { contact } of shown) contact.enabled = !blocked
  }

  // Drops a deleted conversation from the list and closes it when it is open.
  function removeConversation (uuid) {
    const index = conversations.data?.findIndex(conv => conv.uuid === uuid) ?? -1
    if (index !== -1) {
      if (isInCurrentList(conversations.data[index])) {
        conversations.total = Math.max(0, conversations.total - 1)
      }
      conversations.data.splice(index, 1)
    }
    if (selectedUUIDs.value.has(uuid)) {
      const next = new Set(selectedUUIDs.value)
      next.delete(uuid)
      selectedUUIDs.value = next
    }
    const route = router.currentRoute.value
    if (route.params.uuid === uuid && typeof route.name === 'string') {
      const params = { ...route.params }
      delete params.uuid
      router.replace({ name: route.name.replace(/-conversation$/, ''), params })
    }
    fetchSidebarCounts({ force: true })
  }

  async function deleteConversation (uuid) {
    await api.deleteConversation(uuid)
    removeConversation(uuid)
  }

  // Assigns from the list row, which may not be the open conversation.
  async function assignConversation (uuid, type, assigneeId) {
    try {
      if (assigneeId === null) {
        await api.removeAssignee(uuid, type)
      } else {
        await api.updateAssignee(uuid, type, { assignee_id: assigneeId })
      }
      const targets = [conversations.data?.find(conv => conv.uuid === uuid)]
      if (conversation.data?.uuid === uuid) targets.push(conversation.data)
      for (const conv of targets.filter(Boolean)) {
        // The server clears the agent when the team changes.
        if (type === 'team' && Number(conv.assigned_team_id) !== Number(assigneeId)) {
          conv.assigned_user_id = null
        }
        conv[`assigned_${type}_id`] = assigneeId
      }
      fetchSidebarCounts({ force: true })
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  function incrementUnread (uuid, createdAt) {
    if (Date.parse(createdAt) <= Date.parse(readStates.get(uuid)?.last_seen_at)) return
    const row = conversations.data.find(c => c.uuid === uuid)
    if (row) setRowUnread(row, Math.min((row.unread_message_count || 0) + 1, MAX_UNREAD_COUNT))
    refreshSidebarCounts()
  }

  const currentContactName = computed(() => {
    if (!conversation.data?.contact) return ''
    return conversation.data?.contact.first_name + ' ' + conversation.data?.contact.last_name
  })

  function getContactFullName (uuid) {
    if (conversations?.data) {
      const conv = conversations.data.find(conv => conv.uuid === uuid)
      return conv ? `${conv.contact.first_name} ${conv.contact.last_name}` : ''
    }
  }

  const current = computed(() => {
    return conversation.data || {}
  })

  // The last conversation stays loaded after it is left: open is the one on screen, which shortcuts and commands act on.
  const isConversationOpen = computed(() => {
    return !!conversation.data?.uuid && isViewingConversation(conversation.data.uuid)
  })

  watchEffect(async () => {
    const _ = messages.version // eslint-disable-line no-unused-vars
    const conv = conversation.data
    const msgData = messages.data
    const inboxEmail = extractEmailAddress(conv?.inbox_mail)

    // Recipients only exist for email conversations.
    if (conv && conv.inbox_channel !== 'email') {
      currentTo.value = []
      currentCC.value = []
      currentBCC.value = []
      currentFrom.value = ''
      currentFromOptions.value = []
      return
    }

    if (!conv || !msgData || !inboxEmail) {
      currentFrom.value = ''
      currentFromOptions.value = []
      return
    }

    const aliases = Array.isArray(conv.inbox_aliases) ? conv.inbox_aliases : []
    const receivingAddresses = [inboxEmail, ...aliases.map(alias => alias.email)].filter(Boolean)
    const senders = sendableAddresses(conv.inbox_mail, aliases)
    currentFromOptions.value = senders

    // Skip automated messages (auto-replies, CSAT) so the prefill reflects the last human-driven recipients.
    const latestMessage = msgData.getLatestMessage(conv.uuid, ['incoming', 'outgoing'], true, true)
    if (!latestMessage) {
      currentTo.value = []
      currentCC.value = []
      currentBCC.value = []
      currentFrom.value = senders[0] || ''
      return
    }

    const lastSent = msgData.getLatestMessage(conv.uuid, ['outgoing'], true, false)
    currentFrom.value = resolveEmailSender(lastSent || latestMessage, senders)
    const { to, cc, bcc } = computeRecipientsFromMessage(
      latestMessage,
      conv.contact?.email || '',
      [...receivingAddresses, conv?.inbox_reply_to].filter(Boolean)
    )
    currentTo.value = to
    currentCC.value = cc
    currentBCC.value = bcc
  })

  function resetTypingState () {
    conversation.isTyping = false
    if (typingTimeout) {
      clearTimeout(typingTimeout)
      typingTimeout = null
    }
  }

  function rememberAssignee (conv) {
    if (conv.assignee?.id > 0) usersStore.upsertUsers([conv.assignee])
  }

  async function fetchConversation (uuid) {
    const cached = conversationDataCache.get(uuid)
    if (cached) {
      conversation.data = cached
      conversation.errorMessage = ''
      resetTypingState()
      subscribeToConversation(uuid)
      silentRefetchConversation(uuid)
      return
    }
    conversation.errorMessage = ''
    const guard = delayedLoading(conversation, 'loading')
    try {
      const resp = await api.getConversation(uuid)
      rememberAssignee(resp.data.data)
      conversation.data = resp.data.data
      resetTypingState()
      subscribeToConversation(uuid)
      cacheConversationData(uuid, conversation.data)
    } catch (error) {
      const { message, canceled } = handleHTTPError(error)
      // Leaving the previous conversation on screen would have the agent answer the wrong person.
      if (!canceled) {
        conversation.data = null
        conversation.errorMessage = message
      }
    } finally {
      guard.release()
    }
  }

  async function silentRefetchConversation (uuid) {
    try {
      const resp = await api.getConversation(uuid)
      if (conversation.data?.uuid === uuid) {
        rememberAssignee(resp.data.data)
        deepMerge(conversation.data, resp.data.data)
        cacheConversationData(uuid, conversation.data)
      }
    } catch (error) {
      console.warn('silent conversation refetch failed', error)
    }
  }

  const hasPendingMessages = computed(() => [...messages.pending.values()].includes(conversation.data?.uuid))

  function clearPendingMessages (uuid) {
    for (const [messageUUID, conversationUUID] of messages.pending) {
      if (conversationUUID === uuid && messages.data.hasMessage(uuid, messageUUID)) messages.pending.delete(messageUUID)
    }
  }

  async function fetchMessages (uuid, fetchNextPage = false) {
    const generation = messageCacheGeneration
    if (staleConversationUUIDs.has(uuid) && messages.data.getLastFetchedPage(uuid) > 0) {
      messages.fetchingLatest = true
      try {
        const response = await api.getConversationMessages(uuid, { page: 1, page_size: MESSAGE_LIST_PAGE_SIZE })
        if (generation !== messageCacheGeneration) return
        const { results = [], total_pages: totalPages } = response.data?.data || {}
        const missed = results.filter(m => !messages.data.hasMessage(uuid, m.uuid))
        if (missed.length === MESSAGE_LIST_PAGE_SIZE) {
          // There may be more between this page and the cached messages: the history starts over from here.
          messages.data.restart(uuid)
          messages.data.addMessages(uuid, results, 1, totalPages)
        } else {
          missed.forEach(m => messages.data.addMessage(uuid, m))
        }
        const lastAdded = missed.at(-1)
        staleConversationUUIDs.delete(uuid)
        clearPendingMessages(uuid)
        if (lastAdded) {
          incrementMessageVersion()
          setTimeout(() => {
            emitter.emit(EMITTER_EVENTS.NEW_MESSAGE, { conversation_uuid: uuid, message: lastAdded })
          }, 100)
        }
      } catch (error) {
        if (generation !== messageCacheGeneration) return
        emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
          variant: 'destructive',
          description: handleHTTPError(error).message
        })
      } finally {
        if (generation === messageCacheGeneration) messages.fetchingLatest = false
      }
    }

    if (!fetchNextPage && messages.data.getLastFetchedPage(uuid) > 0) {
      return
    }

    const guard = fetchNextPage || messages.data.hasConversation(uuid) ? null : delayedLoading(messages, 'loading')
    if (guard) messageLoadingGuards.add(guard)
    messages.fetching = true
    const page = messages.data.getLastFetchedPage(uuid) + 1
    try {
      const response = await api.getConversationMessages(uuid, { page, page_size: MESSAGE_LIST_PAGE_SIZE })
      if (generation !== messageCacheGeneration) return
      const result = response.data?.data || {}
      messages.data.addMessages(uuid, result.results || [], result.page, result.total_pages)
      clearPendingMessages(uuid)
      incrementMessageVersion()
    } catch (error) {
      if (generation !== messageCacheGeneration) return
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    } finally {
      if (guard) messageLoadingGuards.delete(guard)
      if (generation === messageCacheGeneration) {
        if (guard) guard.release()
        messages.fetching = false
      }
    }
  }

  // Keeps abandoned reply requests blocking reads until history recovery or replacement requests resolve them.
  async function refreshMessagesAfterReconnect () {
    const generation = ++messageCacheGeneration
    const abandoned = [...messages.pending]
    for (const guard of messageLoadingGuards) guard.cancel()
    messageLoadingGuards.clear()
    messages.loading = false
    messages.fetching = false
    messages.fetchingLatest = false
    messages.data.invalidate()
    staleConversationUUIDs.clear()
    incrementMessageVersion()
    const uuid = router.currentRoute.value.params.uuid || conversation.data?.uuid
    if (uuid) await fetchMessages(uuid)
    if (generation !== messageCacheGeneration) return
    const failed = uuid && messages.data.getLastFetchedPage(uuid) === 0
    const retries = []
    for (const [messageUUID, conversationUUID] of abandoned) {
      if (failed && conversationUUID === uuid && !messages.data.hasMessage(uuid, messageUUID)) {
        retries.push(fetchMessage(uuid, messageUUID))
      } else {
        messages.pending.delete(messageUUID)
      }
    }
    await Promise.all(retries)
  }

  async function fetchNextMessages () {
    return fetchMessages(conversation.data.uuid, true)
  }

  async function fetchMessage (conversationUUID, messageUUID) {
    const generation = messageCacheGeneration
    messages.pending.set(messageUUID, conversationUUID)
    try {
      const response = await api.getConversationMessage(conversationUUID, messageUUID)
      if (generation !== messageCacheGeneration) return
      if (response?.data?.data) {
        const newMsg = response.data.data
        messages.data.addMessage(conversationUUID, newMsg)
        messages.pending.delete(messageUUID)
        incrementMessageVersion()
        return newMsg
      }
    } catch (error) {
      if (generation !== messageCacheGeneration) return
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
    staleConversationUUIDs.add(conversationUUID)
    const isCurrent = conversation.data?.uuid === conversationUUID
    if (isCurrent) await fetchMessages(conversationUUID)
    if (generation !== messageCacheGeneration) return
    if (!isCurrent || !staleConversationUUIDs.has(conversationUUID)) messages.pending.delete(messageUUID)
    return messages.data.getAllPagesMessages(conversationUUID).find(message => message.uuid === messageUUID)
  }

  async function deleteMessage (conversationUUID, messageUUID) {
    try {
      const resp = await api.deleteMessage(conversationUUID, messageUUID)
      const deletedText = resp.data.data.content
      const existing = messages.data.getAllPagesMessages(conversationUUID).find(m => m.uuid === messageUUID)
      messages.data.updateMessage(conversationUUID, messageUUID, {
        content: deletedText,
        text_content: deletedText,
        meta: { ...(existing?.meta || {}), deleted_at: new Date().toISOString() }
      })
      incrementMessageVersion()
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  function fetchNextConversations () {
    if (conversations.fetching || !conversations.hasMore) return
    // What was read since then left the server's list of the unread ones, and the rest moved up.
    const page = conversations.unreadOnly
      ? Math.floor(conversations.data.filter(conv => conv.unread_message_count > 0).length / CONV_LIST_PAGE_SIZE) + 1
      : Math.floor((conversations.page * CONV_LIST_PAGE_SIZE - conversations.left) / CONV_LIST_PAGE_SIZE) + 1
    fetchConversationsList(false, conversations.listType, conversations.teamID, conversations.listFilters, conversations.viewID, page)
  }

  function reFetchConversationsList (showLoader = true) {
    fetchConversationsList(showLoader, conversations.listType, conversations.teamID, conversations.listFilters, conversations.viewID, conversations.page)
  }

  async function fetchFirstPageConversations () {
    await fetchConversationsList(false, conversations.listType, conversations.teamID, conversations.listFilters, conversations.viewID, 1)
  }

  async function fetchConversationsList (showLoader = true, listType = null, teamID = 0, filters = [], viewID = 0, page = 0) {
    if (!listType) return
    if (conversations.listType !== listType || conversations.teamID !== teamID || conversations.viewID !== viewID) {
      resetConversations()
    }
    conversations.listType = listType
    if (teamID) conversations.teamID = teamID
    if (viewID) conversations.viewID = viewID
    if (conversations.status) {
      filters = filters.filter(f => f.model !== 'conversation_statuses')
      filters.push({
        model: 'conversation_statuses',
        field: 'name',
        operator: 'equals',
        value: conversations.status
      })
    }
    conversations.listFilters = filters
    const guard = showLoader ? delayedLoading(conversations, 'loading') : null
    conversations.fetching = true
    conversations.fetchFailed = false
    if (page === 0) page = conversations.page
    const seq = contextSeq
    const isStale = () => seq !== contextSeq
    try {
      conversations.errorMessage = ''
      // The inbox chip is added per request, so a view's own filters stay as they are.
      const requestFilters = conversations.inbox ? [...filters, inboxFilter(conversations.inbox)] : filters
      const response = await makeConversationListRequest(listType, teamID, viewID, requestFilters, page)
      if (isStale()) return
      processConversationListResponse(response)
    } catch (error) {
      if (isStale()) return
      if (conversations.data.length === 0) {
        conversations.errorMessage = handleHTTPError(error).message
        conversations.total = 0
      } else {
        conversations.fetchFailed = true
      }
    } finally {
      if (guard) {
        if (isStale()) guard.cancel()
        else guard.release()
      }
      if (!isStale()) {
        conversations.initialized = true
        conversations.fetching = false
      }
    }
  }

  async function makeConversationListRequest (listType, teamID, viewID, filters, page) {
    filters = filters.length > 0 ? JSON.stringify(filters) : []
    switch (listType) {
      case CONVERSATION_LIST_TYPE.ASSIGNED:
        return await api.getAssignedConversations({
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order,
          filters
        })
      case CONVERSATION_LIST_TYPE.UNASSIGNED:
        return await api.getUnassignedConversations({
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order,
          filters
        })
      case CONVERSATION_LIST_TYPE.ALL:
      case CONVERSATION_LIST_TYPE.FAVORITES:
      case CONVERSATION_LIST_TYPE.ARCHIVED:
        return await api.getAllConversations({
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order,
          filters,
          ...(conversations.unreadOnly && { unread: true }),
          ...(listType === CONVERSATION_LIST_TYPE.FAVORITES && { favorites: true }),
          ...(listType === CONVERSATION_LIST_TYPE.ARCHIVED && { archived: true })
        })
      case CONVERSATION_LIST_TYPE.TEAM_UNASSIGNED:
        return await api.getTeamUnassignedConversations(teamID, {
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order,
          filters
        })
      case CONVERSATION_LIST_TYPE.VIEW:
        return await api.getViewConversations(viewID, {
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order
        })
      case CONVERSATION_LIST_TYPE.MENTIONED:
        return await api.getMentionedConversations({
          page: page,
          page_size: CONV_LIST_PAGE_SIZE,
          order_by: sortFieldMap[conversations.sortField].model + "." + sortFieldMap[conversations.sortField].field,
          order: sortFieldMap[conversations.sortField].order,
          filters
        })
      default:
        throw new Error('Invalid conversation list type: ' + listType)
    }
  }

  // Drops the rows past the pages loaded so far: the last ones as the list shows them, which scrolling loads again.
  function trimListToCurrentPage () {
    // The open conversation stays among the unread ones after it is read, but is not in the pages of the server.
    const extra = conversations.unreadOnly
      ? conversations.data.filter(conv => !(conv.unread_message_count > 0) && isInCurrentList(conv)).length
      : 0
    const maxLen = conversations.page * CONV_LIST_PAGE_SIZE + extra
    if (conversations.data.length <= maxLen) return
    const ordered = [...conversations.data].sort(
      (a, b) => isInCurrentList(b) - isInCurrentList(a) || compareRows(a, b)
    )
    const kept = new Set(ordered.slice(0, maxLen).map(conv => conv.uuid))
    conversations.data = conversations.data.filter(conv => kept.has(conv.uuid))
    conversations.hasMore = true
  }

  function mergeIntoList (uuid, payload) {
    const existing = conversations.data?.find(c => c.uuid === uuid)
    if (existing) deepMerge(existing, payload)
    return existing
  }

  function processConversationListResponse (response) {
    const apiResponse = response.data.data
    const newConversations = []
    for (const conv of apiResponse.results) {
      rememberAssignee(conv)
      if (!mergeIntoList(conv.uuid, conv)) newConversations.push(conv)
    }
    // On its only page loaded, what no longer comes has left a list that the server decides.
    if (isServerList() && apiResponse.page === 1 && conversations.page === 1) {
      const listed = new Set(apiResponse.results.map(conv => conv.uuid))
      conversations.data = conversations.data.filter(conv => listed.has(conv.uuid) || conv.uuid === conversation.data?.uuid)
    }
    // Reading again the page the rows moved up into brings the ones that were missing.
    if (conversations.left) {
      conversations.left = Math.max(0, (conversations.page - apiResponse.page) * CONV_LIST_PAGE_SIZE)
    }
    conversations.page = Math.max(conversations.page, apiResponse.page)
    conversations.hasMore = apiResponse.total_pages > conversations.page
    if (!conversations.data) conversations.data = []
    if (apiResponse.page === 1) {
      conversations.data.unshift(...newConversations)
    } else {
      conversations.data.push(...newConversations)
    }
    conversations.total = apiResponse.total

    trimListToCurrentPage()

    // Re-check document.hidden in case the user returned while the refresh was in flight.
    if (pendingNotificationUUIDs.size > 0) {
      let shouldPlay = false
      for (const uuid of pendingNotificationUUIDs) {
        if (isConversationInList(uuid)) {
          shouldPlay = true
        }
      }
      pendingNotificationUUIDs.clear()
      if (shouldPlay && document.hidden) {
        playNotificationSound()
      }
    }
  }

  // Resolve to whether the server took the change, so that the field that asked for it can go back.
  // Shows a change to the open conversation at once, and takes it back if the server refuses it.
  async function changeOpenConversation (changes, save) {
    const conv = conversation.data
    const previous = Object.fromEntries(Object.keys(changes).map(field => [field, conv[field]]))
    Object.assign(conv, changes)
    try {
      await save(conv.uuid)
      return true
    } catch (error) {
      Object.assign(conv, previous)
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
      return false
    }
  }

  // Takes one of priorityOptions.
  function updatePriority ({ name, value }) {
    return changeOpenConversation({ priority: name, priority_id: value }, uuid =>
      api.updateConversationPriority(uuid, { priority: name })
    )
  }

  async function updateStatus (uuid, v) {
    if (!uuid) return
    const isCurrent = () => conversation.data?.uuid === uuid
    const previous = isCurrent() ? conversation.data.status : null
    if (isCurrent()) conversation.data.status = v
    try {
      await api.updateConversationStatus(uuid, { status: v })
      notificationStore.markAssignmentAsReadForConversation(uuid)
      fetchSidebarCounts({ force: true })
    } catch (error) {
      if (previous !== null && isCurrent()) conversation.data.status = previous
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  async function snoozeConversation (snoozeDuration) {
    try {
      await api.updateConversationStatus(conversation.data.uuid, { status: CONVERSATION_DEFAULT_STATUSES.SNOOZED, snoozed_until: snoozeDuration })
      fetchSidebarCounts({ force: true })
    } catch (error) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
    }
  }

  function applyTagsLocally (uuid, action, tags) {
    const targets = []
    const listConv = conversations.data?.find(c => c.uuid === uuid)
    if (listConv) targets.push(listConv)
    if (conversation.data?.uuid === uuid) targets.push(conversation.data)

    for (const conv of targets) {
      if (!Array.isArray(conv.tags)) conv.tags = []
      if (action === TAG_ACTION.ADD) {
        for (const t of tags) {
          if (!conv.tags.includes(t)) conv.tags.push(t)
        }
      } else if (action === TAG_ACTION.SET) {
        conv.tags = [...tags]
      } else if (action === TAG_ACTION.REMOVE) {
        conv.tags = conv.tags.filter(t => !tags.includes(t))
      }
    }
  }

  async function updateConversationTags (uuid, action, tags) {
    const source = conversation.data?.uuid === uuid
      ? conversation.data
      : conversations.data?.find(c => c.uuid === uuid)
    const previous = source ? [...(source.tags || [])] : null
    applyTagsLocally(uuid, action, tags)
    try {
      await api.upsertTags(uuid, { action, tags })
    } catch (error) {
      if (previous) applyTagsLocally(uuid, TAG_ACTION.SET, previous)
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(error).message
      })
      throw error
    }
  }

  async function updateAssignee (type, { assignee_id }) {
    const changes = { [`assigned_${type}_id`]: assignee_id }
    // Backend clears the user assignee when the team changes.
    if (type === 'team' && Number(conversation.data.assigned_team_id) !== Number(assignee_id)) {
      changes.assigned_user_id = null
    }
    const saved = await changeOpenConversation(changes, uuid => api.updateAssignee(uuid, type, { assignee_id }))
    if (saved) fetchSidebarCounts({ force: true })
    return saved
  }

  async function removeAssignee (type) {
    const saved = await changeOpenConversation({ [`assigned_${type}_id`]: null }, uuid => api.removeAssignee(uuid, type))
    if (saved) fetchSidebarCounts({ force: true })
    return saved
  }

  async function updateAssigneeLastSeen (uuid, messageUUID) {
    if (!isViewingConversation(uuid)) return
    const response = await api.updateAssigneeLastSeen(uuid, messageUUID)
    applyConversationRead(response.data.data)
  }

  function isConversationInList (uuid) {
    return Boolean(conversations.data?.find(c => c.uuid === uuid))
  }

  const pendingNotificationUUIDs = new Set()

  function addPendingNotification (uuid) {
    pendingNotificationUUIDs.add(uuid)
  }

  // trailing=true: fires one final refresh after a burst so the list converges to latest state.
  const throttledFetchFirstPage = useThrottleFn(fetchFirstPageConversations, 60000, true)

  function refreshConversationList () {
    throttledFetchFirstPage()
  }

  // What the row of a conversation shows of a message written here, until the server's own row comes.
  function lastMessageFields (message) {
    const [file] = message.attachments || []
    return {
      last_message: messagePreview(message),
      last_message_at: message.created_at,
      last_message_sender: message.sender_type,
      last_message_info: {
        uuid: message.uuid,
        type: message.type,
        private: message.private,
        status: 'pending',
        provider_status: '',
        content_type: file?.content_type || '',
        file_name: file?.name || '',
        files: message.attachments?.length || 0
      }
    }
  }

  // As in WhatsApp, a message is already the last one of its conversation while it is on its way.
  function withSending (row) {
    const message = sending.get(row.uuid)?.at(-1)
    return message ? { ...row, ...lastMessageFields(message) } : row
  }

  // The message left the queue: the server has it, or it did not go.
  function stopSending (conversationUUID, tempUUID) {
    const waiting = sending.get(conversationUUID) || []
    const rest = waiting.filter(message => message.uuid !== tempUUID)
    if (rest.length > 0) sending.set(conversationUUID, rest)
    else sending.delete(conversationUUID)
    return waiting.find(message => message.uuid === tempUUID)
  }

  async function updateConversationMessage (message) {
    const echoId = message.echo_id
    if (echoId && messages.data.hasMessage(message.conversation_uuid, echoId)) {
      replacePendingMessage(message.conversation_uuid, echoId, {
        uuid: message.uuid,
        id: message.id,
        created_at: message.created_at
      })
      return
    }

    if (conversation.data?.uuid !== message.conversation_uuid) {
      // Lazy invalidation: refresh the cache when the user next opens this convo, not on every WS event.
      if (messages.data.hasConversation(message.conversation_uuid)) {
        staleConversationUUIDs.add(message.conversation_uuid)
      }
      return
    }

    if (!messages.data.hasMessage(message.conversation_uuid, message.uuid)) {
      if (message.type === 'activity') {
        const activityMessage = {
          uuid: message.uuid,
          id: message.id,
          conversation_uuid: message.conversation_uuid,
          type: 'activity',
          content: message.preview,
          created_at: message.created_at,
          updated_at: message.created_at,
          sender_type: message.sender_type
        }
        messages.data.addMessage(message.conversation_uuid, activityMessage)
        incrementMessageVersion()
        setTimeout(() => {
          emitter.emit(EMITTER_EVENTS.NEW_MESSAGE, {
            conversation_uuid: message.conversation_uuid,
            message: activityMessage
          })
        }, 100)
        return
      }

      const fetchedMessage = await fetchMessage(message.conversation_uuid, message.uuid)
      if (fetchedMessage) {
        setTimeout(() => {
          emitter.emit(EMITTER_EVENTS.NEW_MESSAGE, {
            conversation_uuid: message.conversation_uuid,
            message: fetchedMessage
          })
        }, 100)
      }
    }
  }

  let pendingMessageSeq = 0
  // The temporary UUIDs whose message the server is known to have.
  const confirmedPending = new Set()

  // What a bubble needs of a file. uploading: still on its way to the server, shown from this computer.
  const pendingAttachment = (file) => ({
    uuid: file.uuid,
    render_key: file.render_key,
    name: file.filename || file.name,
    size: file.size,
    content_type: file.content_type,
    url: file.url,
    disposition: file.disposition,
    uploading: Boolean(file.uploading)
  })

  // The bubble of a message being sent. Whoever sends it takes it away with replacePendingMessage or removePendingMessage.
  function addPendingMessage (conversationUUID, content, isPrivate, author, attachments = [], textContent = '', meta = {}) {
    const tempUUID = `pending-${Date.now()}-${++pendingMessageSeq}`
    const pendingMessage = {
      uuid: tempUUID,
      // Stays fixed when the server uuid replaces the temp one, so the bubble is not re-rendered.
      render_key: tempUUID,
      type: 'outgoing',
      status: 'pending',
      content,
      text_content: textContent,
      content_type: 'html',
      private: isPrivate,
      sender_type: 'agent',
      sender_id: author.id,
      conversation_uuid: conversationUUID,
      created_at: new Date().toISOString(),
      author,
      attachments: attachments.map(pendingAttachment),
      meta
    }
    messages.data.addMessage(conversationUUID, pendingMessage)
    sending.set(conversationUUID, [...(sending.get(conversationUUID) || []), pendingMessage])
    incrementMessageVersion()
    setTimeout(() => {
      emitter.emit(EMITTER_EVENTS.NEW_MESSAGE, {
        conversation_uuid: conversationUUID,
        message: pendingMessage
      })
    }, 0)

    return pendingMessage.uuid
  }

  function replacePendingMessage (conversationUUID, tempUUID, realMessage) {
    confirmedPending.add(tempUUID)
    const sent = stopSending(conversationUUID, tempUUID)
    const row = sent && conversations.data?.find(c => c.uuid === conversationUUID)
    // The server's own row may have come first.
    if (row && !(Date.parse(row.last_message_at) >= Date.parse(realMessage.created_at))) {
      const { uuid, created_at } = realMessage
      Object.assign(row, lastMessageFields({ ...sent, uuid, created_at }))
    }
    if (messages.data.hasMessage(conversationUUID, realMessage.uuid)) {
      messages.data.removeMessage(conversationUUID, tempUUID)
      // Its live event came first and only gave it a name: the answer has the rest, such as that a note was kept.
      messages.data.updateMessage(conversationUUID, realMessage.uuid, realMessage)
    } else {
      messages.data.updateMessage(conversationUUID, tempUUID, realMessage)
    }
    incrementMessageVersion()
  }

  function removePendingMessage (conversationUUID, tempUUID) {
    stopSending(conversationUUID, tempUUID)
    messages.data.removeMessage(conversationUUID, tempUUID)
    incrementMessageVersion()
  }

  // Whether the server has a message being sent whose answer never came: the live connection showed it, or its history has it.
  async function wasPendingDelivered (conversationUUID, tempUUID) {
    if (confirmedPending.has(tempUUID)) return true
    try {
      const response = await api.getConversationMessages(conversationUUID, { page: 1, page_size: MESSAGE_LIST_PAGE_SIZE })
      const stored = response.data?.data?.results?.find(m => m.meta?.echo_id === tempUUID)
      if (!stored) return false
      replacePendingMessage(conversationUUID, tempUUID, stored)
      return true
    } catch {
      return false
    }
  }

  function addNewConversation (conversation) {
    if (!isConversationInList(conversation.uuid)) {
      refreshConversationList()
    }
  }

  function mergeMessageUpdate (data) {
    const { conversation_uuid, uuid, ...fields } = data
    // How far it got shows in the list too, with the conversation open or not.
    const info = conversations.data?.find(c => c.uuid === conversation_uuid)?.last_message_info
    if (info?.uuid === uuid) {
      info.status = fields.status ?? info.status
      info.provider_status = fields.meta?.provider_status ?? info.provider_status
    }
    if (!messages.data.hasMessage(conversation_uuid, uuid)) return false
    messages.data.updateMessage(conversation_uuid, uuid, fields)
    incrementMessageVersion()
    return true
  }

  function canPushInsert (conv) {
    return matchesAssignmentScope(conv) === true
  }

  function isInCurrentList (conv) {
    return (conversations.status === '' || conv.status === conversations.status) && belongsToList(conv)
  }

  // Keeps the list total in step when a live update moves a loaded row into or out of the current list.
  function mergeLiveUpdate (uuid, payload) {
    const existing = conversations.data?.find(c => c.uuid === uuid)
    if (!existing) return null
    const wasListed = isInCurrentList(existing)
    deepMerge(existing, payload)
    const isListed = isInCurrentList(existing)
    if (wasListed !== isListed) {
      conversations.total = Math.max(0, conversations.total + (isListed ? 1 : -1))
    }
    return existing
  }

  function handleConvPush (payload) {
    if (!payload || !payload.uuid) return
    if (isServerList()) refreshConversationList()
    rememberAssignee(payload)
    if (mergeLiveUpdate(payload.uuid, payload)) {
      if (conversation.data?.uuid === payload.uuid) {
        deepMerge(conversation.data, payload)
      }
      return
    }
    if (!canPushInsert(payload)) return
    if (!matchesListInbox(payload)) return
    if (conversations.status !== '' && payload.status !== conversations.status) return
    if (!conversations.data) conversations.data = []
    conversations.data.unshift(payload)
    conversations.total += 1
    trimListToCurrentPage()
  }

  function mergeConversationUpdate (update) {
    if (conversation.data?.uuid === update.uuid) {
      deepMerge(conversation.data, update)
    }
    mergeLiveUpdate(update.uuid, update)
  }

  function mergeContactUpdate (update) {
    const { contact_id, ...fields } = update
    if (conversation.data?.contact_id === contact_id) {
      if (!conversation.data.contact) conversation.data.contact = {}
      deepMerge(conversation.data.contact, fields)
    }
    conversations?.data?.forEach(c => {
      if (c.contact_id === contact_id) {
        if (!c.contact) c.contact = {}
        deepMerge(c.contact, fields)
      }
    })
  }

  function resetConversations () {
    conversations.data = []
    conversations.page = 1
    conversations.left = 0
    conversations.initialized = false
    conversations.fetching = false
    conversations.fetchFailed = false
    conversations.hasMore = false
    conversations.total = 0
    contextSeq++
    pendingNotificationUUIDs.clear()
    clearSelection()
  }

  function setMacro (macro, context) {
    macros.value[context] = macro
  }

  function setMacroActions (actions, context) {
    if (!macros.value[context]) {
      macros.value[context] = {}
    }
    macros.value[context].actions = actions
  }

  function getMacro (context) {
    return macros.value[context] || {}
  }

  function removeMacroAction (action, context) {
    if (!macros.value[context]) return
    macros.value[context].actions = macros.value[context].actions.filter(a => a.type !== action.type)
  }

  function resetMacro (context) {
    macros.value = { ...macros.value, [context]: {} }
  }

  function updateTypingStatus (typingData) {
    const { conversation_uuid: uuid, is_typing } = typingData

    if (conversation.data?.uuid === uuid) {
      if (typingTimeout) {
        clearTimeout(typingTimeout)
        typingTimeout = null
      }
      conversation.isTyping = is_typing
      if (is_typing) {
        typingTimeout = setTimeout(() => {
          conversation.isTyping = false
          typingTimeout = null
        }, TYPING_RECEIVE_TIMEOUT)
      }
    }

    const prev = typingTimeoutsByUUID.get(uuid)
    if (prev) clearTimeout(prev)
    if (is_typing) {
      typingByUUID[uuid] = true
      typingTimeoutsByUUID.set(uuid, setTimeout(() => {
        delete typingByUUID[uuid]
        typingTimeoutsByUUID.delete(uuid)
      }, TYPING_RECEIVE_TIMEOUT))
    } else {
      delete typingByUUID[uuid]
      typingTimeoutsByUUID.delete(uuid)
    }
  }

  function sendTyping (isTyping, otherAttributes = {}) {
    if (conversation.data?.uuid) {
      sendTypingIndicator(conversation.data.uuid, isTyping, otherAttributes.isPrivateMessage)
    }
  }

  function draftMapKey (uuid, type) {
    return `${uuid}::${type}`
  }

  async function fetchAllDrafts () {
    try {
      const resp = await api.getAllDrafts()
      const newDrafts = new Map()
      if (resp.data?.data) {
        for (const draft of resp.data.data) {
          newDrafts.set(draftMapKey(draft.conversation_uuid, draft.type), draft)
        }
      }
      drafts.value = newDrafts
    } catch (e) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: handleHTTPError(e).message
      })
    } finally {
      resolveDraftsReady()
    }
  }

  function getDraft (uuid, type) {
    return drafts.value.get(draftMapKey(uuid, type))
  }

  function setDraft (uuid, type, draft) {
    drafts.value.set(draftMapKey(uuid, type), draft)
    drafts.value = new Map(drafts.value)
  }

  function removeDraft (uuid, type) {
    drafts.value.delete(draftMapKey(uuid, type))
    drafts.value = new Map(drafts.value)
  }

  function hasDraft (uuid, type) {
    return drafts.value.has(draftMapKey(uuid, type))
  }

  function conversationHasDraft (uuid) {
    return hasDraft(uuid, 'reply') || hasDraft(uuid, 'private_note')
  }

  function setSelectedDraftType (uuid, type) {
    selectedDraftType.value.set(uuid, type)
    selectedDraftType.value = new Map(selectedDraftType.value)
  }

  function resolveDraftType (uuid) {
    const last = selectedDraftType.value.get(uuid)
    if (last && hasDraft(uuid, last)) return last
    if (hasDraft(uuid, 'reply')) return 'reply'
    if (hasDraft(uuid, 'private_note')) return 'private_note'
    return last || 'reply'
  }

  function conversationDraftPreview (uuid) {
    return getDraft(uuid, resolveDraftType(uuid))
  }

  // The text of a message or a draft in the list: what is written in it, or what kind of file it has.
  function messagePreview ({ text_content: text, content, attachments }) {
    const written = (text || (content || '').replace(/<[^>]*>/g, '')).trim()
    if (written) return written
    if (attachments?.length) return fileText(attachments[0].content_type, getI18n().global.t)
    return /<img\b/i.test(content || '') ? fileText('image/', getI18n().global.t) : ''
  }

  // On new conversation uuids, subscribere user to those conversations.
  watch(
    () => conversations.data?.map(c => c.uuid).sort().join(',') ?? '',
    () => subscribeListReplace(conversations.data?.map(c => c.uuid) || [])
  )

  return {
    macros,
    conversations,
    conversation,
    messages,
    conversationsList,
    conversationMessages,
    hasPendingMessages,
    currentConversationHasMoreMessages,
    isConversationOpen,
    current,
    currentContactName,
    currentTo,
    currentBCC,
    currentCC,
    currentFrom,
    currentFromOptions,
    isConversationInList,
    addPendingNotification,
    mergeConversationUpdate,
    handleConvPush,
    mergeContactUpdate,
    addNewConversation,
    getContactFullName,
    fetchNextMessages,
    fetchNextConversations,
    mergeMessageUpdate,
    updateAssigneeLastSeen,
    applyConversationRead,
    markAsUnread,
    applyConversationPin,
    marks,
    marksOf,
    isMuted,
    archivedCount,
    fetchConversationMarks,
    applyConversationMarks,
    setMarks,
    setContactBlocked,
    showFavorites,
    setPinned,
    removeConversation,
    deleteConversation,
    assignConversation,
    incrementUnread,
    updateConversationMessage,
    snoozeConversation,
    fetchConversation,
    fetchConversationsList,
    fetchMessages,
    refreshMessagesAfterReconnect,
    updateConversationTags,
    updateAssignee,
    updatePriority,
    updateStatus,
    refreshConversationList,
    resetConversations,
    withSending,
    fetchFirstPageConversations,
    fetchStatuses,
    fetchPriorities,
    setListSortField,
    setListStatus,
    setListInbox,
    showUnreadOnly,
    showList,
    reloadConversationsList,
    removeMacroAction,
    getMacro,
    setMacro,
    resetMacro,
    setMacroActions,
    removeAssignee,
    getListSortField,
    sortFieldI18nKeys,
    getListStatus,
    statuses,
    priorities,
    priorityOptions,
    statusOptionsNoSnooze,
    statusOptions,
    updateTypingStatus,
    typingByUUID,
    sendTyping,
    drafts,
    draftsReady,
    fetchAllDrafts,
    getDraft,
    setDraft,
    removeDraft,
    hasDraft,
    deleteMessage,
    conversationHasDraft,
    conversationDraftPreview,
    messagePreview,
    setSelectedDraftType,
    resolveDraftType,
    addPendingMessage,
    pendingAttachment,
    replacePendingMessage,
    removePendingMessage,
    wasPendingDelivered,
    selectedUUIDs,
    selectedCount,
    allSelected,
    toggleSelect,
    selectAll,
    clearSelection,
    isSelected,
    sidebarCounts,
    fetchSidebarCounts,
    refreshSidebarCounts
  }
})
