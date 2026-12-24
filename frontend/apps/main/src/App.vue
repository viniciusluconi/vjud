<template>
  <!-- WhatsApp Web's layout: panels meet edge to edge, split by 1px lines. -->
  <div class="flex h-dvh w-full bg-background text-foreground">
    <NavRail v-if="!isMobile" class="z-50" />

    <!-- Main sidebar that collapses -->
    <div class="flex-1 min-w-0">
      <Sidebar
        :userTeams="userStore.teams"
        :userViews="viewStore.views"
        :sharedViews="sharedViewStore.sharedViewList"
        @create-view="createView"
        @edit-view="editView"
        @delete-view="deleteView"
      >
        <div
          class="flex h-full min-h-0 flex-col overflow-hidden"
          :class="
            route.path.startsWith('/inboxes') && route.name !== 'search'
              ? 'bg-background'
              : 'bg-card'
          "
        >
          <ConnectionBanner />

          <!-- Show admin banner only in admin routes -->
          <AdminBanner v-if="route.path.startsWith('/admin')" />

          <!-- Common header for all pages -->
          <PageHeader />

          <!-- Main content -->
          <RouterView class="min-h-0 flex-1" />
        </div>
        <ViewForm v-model:openDialog="openCreateViewForm" v-model:view="view" />
      </Sidebar>
    </div>
  </div>

  <!-- Command box -->
  <Command />

  <!-- Create conversation dialog -->
  <CreateConversation
    v-if="openCreateConversationDialog"
    ref="createConversationRef"
    v-model="openCreateConversationDialog"
    :initial-contact="createConversationContact"
    :start-minimized="createConversationMinimized"
  />

  <KeyboardShortcutsDialog v-model:open="showShortcuts" />

  <!-- Files open over any page: a conversation, "Media" and Juno. -->
  <MediaHub v-if="mediaHub.isOpen" />
  <DocumentViewer v-if="used.document" />
  <MediaViewer v-if="used.media" />
  <ForwardMessageDialog v-if="used.forward" />
</template>

<script setup>
import { defineAsyncComponent, onMounted, reactive, ref, watch, watchEffect } from 'vue'
import { useStorage } from '@vueuse/core'
import { RouterView } from 'vue-router'
import { useUserStore } from './stores/user'
import { initWS } from './websocket.js'
import { EMITTER_EVENTS } from './constants/emitterEvents.js'
import { useEmitter } from './composables/useEmitter'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useConversationStore } from './stores/conversation'
import { CONVERSATION_LIST_TYPE } from './constants/conversation'
import { useInboxStore } from './stores/inbox'
import { useUsersStore } from './stores/users'
import { useTeamStore } from './stores/team'
import { useSlaStore } from './stores/sla'
import { useSharedViewStore } from './stores/sharedView'
import { useTagStore } from './stores/tag'
import { useCustomAttributeStore } from './stores/customAttributes'
import { useIdleDetection } from './composables/useIdleDetection'
import { useNotificationStore } from './stores/notification'
import { useDocumentViewerStore } from './stores/documentViewer'
import { useMediaHubStore } from './stores/mediaHub'
import { useMediaViewerStore } from './stores/mediaViewer'
import { useMessageActionsStore } from './stores/messageActions'
import { useAiPromptStore } from '@main/stores/aiPrompt'
import { useViewStore } from './stores/view'
import { useKeyboardShortcutsDialog } from './composables/useKeyboardShortcutsDialog'
import KeyboardShortcutsDialog from './components/KeyboardShortcutsDialog.vue'
import { initAudioContext, setNotificationSound } from '@shared-ui/composables/useNotificationSound'
import messageSound from '@shared-ui/assets/notification-message.wav'
import PageHeader from './components/layout/PageHeader.vue'
import ViewForm from '@/features/view/ViewForm.vue'
import AdminBanner from '@/components/banner/AdminBanner.vue'
import ConnectionBanner from '@/components/banner/ConnectionBanner.vue'
import { toast as sooner } from 'vue-sonner'
import Sidebar from '@main/components/sidebar/Sidebar.vue'
import Command from '@/features/command/CommandBox.vue'
import CreateConversation from '@/features/conversation/CreateConversation.vue'
import {
  fetchLinkedInboxes,
  useNewWhatsAppChat
} from '@/features/conversation/newChat/useNewWhatsAppChat.js'
import { useStartChat } from '@/features/conversation/newChat/useStartChat.js'
import { permissions as perms } from './constants/permissions.js'
import { hasNewConversationDraft } from '@/features/conversation/useNewConversationDraft.js'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import NavRail from '@main/components/sidebar/NavRail.vue'
import { useIsMobile } from '@shared-ui/composables'
import api from '@main/api'
import { usePushNotifications } from '@/composables/usePushNotifications'
import { useNewNoticesToast } from '@/features/viajud/composables/useNewNoticesToast'

