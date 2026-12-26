<script setup>
import IconMoreHoriz from '~icons/material-symbols/more-horiz-outline-rounded'
import { cn } from '../../../lib/utils'

const props = defineProps({
  class: { type: null, required: false }
})
</script>

<template>
  <span
    role="presentation"
    aria-hidden="true"
    :class="cn('flex h-9 w-9 items-center justify-center', props.class)"
  >
    <slot>
      <IconMoreHoriz class="h-4 w-4" />
    </slot>
    <span class="sr-only">{{ $t('globals.terms.more') }}</span>
  </span>
</template>
