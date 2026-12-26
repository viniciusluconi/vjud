<script setup>
import { cn } from '../../../lib/utils'

const props = defineProps({
  class: { type: null, required: false }
})
</script>

<template>
  <h5 :class="cn('mb-1 font-semibold leading-5', props.class)">
    <slot />
  </h5>
</template>
