<script setup>
import { computed } from 'vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItemIndicator,
  useForwardPropsEmits
} from 'radix-vue'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import { cn } from '../../../lib/utils'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

const props = defineProps({
  checked: { type: [Boolean, String], required: false },
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})
const emits = defineEmits(['select', 'update:checked'])

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DropdownMenuCheckboxItem
    v-bind="forwarded"
    :class="cn(MENU_ROW, 'cursor-pointer pl-10 focus:bg-[var(--chat-hover)]', props.class)"
  >
    <span class="absolute left-[11px] flex size-[18px] items-center justify-center">
      <DropdownMenuItemIndicator>
        <IconCheck class="size-[18px]" />
      </DropdownMenuItemIndicator>
    </span>
    <slot />
  </DropdownMenuCheckboxItem>
</template>
