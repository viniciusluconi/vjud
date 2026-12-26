<script setup>
import { reactiveOmit } from "@vueuse/core";
import { ContextMenuLabel } from "reka-ui";
import { cn } from "@shared-ui/lib/utils";

const props = defineProps({
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
  inset: { type: Boolean, required: false },
});

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <ContextMenuLabel
    v-bind="delegatedProps"
    :class="
      cn(
        'px-[11px] py-1.5 text-sm font-semibold tracking-label text-muted-foreground',
        inset && 'pl-10',
        props.class,
      )
    "
  >
    <slot />
  </ContextMenuLabel>
</template>
