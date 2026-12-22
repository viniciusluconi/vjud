<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconCircleFilled from '~icons/material-symbols/circle-rounded'
import {
  ContextMenuItemIndicator,
  ContextMenuRadioItem,
  useForwardPropsEmits,
} from "reka-ui";
import { cn } from "@shared-ui/lib/utils";

const props = defineProps({
  value: { type: String, required: true },
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});
const emits = defineEmits(["select"]);

const delegatedProps = reactiveOmit(props, "class");

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <ContextMenuRadioItem
    v-bind="forwarded"
    :class="
      cn(
        'relative flex cursor-default select-none items-center min-h-8 gap-2.5 rounded-2xl py-1.5 pl-9 pr-2.5 text-[13px] [&>svg]:size-4 [&>svg]:shrink-0 outline-none focus:bg-[var(--chat-hover)] focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        props.class,
      )
    "
  >
    <span class="absolute left-2.5 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuItemIndicator>
        <IconCircleFilled class="size-2.5" />
      </ContextMenuItemIndicator>
    </span>
    <slot />
  </ContextMenuRadioItem>
</template>
