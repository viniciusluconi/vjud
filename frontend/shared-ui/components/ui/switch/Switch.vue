<script setup>
import { computed } from 'vue'
import { SwitchRoot, SwitchThumb, useForwardPropsEmits } from 'radix-vue'
import { cn } from '../../../lib/utils'

const props = defineProps({
  defaultChecked: { type: Boolean, required: false },
  checked: { type: Boolean, required: false },
  disabled: { type: Boolean, required: false },
  required: { type: Boolean, required: false },
  name: { type: String, required: false },
  id: { type: String, required: false },
  value: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})

const emits = defineEmits(['update:checked'])

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <SwitchRoot
    v-bind="forwarded"
    :class="
      cn(
        'peer inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border-[1.6px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=unchecked]:border-input data-[state=checked]:bg-primary data-[state=unchecked]:bg-muted',
        props.class
      )
    "
  >
    <SwitchThumb
      class="pointer-events-none block rounded-full transition-[transform,width,height,background-color] duration-150 data-[state=checked]:size-4 data-[state=unchecked]:size-3 data-[state=checked]:translate-x-[18.4px] data-[state=unchecked]:translate-x-[4.4px] data-[state=checked]:bg-primary-foreground data-[state=unchecked]:bg-input motion-reduce:transition-none"
    />
  </SwitchRoot>
</template>
