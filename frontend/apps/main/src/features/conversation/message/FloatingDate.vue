<template>
  <!-- As in WhatsApp, the day of the messages at the top floats over them while scrolling. -->
  <Transition
    enter-active-class="transition-opacity duration-150"
    enter-from-class="opacity-0"
    leave-active-class="transition-opacity duration-300"
    leave-to-class="opacity-0"
  >
    <DaySeparator
      v-if="date"
      :date="date"
      variant="pill"
      class="pointer-events-none absolute inset-x-0 top-2 z-10"
      aria-hidden="true"
    />
  </Transition>
</template>

<script setup>
import DaySeparator from '@shared-ui/components/DaySeparator'

// '' shows nothing.
defineProps({ date: { type: String, default: '' } })
</script>
