<template>
  <div
    v-if="noticeText"
    class="flex items-start gap-2.5 rounded-xl border border-border bg-muted px-4 py-3"
    role="status"
  >
    <IconCampaign class="mt-px size-[18px] shrink-0 text-primary" aria-hidden="true" />
    <p class="text-sm leading-[1.4] text-foreground whitespace-pre-line">{{ noticeText }}</p>
  </div>
</template>

<script setup>
import IconCampaign from '~icons/material-symbols/campaign-outline-rounded'

defineProps({
  noticeText: {
    type: String,
    default: ''
  }
})
</script>