const MediaHub = defineAsyncComponent(() => import('@/features/mediaHub/MediaHub.vue'))
const DocumentViewer = defineAsyncComponent(() => import('@/features/conversation/document/DocumentViewer.vue'))
const MediaViewer = defineAsyncComponent(() => import('@/features/conversation/media/MediaViewer.vue'))
const ForwardMessageDialog = defineAsyncComponent(() => import('@/features/conversation/ForwardMessageDialog.vue'))

const route = useRoute()
const router = useRouter()
const emitter = useEmitter()
const isMobile = useIsMobile()
const mediaHub = useMediaHubStore()
const mediaViewer = useMediaViewerStore()
const documentViewer = useDocumentViewerStore()
const messageActions = useMessageActionsStore()

// Loaded with the first file opened, so the page's start does not wait for them, and kept from then on.
const used = reactive({ document: false, media: false, forward: false })
watchEffect(() => {
  if (documentViewer.current) used.document = true
  if (mediaViewer.items.length) used.media = true
  if (messageActions.forwarding) used.forward = true
})

// Another page takes the place of what was open over this one.
watch(
  () => route.path,
  () => {
    mediaHub.close()
    mediaViewer.close()
    documentViewer.close()
    messageActions.closeForward()
  }
)

// Remember last inbox path so navigating back from admin/contacts/reports restores it
const lastInboxPath = useStorage('lastInboxPath', '')
const userStore = useUserStore()
const conversationStore = useConversationStore()
watch(
  () => route.path,
  (path) => {
    if (path.startsWith('/inboxes') && path !== '/inboxes/search' && route.name !== 'inbox-juno-conversation') {
      lastInboxPath.value = path
    }
  },
  { immediate: true }
)

// Opening a conversation inside an inbox does not change the inbox path used here.
watch(
  () => route.path.replace(/\/conversation\/.*$/, ''),
  (inboxPath) => {
    if (inboxPath.startsWith('/inboxes') && inboxPath !== '/inboxes/search') {
      conversationStore.fetchSidebarCounts()
    }
  }
)
const usersStore = useUsersStore()
const teamStore = useTeamStore()
const inboxStore = useInboxStore()
const slaStore = useSlaStore()
const sharedViewStore = useSharedViewStore()
const tagStore = useTagStore()
const customAttributeStore = useCustomAttributeStore()
const viewStore = useViewStore()
const { open: showShortcuts } = useKeyboardShortcutsDialog()
const view = ref({})
const openCreateViewForm = ref(false)
const hasSavedDraft = hasNewConversationDraft(window.localStorage)
const openCreateConversationDialog = ref(hasSavedDraft)
const createConversationContact = ref(null)
const createConversationMinimized = ref(hasSavedDraft)
const createConversationRef = ref(null)
const { t } = useI18n()
const notificationStore = useNotificationStore()
const aiPromptStore = useAiPromptStore()
const pushNotifications = usePushNotifications()

// Update browser tab title with unread notification count.
// Watch both unreadCount and route so the prefix is preserved after navigation.
watch([() => notificationStore.unreadCount, () => route.fullPath], ([count]) => {
  const base = document.title.replace(/^\(\d+\)\s*/, '')
  document.title = count > 0 ? `(${count}) ${base}` : base
})

initWS()
useIdleDetection()
useNewNoticesToast()

setNotificationSound(messageSound)

// Unlock audio on first user interaction (browser autoplay policy)
const unlockAudio = () => {
  initAudioContext()
  document.removeEventListener('click', unlockAudio)
  document.removeEventListener('touchstart', unlockAudio)
}
document.addEventListener('click', unlockAudio)
document.addEventListener('touchstart', unlockAudio)

