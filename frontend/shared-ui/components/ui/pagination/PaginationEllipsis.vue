<script setup>
import { cn } from '../../../lib/utils';
import IconMoreHoriz from '~icons/material-symbols/more-horiz-outline-rounded'
import { PaginationEllipsis } from 'reka-ui';
import { computed } from 'vue';

const props = defineProps({
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props;

  return delegated;
});
</script>

<template>
  <PaginationEllipsis
    v-bind="delegatedProps"
    :class="cn('w-10 h-10 flex items-center justify-center', props.class)"
  >
    <slot>
      <IconMoreHoriz />
    </slot>
  </PaginationEllipsis>
</template>
