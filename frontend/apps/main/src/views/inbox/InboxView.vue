<template>
  <ConversationPlaceholder v-if="route.name === 'inbox'" />
  <router-view />
</template>

<script setup>
import { onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useIntervalFn, useDocumentVisibility } from '@vueuse/core'
import { useConversationStore } from '../../stores/conversation'
import { CONVERSATION_LIST_TYPE } from '../../constants/conversation'
import ConversationPlaceholder from '@/features/conversation/ConversationPlaceholder.vue'

const route = useRoute()
const conversationStore = useConversationStore()

// The chips above the list choose what it shows, and coming back to it keeps their choice.
onMounted(() => {
  const { initialized, fetching, listType, teamID, viewID } = conversationStore.conversations
  if (initialized) conversationStore.refreshConversationList()
  else if (!fetching) {
    conversationStore.fetchConversationsList(true, listType || CONVERSATION_LIST_TYPE.ALL, teamID, [], viewID)
  }
})

const visibility = useDocumentVisibility()
const { pause, resume } = useIntervalFn(
  () => conversationStore.refreshConversationList(),
  120000
)
watch(visibility, v => {
  if (v === 'visible') {
    conversationStore.refreshConversationList()
    resume()
  } else {
    pause()
  }
})
</script>
