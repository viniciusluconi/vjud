<script setup>
import { computed } from 'vue'
import { DropdownMenuLabel, useForwardProps } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
  inset: { type: Boolean, required: false }
})

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <DropdownMenuLabel
    v-bind="forwardedProps"
    :class="
      cn('px-[11px] py-1.5 text-sm font-semibold tracking-label text-muted-foreground', inset && 'pl-10', props.class)
    "
  >
    <slot />
  </DropdownMenuLabel>
</template>
