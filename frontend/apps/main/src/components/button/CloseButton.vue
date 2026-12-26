<template>
  <Button
    type="button"
    variant="ghost"
    @click.stop="onClose"
    size="icon-xs"
    class="text-muted-foreground hover:text-foreground"
    :aria-label="ariaLabel || $t('globals.messages.close')"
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
    default: ''
  }
})
</script>
