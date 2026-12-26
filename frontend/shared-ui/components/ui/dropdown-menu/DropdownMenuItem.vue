<script setup>
import { computed } from 'vue'
import { DropdownMenuItem, useForwardProps } from 'radix-vue'
import { cn } from '../../../lib/utils'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

const props = defineProps({
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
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
  <DropdownMenuItem
    v-bind="forwardedProps"
    :class="cn(MENU_ROW, 'cursor-pointer focus:bg-[var(--chat-hover)]', inset && 'pl-10', props.class)"
  >
    <slot />
  </DropdownMenuItem>
</template>
