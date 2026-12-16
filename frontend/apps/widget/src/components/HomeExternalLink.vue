<template>
  <a
    :href="link.url"
    target="_blank"
    rel="noopener noreferrer"
    class="ld-card flex items-center gap-3 px-5 py-4 no-underline transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span class="min-w-0 flex-1 text-sm font-semibold leading-5 text-foreground">
      {{ link.text }}
    </span>
    <IconOpenInNew class="size-[18px] shrink-0 text-primary" aria-hidden="true" />
  </a>
</template>

<script setup>
import IconOpenInNew from '~icons/material-symbols/open-in-new-rounded'

defineProps({
  link: {
    type: Object,
    required: true
  }
})
</script>
