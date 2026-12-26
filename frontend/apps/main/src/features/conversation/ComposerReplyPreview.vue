<template>
  <!-- The message being answered, above the input: WhatsApp's card, with the close button in its corner. -->
  <div class="px-0.5 pt-0.5">
    <div class="chat-quote flex overflow-hidden rounded-[7.5px]">
      <QuotedMessage
        :quote="quote"
        compact
        :thumbnail="false"
        class="flex-1 !rounded-none !bg-transparent"
        @open="openQuoted"
      />
      <button
        type="button"
        class="m-2 ml-4 flex size-10 shrink-0 items-center justify-center rounded-full text-foreground outline-none transition-[background-color,transform] duration-150 ease-press can-hover:hover:bg-[var(--chat-hover)] motion-safe:active:scale-[0.92] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        :aria-label="$t('conversation.reply.cancel')"
        @click="emit('cancel')"
      >
        <IconClose class="size-6" aria-hidden="true" />
      </button>
    </div>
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
