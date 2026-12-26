<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconChevronLeft from '~icons/material-symbols/chevron-left-outline-rounded'
import { RangeCalendarPrev, useForwardProps } from "reka-ui";
import { cn } from '@shared-ui/lib/utils';
import { buttonVariants } from '@shared-ui/components/ui/button';

const props = defineProps({
  prevPage: { type: Function, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});

const delegatedProps = reactiveOmit(props, "class");

const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <RangeCalendarPrev
    :class="cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'data-[disabled]:text-disabled-foreground', props.class)"
    v-bind="forwardedProps"
  >
    <slot>
      <IconChevronLeft />
    </slot>
  </RangeCalendarPrev>
</template>
