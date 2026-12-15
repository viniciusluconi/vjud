<template>
  <Button
    type="button"
    variant="ghost"
    @click.stop="onClose"
    size="xs"
    class="text-muted-foreground hover:text-foreground hover:bg-accent w-6 h-6 p-0"
    :aria-label="ariaLabel"
  >
    <slot>
      <IconClose />
    </slot>
  </Button>
</template>

<script setup>
import { Button } from '@shared-ui/components/ui/button'
import IconClose from '~icons/material-symbols/close-outline-rounded'

defineProps({
  onClose: {
    type: Function,
    required: true
  },
  ariaLabel: {
    type: String,
    default: 'Close'
  }
})
</script>
