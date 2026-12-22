<script setup>
import { computed } from 'vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItemIndicator,
  useForwardPropsEmits
} from 'radix-vue'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import { cn } from '../../../lib/utils'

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
    :class="
      cn(
        'relative flex cursor-default select-none items-center min-h-8 gap-2.5 rounded-2xl py-1.5 pl-9 pr-2.5 text-[13px] [&>svg]:size-4 [&>svg]:shrink-0 outline-none transition-colors focus:bg-[var(--chat-hover)] focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        props.class
      )
    "
  >
    <span class="absolute left-2.5 flex h-3.5 w-3.5 items-center justify-center">
      <DropdownMenuItemIndicator>
        <IconCheck class="w-4 h-4" />
      </DropdownMenuItemIndicator>
    </span>
    <slot />
  </DropdownMenuCheckboxItem>
</template>
