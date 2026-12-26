<template>
  <div class="flex h-[72px] items-center gap-[15px] rounded-lg pl-[13px] pr-[15px]" aria-hidden="true">
    <div class="skel-bar size-12 shrink-0 rounded-full" />

    <div class="min-w-0 flex-1 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="skel-bar h-3.5 rounded-sm" :style="{ width: nameW }" />
        <div class="skel-bar h-3 w-9 shrink-0 rounded-sm" />
      </div>

      <div class="flex items-center justify-between gap-2">
        <div class="skel-bar h-3 flex-1 rounded-sm" :style="{ maxWidth: previewW }" />
        <div v-if="hasUnread" class="skel-bar size-5 shrink-0 rounded-full" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  index: { type: Number, default: 0 },
})

const nameWidths = ['96px', '128px', '108px', '142px', '88px']
const previewWidths = ['100%', '78%', '92%', '64%', '86%']
const unreadFlags = [true, false, false, true, false]

const i = computed(() => props.index % 5)
const nameW = computed(() => nameWidths[i.value])
const previewW = computed(() => previewWidths[i.value])
const hasUnread = computed(() => unreadFlags[i.value])
</script>

<style scoped>
.skel-bar {
  background-color: hsl(var(--foreground) / 0.06);
  animation: skel-pulse 2.4s ease-in-out infinite;
}
@keyframes skel-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
</style>
