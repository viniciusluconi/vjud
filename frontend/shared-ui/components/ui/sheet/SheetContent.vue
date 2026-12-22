<script setup>
import { reactiveOmit } from '@vueuse/core'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  useForwardPropsEmits
} from 'radix-vue'
import { cn } from '@shared-ui/lib/utils'
import { buttonVariants } from '@shared-ui/components/ui/button'
import { sheetVariants } from '.'

defineOptions({
  inheritAttrs: false
})

const props = defineProps({
  class: { type: null, required: false },
  side: { type: null, required: false },
  forceMount: { type: Boolean, required: false },
  trapFocus: { type: Boolean, required: false },
  disableOutsidePointerEvents: { type: Boolean, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false }
})

const emits = defineEmits([
  'escapeKeyDown',
  'pointerDownOutside',
  'focusOutside',
  'interactOutside',
  'openAutoFocus',
  'closeAutoFocus'
])

const delegatedProps = reactiveOmit(props, 'class', 'side')

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DialogPortal>
    <DialogOverlay
      class="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
    />
    <DialogContent
      :class="cn(sheetVariants({ side }), props.class)"
      v-bind="{ ...forwarded, ...$attrs }"
    >
      <slot />

      <DialogClose
        type="button"
        :class="cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'absolute right-3 top-3 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground')"
      >
        <IconClose aria-hidden="true" />
        <span class="sr-only">{{ $t('globals.messages.close') }}</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>
