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
    <DialogOverlay
      :class="
        cn(
          'fixed inset-0 z-50 bg-background/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          props.overlayClass
        )
      "
    />
    <DialogContent
      v-bind="forwarded"
      :class="
        cn(
          'fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto -translate-x-1/2 -translate-y-1/2 gap-4 border bg-card p-6 shadow-lg duration-200 ease-out data-[state=closed]:duration-100 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] rounded-[24px]',
          props.class
        )
      "
    >
      <slot />

      <DialogClose
        type="button"
        v-if="!props.hideCloseButton"
        :class="cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'absolute right-3 top-3 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground')"
      >
        <IconClose aria-hidden="true" />
        <span class="sr-only">{{ $t('globals.messages.close') }}</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>