onMounted(() => {
  initToaster()
  listenViewRefresh()
  emitter.on(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, openCreateConversation)
  emitter.on(EMITTER_EVENTS.OPEN_VIEW_FORM, createView)
  initStores()
})

// With a WhatsApp number connected by QR code, conversations start as in WhatsApp Web. Everyone
// else, and whoever asks for a template, gets the form.
const openCreateConversation = async ({ contact = null, template = false } = {}) => {
  if (!template && (await openWhatsAppChat(contact))) return
  createConversationContact.value = contact
  createConversationMinimized.value = false
  createConversationRef.value?.restore()
  openCreateConversationDialog.value = true
}

const newChat = useNewWhatsAppChat()
const { startWithContact } = useStartChat()

const openWhatsAppChat = async (contact) => {
  if (!userStore.can(perms.CONTACTS_READ) || (contact && !contact.phone_number)) return false
  await inboxStore.fetchInboxes()
  const linked = await fetchLinkedInboxes(inboxStore.inboxes)
  if (!linked.length) return false
  newChat.setInboxes(linked)
  if (contact) {
    await startWithContact(contact, newChat.inboxId.value)
    return true
  }
  // The panel lives over the chat list, which a phone hides while a chat is open.
  const onInbox = route.path.startsWith('/inboxes') && route.name !== 'search'
  if (!onInbox || (isMobile.value && String(route.name).endsWith('-conversation'))) {
    await router.push({ name: 'inbox', params: { type: 'all' } })
  }
  newChat.openPanel()
  return true
}

// Initialize data stores
const initStores = async () => {
  if (!userStore.userID) {
    await userStore.getCurrentUser()
  }
  await Promise.allSettled([
    viewStore.fetchViews(),
    sharedViewStore.loadSharedViews(),
    conversationStore.fetchStatuses(),
    conversationStore.fetchPriorities(),
    conversationStore.fetchAllDrafts(),
    usersStore.fetchUsers(),
    teamStore.fetchTeams(),
    inboxStore.fetchInboxes(),
    slaStore.fetchSlas(),
    tagStore.fetchTags(),
    customAttributeStore.fetchCustomAttributes(),
    aiPromptStore.fetchPrompts(),
    refreshPushSubscription()
  ])
}

const refreshPushSubscription = async () => {
  const { data } = await api.getNotificationPreferences()
  await pushNotifications.refresh(data.data.vapid_public_key, data.data.push_endpoints)
}

const createView = () => {
  view.value = {}
  openCreateViewForm.value = true
}

const editView = (v) => {
  view.value = { ...v }
  openCreateViewForm.value = true
}

const deleteView = async (view) => {
  try {
    await api.deleteView(view.id)
    emitter.emit(EMITTER_EVENTS.REFRESH_LIST, { model: 'view' })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('globals.messages.deletedSuccessfully')
    })
  } catch (err) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(err).message
    })
  }
}

const initToaster = () => {
  emitter.on(EMITTER_EVENTS.SHOW_TOAST, (message) => {
    if (!message.description) return
    if (message.variant === 'destructive') {
      sooner.error(message.description)
    } else if (message.variant === 'warning') {
      sooner.warning(message.description)
    } else if (message.variant === 'info') {
      sooner.info(message.description)
    } else {
      sooner.success(message.description)
    }
  })
}

const listenViewRefresh = () => {
  emitter.on(EMITTER_EVENTS.REFRESH_LIST, refreshViews)
}

const refreshViews = async (data) => {
  openCreateViewForm.value = false
  // TODO: move model to constants.
  if (data?.model === 'view') {
    await viewStore.fetchViews()
    if (data.id) conversationStore.fetchViewCount(data.id)
    else conversationStore.fetchSidebarCounts({ force: true })
    const openID = route.params.viewID
    // If the open view was edited its filters may have changed, refetch.
    if (openID && viewStore.views.some((v) => String(v.id) === String(openID))) {
      // Reset list and fetch conversations.
      conversationStore.resetConversations()
      conversationStore.fetchConversationsList(true, CONVERSATION_LIST_TYPE.VIEW, 0, [], openID)
    }
  }
}
</script>

<style scoped>
:deep(.group\/sidebar-wrapper) {
  min-height: auto !important;
  height: 100%;
}
</style>
