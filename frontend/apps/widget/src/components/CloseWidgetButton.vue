<template>
  <button
    type="button"
    class="ld-icon-button"
    :class="colorClass"
    :aria-label="$t('globals.messages.closeChat')"
    @click="closeWidget"
  >
    <IconClose aria-hidden="true" />
  </button>
</template>

<script setup>
import IconClose from '~icons/material-symbols/close-rounded'
import { useWidgetStore } from '@widget/store/widget.js'

defineProps({
  colorClass: { type: String, default: 'text-muted-foreground hover:text-foreground' }
})

const widgetStore = useWidgetStore()
const closeWidget = () => widgetStore.closeWidget()
</script>
