<script setup>
import { computed } from 'vue'
import { SelectIcon, SelectTrigger, useForwardProps } from 'radix-vue'
import IconExpandMore from '~icons/material-symbols/keyboard-arrow-down-rounded'
import { cn } from '@shared-ui/lib/utils'
import { FIELD_FOCUS, FIELD_SURFACE } from '@shared-ui/lib/surfaces'

const props = defineProps({
  disabled: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})

const delegatedProps = computed(() => {
  const delegated = { ...props }
  delete delegated.class

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectTrigger
    v-bind="forwardedProps"
    :class="
      cn(
        FIELD_SURFACE,
        FIELD_FOCUS,
        'flex h-10 w-full items-center justify-between gap-2 whitespace-nowrap px-3 py-2 data-[state=open]:border-primary data-[placeholder]:text-muted-foreground data-[state=open]:shadow-field [&>span]:truncate',
        props.class
      )
    "
  >
    <slot />
    <SelectIcon as-child>
      <IconExpandMore class="size-5 shrink-0 text-muted-foreground" />
    </SelectIcon>
  </SelectTrigger>
</template>
