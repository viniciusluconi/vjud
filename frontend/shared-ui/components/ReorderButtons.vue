<script setup>
import { useI18n } from 'vue-i18n'
import IconArrowDownward from '~icons/material-symbols/arrow-downward-outline-rounded'
import IconArrowUpward from '~icons/material-symbols/arrow-upward-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'

defineProps({
  index: { type: Number, required: true },
  length: { type: Number, required: true }
})

const emit = defineEmits(['move'])
const { t } = useI18n()
</script>

<template>
  <div class="flex shrink-0 can-hover:opacity-0 can-hover:group-hover/reorder:opacity-100 can-hover:group-focus-within/reorder:opacity-100">
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      :disabled="index === 0"
      :aria-label="t('globals.messages.moveUp')"
      @click="emit('move', -1)"
    >
      <IconArrowUpward aria-hidden="true" />
    </Button>
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      :disabled="index === length - 1"
      :aria-label="t('globals.messages.moveDown')"
      @click="emit('move', 1)"
    >
      <IconArrowDownward aria-hidden="true" />
    </Button>
  </div>
</template>
