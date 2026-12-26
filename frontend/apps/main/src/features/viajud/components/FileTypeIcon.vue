<template>
  <span
    class="flex size-10 items-center justify-center rounded-lg text-[10px] font-semibold uppercase"
    :class="TONES[extension] || 'bg-muted text-muted-foreground'"
    aria-hidden="true"
  >
    {{ extension || '—' }}
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { fileExtension } from '../lib/text'

const TONES = {
  pdf: 'bg-destructive-soft text-destructive',
  docx: 'bg-[var(--avatar-cobalt-surface)] text-[var(--avatar-cobalt-content)]'
}
const props = defineProps({ name: { type: String, default: '' } })
const extension = computed(() => fileExtension(props.name).slice(0, 4))
</script>
