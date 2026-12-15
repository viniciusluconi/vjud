<template>
  <!-- WhatsApp Web's composer: one rounded bar; replying, it opens into a box with the quote. -->
  <div class="shrink-0 px-2 pb-2 pt-1 md:px-3 md:pb-3 md:pt-1.5" @keydown.escape.exact="replyTo && emit('cancelReply')">
    <div
      class="relative flex min-h-[52px] min-w-0 flex-col bg-card p-1.5 shadow-[0_0_3px_rgba(0,0,0,0.06),0_2px_6px_rgba(0,0,0,0.05)]"
      :class="replyQuote ? 'rounded-[20px]' : 'rounded-[26px]'"
    >
      <div v-if="replyQuote" class="flex items-center gap-1 pb-1 pl-0.5 pt-0.5">
        <AIThreadQuote :quote="replyQuote" compact class="flex-1" @open="emit('jump', $event)" />
        <button
          type="button"
          class="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="t('conversation.reply.cancel')"
          @click="emit('cancelReply')"
        >
          <IconClose class="size-5" aria-hidden="true" />
        </button>
      </div>
      <div class="flex min-w-0 items-end">
        <textarea
          ref="inputEl"
          v-model="text"
          rows="1"
          class="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-base leading-6 outline-none placeholder:text-muted-foreground lg:text-[15px]"
          :placeholder="placeholder"
          :aria-label="placeholder"
          :disabled="sending"
          @input="autosize"
          @keydown.enter.exact="onEnter"
        />
        <Button
          type="button"
          size="icon"
          class="shrink-0 shadow-none transition-colors disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-100"
          :aria-label="t('globals.messages.send')"
          :disabled="!canSend"
          :isLoading="sending"
          @click="submit"
        >
          <IconSendFilled />
        </Button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useIsMobile } from '@shared-ui/composables'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useAIThreadStore } from '@main/stores/aiThread'
import AIThreadQuote from './AIThreadQuote.vue'
import { AUTHOR_AI, quoteText } from './aiThread.js'

const props = defineProps({
  assistantId: { type: Number, required: true },
  assistantName: { type: String, default: '' },
  // The thread message being answered, or null.
  replyTo: { type: Object, default: null }
})
const emit = defineEmits(['cancelReply', 'sent', 'jump'])

const { t } = useI18n()
const store = useAIThreadStore()
const emitter = useEmitter()
const isMobile = useIsMobile()

const inputEl = ref(null)
const text = ref('')
const sending = ref(false)

const canSend = computed(() => text.value.trim().length > 0 && !sending.value)
const placeholder = computed(() =>
  props.replyTo ? t('aiThread.composer.replyPlaceholder') : t('aiThread.composer.placeholder')
)

const replyQuote = computed(() => {
  const msg = props.replyTo
  if (!msg) return null
  return {
    uuid: msg.uuid,
    from: msg.author,
    author: msg.author === AUTHOR_AI ? props.assistantName : msg.author_name,
    user_id: msg.author_id,
    text: quoteText(msg)
  }
})

function autosize () {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
}

// Enter sends on a computer; on a phone it starts a new line, as in WhatsApp.
function onEnter (event) {
  if (isMobile.value) return
  event.preventDefault()
  submit()
}

async function submit () {
  if (!canSend.value) return
  sending.value = true
  try {
    await store.send(props.assistantId, text.value.trim(), props.replyTo?.uuid)
    text.value = ''
    await nextTick()
    autosize()
    emit('sent')
  } catch (err) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(err).message })
  } finally {
    sending.value = false
    await nextTick()
    inputEl.value?.focus()
  }
}

function focus () {
  inputEl.value?.focus()
}

// Starting a reply puts the cursor in the box, as WhatsApp does.
watch(
  () => props.replyTo?.uuid,
  (uuid) => {
    if (uuid) nextTick(focus)
  }
)

defineExpose({ focus })
</script>
