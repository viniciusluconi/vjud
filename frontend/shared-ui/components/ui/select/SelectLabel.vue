<script setup>
import { SelectLabel } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  for: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})
</script>

<template>
  <SelectLabel :class="cn('px-[11px] py-1.5 text-sm font-semibold tracking-label text-muted-foreground', props.class)">
    <slot />
  </SelectLabel>
</template>
