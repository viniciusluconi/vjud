<template>
  <!-- The app's page header, with room for the page's own actions. -->
  <div class="shrink-0">
    <div
      class="flex h-16 shrink-0 items-center gap-2 pl-2.5 pr-4"
      :class="{ 'max-sm:gap-1 max-sm:pr-2': back }"
    >
      <SidebarTrigger class="cursor-pointer" />
      <Button
        v-if="back"
        variant="ghost"
        size="icon"
        :aria-label="backLabel"
        :title="backLabel"
        @click="$emit('back')"
      >
        <IconArrowBack aria-hidden="true" />
      </Button>
      <h1
        class="min-w-0 truncate text-base font-normal leading-6"
        :class="{ 'tabular-nums': back }"
        :title="title"
      >
        {{ title }}
      </h1>
      <slot name="title" />
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <slot name="actions" />
      </div>
    </div>
    <Separator />
  </div>
</template>

<script setup>
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Separator } from '@shared-ui/components/ui/separator'
import { SidebarTrigger } from '@shared-ui/components/ui/sidebar'

defineProps({
  title: { type: String, required: true },
  back: { type: Boolean, default: false },
  backLabel: { type: String, default: '' }
})
defineEmits(['back'])
</script>
