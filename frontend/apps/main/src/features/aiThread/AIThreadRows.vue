<template>
  <!-- Each AI assistant's conversation with the team, always first in the list. -->
  <div v-if="store.canSee && threads.length" :aria-label="t('aiThread.listLabel')" role="group" class="mb-1 flex flex-col gap-1">
    <AIThreadListItem v-for="thread in threads" :key="thread.assistant_id" :thread="thread" />
  </div>
</template>

<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useDocumentVisibility } from '@vueuse/core'
import { useAIThreadStore } from '@main/stores/aiThread'
import AIThreadListItem from './AIThreadListItem.vue'

const props = defineProps({
  unreadOnly: { type: Boolean, default: false }
})

const route = useRoute()
const { t } = useI18n()
const store = useAIThreadStore()
// The open one stays after it is read, as the conversations do.
const threads = computed(() =>
  props.unreadOnly
    ? store.threads.filter(
        ({ unread, assistant_id: id }) => unread > 0 || String(id) === String(route.params.assistantID)
      )
    : store.threads
)
const visibility = useDocumentVisibility()

onMounted(() => store.ensureLoaded())

// Back on the tab: messages may have arrived while the socket slept.
watch(visibility, (v) => {
  if (v === 'visible') store.fetchThreads()
})
</script>
