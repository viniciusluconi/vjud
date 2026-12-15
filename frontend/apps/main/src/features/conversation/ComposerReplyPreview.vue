<template>
  <!-- The message being answered, above the input, with WhatsApp's close button beside it. -->
  <div class="flex items-center gap-1 pl-0.5 pt-0.5">
    <QuotedMessage :quote="quote" compact class="flex-1" @open="openQuoted" />
    <button
      type="button"
      class="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      :aria-label="$t('conversation.reply.cancel')"
      @click="emit('cancel')"
    >
      <IconClose class="size-5" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup>
import IconClose from '~icons/material-symbols/close-outline-rounded'
import QuotedMessage from '@main/features/conversation/message/QuotedMessage.vue'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'

defineProps({
  quote: { type: Object, required: true }
})
const emit = defineEmits(['cancel'])
const emitter = useEmitter()

const openQuoted = (uuid) => emitter.emit(EMITTER_EVENTS.SCROLL_TO_MESSAGE, { uuid })
</script>
