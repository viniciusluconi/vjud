<template>
  <span
    class="flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
    :class="SIZES[size].circle"
    aria-hidden="true"
  >
    <JunoIcon :class="SIZES[size].icon" />
  </span>
</template>

<script setup>
import JunoIcon from '@main/features/conversation/sidebar/JunoIcon.vue'

// The conversation's header, a row of the list and the contact page.
const SIZES = {
  md: { circle: 'size-10', icon: 'size-6' },
  lg: { circle: 'size-12', icon: 'size-7' },
  xl: { circle: 'size-[120px]', icon: 'size-[72px]' }
}

defineProps({
  size: { type: String, default: 'md' }
})
</script>
