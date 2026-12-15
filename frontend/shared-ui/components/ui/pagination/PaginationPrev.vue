<script setup>
import { Button } from '../button';
import IconChevronLeft from '~icons/material-symbols/chevron-left-outline-rounded'
import { PaginationPrev } from 'reka-ui';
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
  <PaginationPrev v-bind="delegatedProps">
    <Button :class="props.class" variant="outline" size="icon">
      <slot>
        <IconChevronLeft />
      </slot>
    </Button>
  </PaginationPrev>
</template>
