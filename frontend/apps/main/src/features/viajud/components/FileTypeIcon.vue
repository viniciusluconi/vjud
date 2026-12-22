<template>
  <span
    class="flex size-9 items-center justify-center rounded-lg text-[10px] font-bold uppercase"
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
  pdf: 'bg-destructive/10 text-destructive',
  docx: 'bg-primary/10 text-primary'
}
const props = defineProps({ name: { type: String, default: '' } })
const extension = computed(() => fileExtension(props.name).slice(0, 4))
</script>
