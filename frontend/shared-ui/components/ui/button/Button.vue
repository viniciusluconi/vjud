<script setup>
import { Primitive } from 'reka-ui'
import { cn } from '@shared-ui/lib/utils'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
import { buttonVariants } from '.'
const props = defineProps({
  variant: { type: null, required: false },
  size: { type: null, required: false },
  class: { type: null, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false, default: 'button' },
  isLoading: { type: Boolean, required: false, default: false },
  disabled: { type: Boolean, required: false, default: false }
})
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    :class="cn(buttonVariants({ variant: variant || undefined, size: size || undefined }), 'relative', props.class)"
    :disabled="isLoading || disabled"
    :aria-busy="isLoading || undefined"
  >
    <!-- As the child, the look goes to the slot's own element, which has to come first. -->
    <slot v-if="asChild" />
    <template v-else>
      <span class="contents" :class="{ invisible: isLoading }"><slot /></span>
      <span
        v-if="isLoading"
        class="absolute inset-0 flex items-center justify-center pointer-events-none"
      >
        <SpinnerRing class="h-5 w-5" />
      </span>
    </template>
  </Primitive>
</template>
