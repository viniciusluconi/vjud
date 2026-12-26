<script setup>
defineProps({
  count: { type: Number, default: 0 },
  ariaLabel: { type: String, default: '' }
})
</script>

<template>
  <!-- WhatsApp writes a list's count after its name, small and soft; green badges are for what is unread. -->
  <span v-if="count > 0" class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground" :aria-label="ariaLabel">
    {{ count > 99 ? '99+' : String(count) }}
  </span>
</template>
