<script setup>
import { computed } from 'vue'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  useForwardPropsEmits
} from 'radix-vue'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import { cn } from '@shared-ui/lib/utils'
import { DIALOG_SURFACE, DIMMER } from '@shared-ui/lib/surfaces'
import { buttonVariants } from '@shared-ui/components/ui/button'

const props = defineProps({
  forceMount: { type: Boolean, required: false },
  trapFocus: { type: Boolean, required: false },
  disableOutsidePointerEvents: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
  overlayClass: { type: null, required: false },
  hideCloseButton: { type: Boolean, required: false }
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
  const delegated = { ...props }
  delete delegated.class
  delete delegated.overlayClass
  delete delegated.hideCloseButton

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DialogPortal>
    <DialogOverlay :class="cn(DIMMER, props.overlayClass)" />
    <DialogContent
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

      <DialogClose type="button" v-if="!props.hideCloseButton" :class="cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'absolute right-3 top-3 text-foreground')">
        <IconClose aria-hidden="true" />
        <span class="sr-only">{{ $t('globals.messages.close') }}</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>
