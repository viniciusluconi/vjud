<template>
  <div ref="detailContainerRef" class="relative h-full min-h-0">
    <div
      v-if="isLoading"
      class="conv-progress absolute inset-x-0 top-0 h-0.5 z-50 pointer-events-none"
    />
    <div
      v-if="loadError"
      class="flex h-full flex-col items-center justify-center gap-4 px-6 text-center"
      role="alert"
    >
      <p class="max-w-md text-muted-foreground">{{ loadError }}</p>
      <Button type="button" variant="outline" @click="fetchConversation(props.uuid)">
        {{ $t('globals.terms.tryAgain') }}
      </Button>
    </div>
    <ConversationWithPanel
      v-if="showContent && panelGroupWidth > 0"
      v-model:open="sidebarOpen"
      :beside="!useDetailsDrawer"
      class="transition-opacity duration-200"
      :class="{ 'opacity-60': isDimmed }"
      :inert="isDimmed"
    >
      <Conversation
        :details-open="panelVisible && !searchOpen"
        @open-details="openDetails"
        @open-search="openSearch"
      />
      <template #panel>
        <ConversationSideBar :search-open="searchOpen" @close-search="closeSearch" />
      </template>
    </ConversationWithPanel>

    <Sheet
      v-if="showContent && useDetailsDrawer"
      :open="sheetSidebarOpen"
      @update:open="sheetSidebarOpen = $event"
    >
      <SheetContent
        side="right"
        class="w-[90vw] max-w-sm overflow-hidden p-0 [&>button]:hidden"
        :aria-describedby="undefined"
      >
        <SheetTitle class="sr-only">{{ $t('globals.terms.contact') }}</SheetTitle>
        <ConversationSideBar drawer :search-open="searchOpen" @close-search="closeSearch" />
      </SheetContent>
    </Sheet>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useElementSize, useMediaQuery, useStorage } from '@vueuse/core'
import { useConversationStore } from '@main/stores/conversation'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import Conversation from '@main/features/conversation/Conversation.vue'
import ConversationWithPanel, { PANEL_BESIDE_MIN_PX } from '@main/features/conversation/ConversationWithPanel.vue'
import ConversationSideBar from '@main/features/conversation/sidebar/ConversationSideBar.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@shared-ui/components/ui/sheet'

const props = defineProps({
  uuid: String
})

const conversationStore = useConversationStore()
const emitter = useEmitter()
const compactViewport = useMediaQuery('(max-width: 1279px)')
const detailContainerRef = ref(null)
const { width: panelGroupWidth } = useElementSize(detailContainerRef)
const useDetailsDrawer = computed(
  () => compactViewport.value || (panelGroupWidth.value > 0 && panelGroupWidth.value < PANEL_BESIDE_MIN_PX)
)
const sidebarOpen = useStorage('conversationSidebarOpen', true)
const sheetSidebarOpen = ref(false)

watch(useDetailsDrawer, () => {
  sheetSidebarOpen.value = false
  searchOpen.value = false
})

const showContent = computed(
  () => Boolean(conversationStore.conversation.data) || conversationStore.conversation.loading
)

// Why the conversation could not be opened.
const loadError = computed(() => (showContent.value ? '' : conversationStore.conversation.errorMessage))

const isLoading = computed(
  () => conversationStore.conversation.loading || conversationStore.messages.loading
)

const isDimmed = computed(() => conversationStore.conversation.loading)

// The panel shows the contact, or the search in the conversation's messages. Closing a search that
// opened the panel closes it too; over the contact's details, it goes back to them.
const panelVisible = computed(() =>
  useDetailsDrawer.value ? sheetSidebarOpen.value : sidebarOpen.value
)
const searchOpen = ref(false)
let searchOpenedPanel = false

const openSearch = () => {
  if (panelVisible.value && searchOpen.value) return
  searchOpenedPanel = !panelVisible.value
  if (searchOpenedPanel) toggleSidebar()
  searchOpen.value = true
}

const closeSearch = () => {
  if (searchOpenedPanel && panelVisible.value) {
    toggleSidebar()
    // The drawer slides out with the search still in it.
    if (useDetailsDrawer.value) return
  }
  searchOpen.value = false
}

const openDetails = () => {
  searchOpen.value = false
  if (!panelVisible.value) toggleSidebar()
}

const toggleSidebar = () => {
  const open = useDetailsDrawer.value ? sheetSidebarOpen : sidebarOpen
  open.value = !open.value
}

watch(sidebarOpen, (open) => {
  if (!open) searchOpen.value = false
})

// Listen to emitter events for toggle (from sidebar contact)
onMounted(() => {
  emitter.on(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE, toggleSidebar)
})

onUnmounted(() => {
  emitter.off(EMITTER_EVENTS.CONVERSATION_SIDEBAR_TOGGLE, toggleSidebar)
})

const fetchConversation = async (uuid) => {
  await Promise.all([
    conversationStore.fetchConversation(uuid),
    conversationStore.fetchMessages(uuid)
  ])
}

// Initial fetch
onMounted(() => {
  if (props.uuid) fetchConversation(props.uuid)
})

watch(
  () => props.uuid,
  (newUUID, oldUUID) => {
    if (searchOpen.value) closeSearch()
    sheetSidebarOpen.value = false
    if (!newUUID || newUUID === oldUUID) return
    fetchConversation(newUUID)
  }
)
</script>

<style scoped>
.conv-progress {
  background-color: hsl(var(--primary) / 0.4);
  animation: conv-progress-pulse 2.4s ease-in-out infinite;
}

@keyframes conv-progress-pulse {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
}
</style>
