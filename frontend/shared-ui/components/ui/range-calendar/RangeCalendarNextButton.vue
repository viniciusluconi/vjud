<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { RangeCalendarNext, useForwardProps } from "reka-ui";
import { cn } from '@shared-ui/lib/utils';
import { buttonVariants } from '@shared-ui/components/ui/button';

const props = defineProps({
  nextPage: { type: Function, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});

const delegatedProps = reactiveOmit(props, "class");

const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <RangeCalendarNext
    :class="cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'data-[disabled]:text-disabled-foreground', props.class)"
    v-bind="forwardedProps"
  >
    <slot>
      <IconChevronRight />
    </slot>
  </RangeCalendarNext>
</template>
