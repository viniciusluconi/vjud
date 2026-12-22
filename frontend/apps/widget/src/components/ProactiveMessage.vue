<template>
  <div class="flex flex-col items-start">
    <img
      v-if="image"
      :src="image"
      :alt="pending.snapshot.message"
      class="max-w-[85%] max-h-80 w-auto h-auto rounded-2xl object-cover mb-2 border border-border"
    />
    <div class="max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-5 break-words bg-muted text-foreground whitespace-pre-wrap">{{ pending.snapshot.message }}</div>
    <div class="text-[10px] text-muted-foreground mt-1">{{ pending.snapshot.sender }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  pending: { type: Object, required: true }
})

// Only http(s) links and paths on this server are shown, like the card above the launcher.
const image = computed(() => {
  const src = props.pending.snapshot?.image
  if (!src) return ''
  try {
    const url = new URL(src, window.location.origin)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
})
</script>
