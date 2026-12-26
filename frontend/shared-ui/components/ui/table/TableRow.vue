<script setup>
import { cn } from '../../../lib/utils'

const props = defineProps({
  class: { type: null, required: false }
})
</script>

<template>
  <tr
    :class="
      cn('border-b transition-colors hover:bg-[var(--chat-hover)] data-[state=selected]:bg-[var(--chat-selected)]', props.class)
    "
  >
    <slot />
  </tr>
</template>
