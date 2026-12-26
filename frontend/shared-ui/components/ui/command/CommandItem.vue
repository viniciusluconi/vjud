<script setup>
import { computed } from 'vue'
import { ComboboxItem, useForwardPropsEmits } from 'radix-vue'
import { cn } from '../../../lib/utils'
import { MENU_ROW } from '@shared-ui/lib/surfaces'

const props = defineProps({
  value: { type: null, required: true },
  disabled: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})
const emits = defineEmits(['select'])

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <ComboboxItem
    v-bind="forwarded"
    :class="cn(MENU_ROW, 'cursor-pointer data-[highlighted]:bg-[var(--chat-hover)]', props.class)"
  >
    <slot />
  </ComboboxItem>
</template>
