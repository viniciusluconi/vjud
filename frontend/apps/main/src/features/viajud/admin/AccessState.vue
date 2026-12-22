<template>
  <span class="inline-flex min-w-0 items-center gap-2 text-sm">
    <span class="size-2 shrink-0 rounded-full" :class="DOTS[access.tone]" aria-hidden="true" />
    <span
      class="min-w-0"
      :class="access.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'"
      >{{ text }}</span
    >
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudFormat } from '../composables/useViajudFormat'
import { accessState } from '../lib/courts'

const DOTS = { done: 'bg-success', attention: 'bg-warning', error: 'bg-destructive' }

const props = defineProps({
  // The court's entry in `sistemas`.
  state: { type: Object, default: undefined }
})
const { t } = useI18n()
const format = useViajudFormat()
const access = computed(() => accessState(props.state))
const text = computed(() => {
  const { key, when, upcoming } = access.value
  if (key === 'viajud.court.access.connected' && when) {
    return t('viajud.court.access.connectedAt', { when: format.when(when) })
  }
  return t(key, { when: upcoming ? format.upcoming(upcoming) : format.when(when) })
})
</script>
