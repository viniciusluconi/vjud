<script setup>
import { reactiveOmit } from "@vueuse/core";
import { RangeCalendarCellTrigger, useForwardProps } from "reka-ui";
import { cn } from '@shared-ui/lib/utils';

const props = defineProps({
  day: { type: null, required: true },
  month: { type: null, required: true },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});

const delegatedProps = reactiveOmit(props, "class");

const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <RangeCalendarCellTrigger
    :class="
      cn(
        'inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-sm transition-colors duration-150 can-hover:hover:bg-[var(--chat-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        '[&[data-today]:not([data-selected])]:font-semibold [&[data-today]:not([data-selected])]:text-primary',
        'data-[selected]:text-tonal-foreground',
        'data-[selection-start]:bg-primary data-[selection-start]:text-primary-foreground can-hover:data-[selection-start]:hover:bg-primary',
        'data-[selection-end]:bg-primary data-[selection-end]:text-primary-foreground can-hover:data-[selection-end]:hover:bg-primary',
        'data-[outside-view]:text-disabled-foreground',
        'data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground',
        'data-[unavailable]:pointer-events-none data-[unavailable]:text-disabled-foreground data-[unavailable]:line-through',
        props.class,
      )
    "
    v-bind="forwardedProps"
  >
    <slot />
  </RangeCalendarCellTrigger>
</template>
