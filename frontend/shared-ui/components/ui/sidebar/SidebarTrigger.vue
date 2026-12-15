<script setup>
import IconLeftPanelOpen from '~icons/material-symbols/left-panel-open-outline-rounded'
import { cn } from '../../../lib/utils';
import { Button } from '../button';
import { useSidebar } from './utils';

const props = defineProps({
  class: { type: null, required: false },
});

const { toggleSidebar } = useSidebar();
</script>

<template>
  <Button
    data-sidebar="trigger"
    variant="ghost"
    size="icon-xs"
    :class="cn('max-lg:size-11', props.class)"
    @click="toggleSidebar"
  >
    <IconLeftPanelOpen />
    <span class="sr-only">{{ $t('globals.messages.toggleSidebar') }}</span>
  </Button>
</template>
