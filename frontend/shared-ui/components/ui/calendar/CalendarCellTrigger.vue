<script setup>
import { computed } from 'vue'
import { CalendarCellTrigger, useForwardProps } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  day: { type: null, required: true },
  month: { type: null, required: true },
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
  <CalendarCellTrigger
    :class="
      cn(
        'inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-sm transition-colors duration-150 can-hover:hover:bg-[var(--chat-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        '[&[data-today]:not([data-selected])]:font-semibold [&[data-today]:not([data-selected])]:text-primary',
        'data-[selected]:bg-primary data-[selected]:text-primary-foreground can-hover:data-[selected]:hover:bg-primary',
        'data-[outside-view]:text-disabled-foreground [&[data-outside-view][data-selected]]:bg-transparent [&[data-outside-view][data-selected]]:text-disabled-foreground',
        'data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground',
        'data-[unavailable]:pointer-events-none data-[unavailable]:text-disabled-foreground data-[unavailable]:line-through',
        props.class
      )
    "
    v-bind="forwardedProps"
  >
    <slot />
  </CalendarCellTrigger>
</template>
