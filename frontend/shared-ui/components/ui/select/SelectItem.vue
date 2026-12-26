<script setup>
import { computed } from 'vue'
import { SelectItem, SelectItemIndicator, SelectItemText, useForwardProps } from 'radix-vue'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import { cn } from '../../../lib/utils'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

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
    :class="cn(MENU_ROW, 'w-full cursor-pointer pl-10 focus:bg-[var(--chat-hover)]', props.class)"
  >
    <span class="absolute left-[11px] flex size-[18px] items-center justify-center">
      <SelectItemIndicator>
        <IconCheck class="size-[18px]" />
      </SelectItemIndicator>
    </span>

    <SelectItemText>
      <slot />
    </SelectItemText>
  </SelectItem>
</template>
