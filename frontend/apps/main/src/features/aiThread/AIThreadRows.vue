<template>
  <!-- Each AI assistant's conversation with the team, always first in the list. -->
  <div v-if="store.canSee && store.threads.length" :aria-label="t('aiThread.listLabel')" role="group" class="mb-1 flex flex-col gap-1">
    <AIThreadListItem v-for="thread in store.threads" :key="thread.assistant_id" :thread="thread" />
  </div>
</template>

<script setup>
import { onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDocumentVisibility } from '@vueuse/core'
import { useAIThreadStore } from '@main/stores/aiThread'
import AIThreadListItem from './AIThreadListItem.vue'

const { t } = useI18n()
const store = useAIThreadStore()
const visibility = useDocumentVisibility()

onMounted(() => store.ensureLoaded())

// Back on the tab: messages may have arrived while the socket slept.
watch(visibility, (v) => {
  if (v === 'visible') store.fetchThreads()
})
</script>
