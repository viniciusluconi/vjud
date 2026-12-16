<template>
  <div class="relative shrink-0 border-b border-border px-[13px] py-2">
    <div class="flex h-9 items-center justify-center">
      <h1 class="truncate px-12 text-lg font-semibold leading-none text-foreground">{{ title }}</h1>
      <CloseWidgetButton class="absolute right-[13px] top-2" />
    </div>
    <slot />
  </div>
</template>
<script setup>
import CloseWidgetButton from '@widget/components/CloseWidgetButton.vue'

defineProps(['title'])
</script>
