<script setup>
import { computed, inject } from 'vue'
import { TabsTrigger, useForwardProps } from 'radix-vue'
import { TABS_VARIANT } from './variant'
import { cn } from '../../../lib/utils'

const props = defineProps({
  value: { type: [String, Number], required: true },
  disabled: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)

const variant = inject(TABS_VARIANT, 'line')

// By aria-selected: a tooltip around a tab writes its own state over data-state.
const LOOKS = {
  // The green mark sits on the bar's edge.
  line: 'relative h-full px-4 can-hover:hover:text-foreground aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-[3px] aria-selected:after:bg-primary',
  track:
    'rounded-full px-3.5 py-1.5 aria-selected:bg-background aria-selected:shadow',
  plain: ''
}
</script>

<template>
  <TabsTrigger
    v-bind="forwardedProps"
    :class="
      cn(
        'inline-flex items-center justify-center whitespace-nowrap text-sm font-semibold tracking-label transition-[color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-disabled-foreground aria-selected:text-foreground',
        LOOKS[variant],
        props.class
      )
    "
  >
    <slot />
  </TabsTrigger>
</template>
