<template>
  <!-- WhatsApp Web's composer: one rounded bar; replying, it opens into a box with the quote. -->
  <div class="shrink-0 px-2 pb-2 pt-1 md:px-3 md:pb-3 md:pt-1.5" @keydown.escape.exact="replyTo = null">
    <div
      class="chat-composer relative flex min-h-[52px] min-w-0 flex-col rounded-b-[26px] p-1.5"
      :class="replyQuote ? 'rounded-t-[14px]' : 'rounded-t-[26px]'"
    >
      <JunoComposerMenu :id="menuId" :menu="menu" />
      <div v-if="replyQuote" class="flex items-center gap-1 pb-1 pl-0.5 pt-0.5">
        <AIThreadQuote :quote="replyQuote" compact class="flex-1" @open="emit('jump', $event)" />
        <button
          type="button"
          class="flex size-10 shrink-0 items-center justify-center rounded-full text-foreground outline-none transition-[background-color,transform] duration-150 ease-press can-hover:hover:bg-[var(--chat-hover)] motion-safe:active:scale-[0.92] focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="t('conversation.reply.cancel')"
          @click="replyTo = null"
        >
          <IconClose class="size-6" aria-hidden="true" />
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
          aria-autocomplete="list"
          :aria-controls="menu.items.value.length ? menuId : undefined"
          :aria-activedescendant="menu.items.value.length ? `${menuId}-${menu.selected.value}` : undefined"
          @keydown="menu.onKeydown"
          @keydown.enter.exact="onEnter"
          @input="menu.follow"
          @keyup="menu.follow"
          @click="menu.follow"
          @focus="onFocus"
          @blur="menu.focused.value = false"
        />
        <Button
          type="button"
          variant="send"
          size="icon"
          :class="['shrink-0', { [EMPTY_SEND_CLASS]: !sending }]"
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
import { computed, nextTick, onMounted, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import { Button, EMPTY_SEND_CLASS } from '@shared-ui/components/ui/button'
import { useIsMobile } from '@shared-ui/composables'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import JunoComposerMenu from '@main/features/juno/JunoComposerMenu.vue'
import { mentionsIn } from '@main/features/juno/composerMenu'
import { useComposerMenu } from '@main/features/juno/useComposerMenu'
import { useAIThreadStore } from '@main/stores/aiThread'
import AIThreadQuote from './AIThreadQuote.vue'
import { AUTHOR_AI, quoteText } from './aiThread.js'

const props = defineProps({
  assistantId: { type: Number, required: true },
  assistantName: { type: String, default: '' }
})
// The thread message being answered, or null.
const replyTo = defineModel('replyTo', { type: Object, default: null })
const emit = defineEmits(['sent', 'jump'])

const { t } = useI18n()
const store = useAIThreadStore()
const emitter = useEmitter()
const isMobile = useIsMobile()

const inputEl = ref(null)
// What is being written stays with its assistant, whichever is on screen.
const text = computed({
  get: () => store.drafts[props.assistantId] || '',
  set: (value) => (store.drafts[props.assistantId] = value)
})
const mentions = computed({
  get: () => store.draftMentions[props.assistantId] || [],
  set: (value) => (store.draftMentions[props.assistantId] = value)
})
const menuId = useId()
const menu = useComposerMenu({ inputEl, draft: text, mentions })
const onFocus = () => {
  menu.focused.value = true
  menu.follow()
}
const sendingTo = reactive(new Set())
const sending = computed(() => sendingTo.has(props.assistantId))

const canSend = computed(() => text.value.trim().length > 0 && !sending.value)
const placeholder = computed(() => {
  if (replyTo.value) return t('aiThread.composer.replyPlaceholder')
  return t(isMobile.value ? 'aiThread.composer.placeholder' : 'aiThread.composer.placeholderWithLists')
})

const replyQuote = computed(() => {
  const msg = replyTo.value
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
watch(text, () => nextTick(autosize))
onMounted(autosize)

// Enter sends on a computer; on a phone it starts a new line, as in WhatsApp.
function onEnter (event) {
  // The list open over the box took it.
  if (isMobile.value || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  submit()
}

async function submit () {
  if (!canSend.value) return
  const id = props.assistantId
  const content = text.value.trim()
  const quote = replyTo.value
  const picked = mentionsIn(content, mentions.value)
  // What is typed from here on is the next message.
  text.value = ''
  mentions.value = []
  replyTo.value = null
  sendingTo.add(id)
  focus()
  try {
    await store.send(id, content, quote?.uuid, picked)
    if (id === props.assistantId) emit('sent')
  } catch (err) {
    store.drafts[id] = [content, store.drafts[id]].filter(Boolean).join('\n')
    store.draftMentions[id] = [...picked, ...(store.draftMentions[id] || [])]
    if (id === props.assistantId) replyTo.value ??= quote
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(err).message })
  } finally {
    sendingTo.delete(id)
  }
}

function focus () {
  inputEl.value?.focus()
}

// Starting a reply puts the cursor in the box, as WhatsApp does.
watch(
  () => replyTo.value?.uuid,
  (uuid) => {
    if (uuid) nextTick(focus)
  }
)

defineExpose({ focus })
</script>
