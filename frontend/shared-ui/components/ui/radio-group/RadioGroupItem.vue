<script setup>
import { computed } from 'vue'
import { RadioGroupIndicator, RadioGroupItem, useForwardProps } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  id: { type: String, required: false },
  value: { type: [String, Boolean], required: false },
  disabled: { type: Boolean, required: false },
  required: { type: Boolean, required: false },
  name: { type: String, required: false },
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
  <RadioGroupItem
    v-bind="forwardedProps"
    :class="
      cn(
        'aspect-square size-5 shrink-0 rounded-full border-[1.6px] border-input transition-colors duration-120 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary',
        props.class
      )
    "
  >
    <RadioGroupIndicator class="flex h-full w-full items-center justify-center">
      <span class="size-2.5 rounded-full bg-primary" />
    </RadioGroupIndicator>
  </RadioGroupItem>
</template>
