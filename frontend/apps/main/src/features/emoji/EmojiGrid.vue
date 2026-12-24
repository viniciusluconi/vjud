<template>
  <div class="grid grid-cols-[repeat(auto-fill,minmax(43px,1fr))] px-3 font-emoji">
    <!-- The Tab key stops at the first one only; the arrow keys move among them. -->
    <button
      v-for="(emoji, index) in emojis"
      :key="emoji"
      type="button"
      :tabindex="index ? -1 : 0"
      :data-emoji="emoji"
      class="flex h-11 items-center justify-center rounded-lg text-[26px] leading-none outline-none can-hover:hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {{ takesTone(emoji) ? withTone(emoji, TONES[emojiTones[emoji]]) : emoji }}
    </button>
  </div>
</template>

<script setup>
import { emojiTones, takesTone, TONES, withTone } from './emojis'

defineProps({
  emojis: { type: Array, required: true }
})
</script>
