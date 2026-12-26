<template>
  <!-- WhatsApp Web's drawer: close and a title over what it holds, which scrolls by itself. -->
  <aside
    ref="rootEl"
    class="flex h-full flex-col bg-card"
    :class="{ 'absolute inset-0 z-20': over }"
    :aria-label="title"
    @keydown.esc.stop="emit('close')"
  >
    <header class="flex h-16 shrink-0 items-center gap-2 px-2.5">
      <Button
        ref="closeEl"
        type="button"
        variant="ghost"
        size="icon"
        :class="PANEL_HEADER_BUTTON_CLASS"
        :aria-label="t(back ? 'globals.messages.back' : 'globals.messages.close')"
        @click="emit(back ? 'back' : 'close')"
      >
        <IconArrowBack v-if="back" aria-hidden="true" />
        <IconClose v-else aria-hidden="true" />
      </Button>
      <h2 class="min-w-0 flex-1 truncate text-base leading-6">{{ title }}</h2>
    </header>
    <slot />
  </aside>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { PANEL_HEADER_BUTTON_CLASS } from '@main/features/conversation/sidebar/panelStyles'

defineProps({
  title: { type: String, required: true },
  // Leaves its place beside the conversation to cover it, where both do not fit.
  over: { type: Boolean, default: false },
  // Opened from another page of the drawer, where the button goes back to.
  back: { type: Boolean, default: false }
})
const emit = defineEmits(['close', 'back'])
const { t } = useI18n()

const rootEl = ref(null)
const closeEl = ref(null)
onMounted(() => {
  // The search has already put the cursor in its box.
  if (!rootEl.value.contains(document.activeElement)) closeEl.value?.$el?.focus?.()
})
</script>
