<script setup>
import { Button } from '../button';
import IconKeyboardDoubleArrowLeft from '~icons/material-symbols/keyboard-double-arrow-left-outline-rounded'
import { PaginationFirst } from 'reka-ui';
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
  <PaginationFirst v-bind="delegatedProps">
    <Button :class="props.class" variant="outline" size="icon">
      <slot>
        <IconKeyboardDoubleArrowLeft />
      </slot>
    </Button>
  </PaginationFirst>
</template>
