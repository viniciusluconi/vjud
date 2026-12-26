<script setup>
import { reactiveOmit } from "@vueuse/core";
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import {
  ContextMenuCheckboxItem,
  ContextMenuItemIndicator,
  useForwardPropsEmits,
} from "reka-ui";
import { cn } from "@shared-ui/lib/utils";
import { MENU_ROW } from '@shared-ui/lib/surfaces'

const props = defineProps({
  modelValue: { type: [Boolean, String], required: false },
  disabled: { type: Boolean, required: false },
  textValue: { type: String, required: false },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false },
  class: { type: null, required: false },
});
const emits = defineEmits(["select", "update:modelValue"]);

const delegatedProps = reactiveOmit(props, "class");

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <ContextMenuCheckboxItem
    v-bind="forwarded"
    :class="cn(MENU_ROW, 'cursor-pointer pl-10 focus:bg-[var(--chat-hover)]', props.class)"
  >
    <span class="absolute left-[11px] flex size-[18px] items-center justify-center">
      <ContextMenuItemIndicator>
        <IconCheck class="size-[18px]" />
      </ContextMenuItemIndicator>
    </span>
    <slot />
  </ContextMenuCheckboxItem>
</template>
