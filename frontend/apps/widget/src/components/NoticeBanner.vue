<template>
  <div class="bg-secondary/30 border border-secondary rounded-md p-4" v-if="noticeText" role="status">
    <div class="flex items-center justify-center gap-3">
      <IconWarning class="size-4 flex-shrink-0 text-secondary-foreground" />
      <p class="text-sm text-secondary-foreground">{{ noticeText }}</p>
    </div>
  </div>
</template>

<script setup>
import IconWarning from '~icons/material-symbols/warning-outline-rounded'

defineProps({
  noticeText: {
    type: String,
    default: ''
  }
})
</script>
