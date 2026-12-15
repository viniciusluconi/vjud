<script setup>
import { Primitive } from 'reka-ui'
import { cn } from '@shared-ui/lib/utils'
import { buttonVariants } from '.'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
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
    :class="cn(buttonVariants({ variant, size }), 'relative', props.class)"
    :disabled="isLoading || disabled"
    :aria-busy="isLoading || undefined"
  >
    <span class="contents" :class="{ invisible: isLoading }"><slot /></span>
    <span
      v-if="isLoading"
      class="absolute inset-0 flex items-center justify-center pointer-events-none"
    >
      <IconProgressActivity class="h-5 w-5 animate-spin" aria-hidden="true" />
    </span>
  </Primitive>
</template>
