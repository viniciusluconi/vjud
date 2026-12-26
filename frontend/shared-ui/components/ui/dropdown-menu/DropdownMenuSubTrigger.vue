<script setup>
import { computed } from 'vue'
import { DropdownMenuSubTrigger, useForwardProps } from 'radix-vue'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { cn } from '../../../lib/utils'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

const props = defineProps({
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
  <DropdownMenuSubTrigger
    v-bind="forwardedProps"
    :class="
      cn(
        MENU_ROW,
        'cursor-pointer focus:bg-[var(--chat-hover)] data-[state=open]:bg-[var(--chat-hover)]',
        props.class
      )
    "
  >
    <slot />
    <IconChevronRight class="ml-auto text-muted-foreground" />
  </DropdownMenuSubTrigger>
</template>
