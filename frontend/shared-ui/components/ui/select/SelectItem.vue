<script setup>
import { computed } from 'vue'
import { SelectItem, SelectItemIndicator, SelectItemText, useForwardProps } from 'radix-vue'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import { cn } from '../../../lib/utils'

const props = defineProps({
  value: { required: true },
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectItem
    v-bind="forwardedProps"
    :class="
      cn(
        'relative flex w-full cursor-default select-none items-center min-h-8 gap-2.5 rounded-2xl py-1.5 pl-2.5 pr-8 text-[13px] outline-none focus:bg-[var(--chat-hover)] focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        props.class
      )
    "
  >
    <span class="absolute right-2.5 flex h-3.5 w-3.5 items-center justify-center">
      <SelectItemIndicator>
        <IconCheck class="h-4 w-4" />
      </SelectItemIndicator>
    </span>

    <SelectItemText>
      <slot />
    </SelectItemText>
  </SelectItem>
</template>
