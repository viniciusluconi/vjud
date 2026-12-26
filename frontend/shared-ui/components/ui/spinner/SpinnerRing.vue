<template>
  <!-- WhatsApp Web's waiting ring, alone: an arc that grows and shrinks while it turns, in the text's colour. -->
  <svg :class="cn('size-5 shrink-0 animate-spinner', props.class)" viewBox="0 0 44 44" aria-hidden="true">
    <circle
      class="animate-spinner-dash motion-reduce:animate-none"
      cx="22"
      cy="22"
      r="20"
      fill="none"
      stroke="currentColor"
      stroke-width="4"
      stroke-linecap="round"
      stroke-dasharray="90 150"
    />
  </svg>
</template>

<script setup>
import { cn } from '@shared-ui/lib/utils'

const props = defineProps({
  class: { type: null, required: false, default: '' }
})
</script>
