<script setup>
import { Button } from '../button';
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { PaginationNext } from 'reka-ui';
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
  <PaginationNext v-bind="delegatedProps">
    <Button :class="props.class" variant="outline" size="icon">
      <slot>
        <IconChevronRight />
      </slot>
    </Button>
  </PaginationNext>
</template>
