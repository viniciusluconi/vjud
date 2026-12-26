<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import { ContextMenuSubTrigger, useForwardProps } from "reka-ui";
import { cn } from "@shared-ui/lib/utils";
import { MENU_ROW } from '@shared-ui/lib/surfaces'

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
        MENU_ROW,
        'cursor-pointer focus:bg-[var(--chat-hover)] data-[state=open]:bg-[var(--chat-hover)]',
        inset && 'pl-10',
        props.class,
      )
    "
  >
    <slot />
    <IconChevronRight class="ml-auto text-muted-foreground" />
  </ContextMenuSubTrigger>
</template>
