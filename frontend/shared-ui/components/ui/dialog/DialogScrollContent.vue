<script setup>
import { computed } from 'vue'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  useForwardPropsEmits
} from 'radix-vue'
import { cn } from '@shared-ui/lib/utils'
import { DIALOG_SURFACE, DIMMER } from '@shared-ui/lib/surfaces'
import { buttonVariants } from '@shared-ui/components/ui/button'
import IconClose from '~icons/material-symbols/close-outline-rounded'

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
  <DialogPortal>
    <DialogOverlay :class="cn(DIMMER, 'grid place-items-center overflow-y-auto')">
      <DialogContent
        :class="cn(DIALOG_SURFACE, 'relative my-4', props.class)"
        v-bind="forwarded"
        @pointer-down-outside="
          (event) => {
            const originalEvent = event.detail.originalEvent
            const target = originalEvent.target
            if (
              originalEvent.offsetX > target.clientWidth ||
              originalEvent.offsetY > target.clientHeight
            ) {
              event.preventDefault()
            }
          }
        "
      >
        <slot />

        <DialogClose type="button" :class="cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'absolute right-3 top-3 text-foreground')">
          <IconClose aria-hidden="true" />
          <span class="sr-only">{{ $t('globals.messages.close') }}</span>
        </DialogClose>
      </DialogContent>
    </DialogOverlay>
  </DialogPortal>
</template>
