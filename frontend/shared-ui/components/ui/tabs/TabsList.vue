<script setup>
import { computed, provide } from 'vue'
import { TabsList } from 'radix-vue'
import { TABS_VARIANT } from './variant'
import { cn } from '../../../lib/utils'

const props = defineProps({
  loop: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  // 'line' for the sections of a page, underlined as in WhatsApp; 'track' for a small switch between looks or views;
  // 'plain' for a bar that draws its own.
  variant: { type: String, required: false, default: 'line' },
  class: { type: null, required: false }
})

const LOOKS = {
  line: 'h-12',
  track: 'h-10 justify-center rounded-full bg-muted p-1',
  plain: ''
}

provide(
  TABS_VARIANT,
  computed(() => props.variant)
)

const delegatedProps = computed(() => {
  const { class: _, variant: __, ...delegated } = props

  return delegated
})
</script>

<template>
  <TabsList
    v-bind="delegatedProps"
    :class="
      cn('inline-flex items-center text-muted-foreground', LOOKS[variant], props.class)
    "
  >
    <slot />
  </TabsList>
</template>
