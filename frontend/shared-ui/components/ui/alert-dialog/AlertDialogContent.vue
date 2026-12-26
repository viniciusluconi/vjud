<script setup>
import { computed } from 'vue'
import {
  AlertDialogContent,
  AlertDialogOverlay,
  AlertDialogPortal,
  useForwardPropsEmits
} from 'radix-vue'
import { cn } from '@shared-ui/lib/utils'
import { DIALOG_SURFACE, DIMMER } from '@shared-ui/lib/surfaces'

const props = defineProps({
  forceMount: { type: Boolean, required: false },
  trapFocus: { type: Boolean, required: false },
  disableOutsidePointerEvents: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false }
})
const emits = defineEmits([
  'escapeKeyDown',
  'pointerDownOutside',
  'focusOutside',
  'interactOutside',
  'openAutoFocus',
  'closeAutoFocus'
])

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <AlertDialogPortal>
    <AlertDialogOverlay :class="DIMMER" />
    <AlertDialogContent
      v-bind="forwarded"
      :class="
        cn(
          DIALOG_SURFACE,
          'fixed left-1/2 top-1/2 max-h-[calc(100dvh-2rem)] overflow-y-auto [translate:-50%_-50%]',
          props.class
        )
      "
    >
      <slot />
    </AlertDialogContent>
  </AlertDialogPortal>
</template>
