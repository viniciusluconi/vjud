<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { ContextMenuSubTrigger, useForwardProps } from "reka-ui";
import { cn } from "@shared-ui/lib/utils";

const props = defineProps({
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
  inset: { type: Boolean, required: false },
});

const delegatedProps = reactiveOmit(props, "class");

const forwardedProps = useForwardProps(delegatedProps);
</script>

<template>
  <ContextMenuSubTrigger
    v-bind="forwardedProps"
    :class="
      cn(
        'flex cursor-default select-none items-center min-h-8 gap-2.5 rounded-2xl px-2.5 py-1.5 text-[13px] [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:mr-0 outline-none focus:bg-[var(--chat-hover)] focus:text-accent-foreground data-[state=open]:bg-[var(--chat-hover)] data-[state=open]:text-accent-foreground',
        inset && 'pl-9',
        props.class,
      )
    "
  >
    <slot />
    <IconChevronRight class="ml-auto h-4 w-4" />
  </ContextMenuSubTrigger>
</template>
