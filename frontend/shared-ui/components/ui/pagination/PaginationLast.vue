<script setup>
import { Button } from '../button';
import IconKeyboardDoubleArrowRight from '~icons/material-symbols/keyboard-double-arrow-right-outline-rounded'
import { PaginationLast } from 'reka-ui';
import { computed } from 'vue';

const props = defineProps({
  asChild: { type: Boolean, required: false, default: true },
  as: { type: null, required: false },
  class: { type: null, required: false },
});

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props;

  return delegated;
});
</script>

<template>
  <PaginationLast v-bind="delegatedProps">
    <Button :class="props.class" variant="outline" size="icon">
      <slot>
        <IconKeyboardDoubleArrowRight />
      </slot>
    </Button>
  </PaginationLast>
</template>
