<script setup>
import { computed } from 'vue'
import { CalendarNext, useForwardProps } from 'radix-vue'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { cn } from '../../../lib/utils'
import { buttonVariants } from '../button'

const props = defineProps({
  step: { type: String, required: false },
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
  <CalendarNext
    :class="cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'data-[disabled]:text-disabled-foreground', props.class)"
    v-bind="forwardedProps"
  >
    <slot>
      <IconChevronRight />
    </slot>
  </CalendarNext>
</template>
