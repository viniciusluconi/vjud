<template>
  <div class="py-2">
    <div
      v-for="(row, idx) in rows"
      :key="idx"
      class="flex w-full"
      :class="[row.outgoing ? 'justify-end' : 'justify-start', idx === 0 ? '' : row.first ? 'mt-3' : 'mt-0.5']"
    >
      <div class="w-[85%] lg:w-[65%]" :class="{ 'flex justify-end': row.outgoing }">
        <div
          class="flex flex-col gap-2 rounded-[7.5px] px-2.5 py-2"
          :class="row.outgoing ? 'chat-bubble-out' : 'chat-bubble-in'"
          :style="{ width: row.width }"
        >
          <div
            v-for="(lineW, n) in row.lines"
            :key="n"
            class="skel-bar h-3 rounded-sm"
            :style="{ width: lineW }"
          />
          <div class="skel-bar h-2 w-8 self-end rounded-sm" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  count: { type: Number, default: 8 },
})

// Runs of bubbles from each side; `first` starts a run.
const pattern = [
  { outgoing: false, first: true, width: '58%', lines: ['100%', '78%'] },
  { outgoing: false, first: false, width: '42%', lines: ['100%'] },
  { outgoing: true, first: true, width: '66%', lines: ['100%', '92%', '60%'] },
  { outgoing: false, first: true, width: '72%', lines: ['100%', '85%'] },
  { outgoing: true, first: true, width: '50%', lines: ['100%'] },
  { outgoing: true, first: false, width: '38%', lines: ['100%'] },
  { outgoing: false, first: true, width: '60%', lines: ['100%', '70%'] },
  { outgoing: true, first: true, width: '54%', lines: ['100%', '88%'] }
]

const rows = computed(() => {
  const out = []
  for (let i = 0; i < props.count; i++) {
    out.push(pattern[i % pattern.length])
  }
  return out
})
</script>

<style scoped>
.skel-bar {
  background-color: hsl(var(--muted));
  animation: skel-pulse 2.4s ease-in-out infinite;
}
@keyframes skel-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
</style>
