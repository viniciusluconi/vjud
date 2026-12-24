<template>
  <!-- The empty chat with someone picked in the panel. The first message creates the conversation. -->
  <div v-if="draft" class="flex h-full min-h-0 flex-col bg-card" data-testid="new-chat-view">
    <div class="relative z-10 flex h-16 shrink-0 items-center gap-1 px-4 shadow-[0_1px_4px_rgb(10_10_10/0.12)]">
      <Button
        v-if="isMobile"
        variant="ghost"
        size="icon"
        class="-ml-2 shrink-0 max-lg:size-11"
        :aria-label="t('globals.messages.back')"
        @click="router.push({ name: 'inbox', params: { type: 'all' } })"
      >
        <IconChevronLeft />
      </Button>
      <Avatar class="size-10 shrink-0 rounded-full">
        <AvatarImage :src="draft.contact?.avatar_url || ''" class="object-cover" />
        <AvatarFallback :name="name" />
      </Avatar>
      <span class="flex min-w-0 flex-col pl-[11px]">
        <h2 class="truncate text-base font-normal leading-[21px]">{{ name }}</h2>
        <span v-if="phone !== name" class="truncate text-[13px] leading-5 text-muted-foreground">{{ phone }}</span>
      </span>
    </div>

    <div class="chat-wallpaper relative flex min-h-0 flex-1 flex-col">
      <div class="flex min-h-0 flex-1 flex-col items-center justify-end overflow-y-auto px-4 pb-4 pt-3">
        <div class="chat-chip max-w-md rounded-[7.5px] px-3 py-1.5 text-center text-xs leading-5 text-muted-foreground">
          <template v-if="blockLines.length">
            <p v-for="line in blockLines" :key="line">{{ line }}</p>
            <button type="button" class="text-link hover:underline" @click="openTemplateForm">
              {{ t('globals.messages.sendTemplate') }}
            </button>
          </template>
          <p v-else>{{ t('conversation.newChat.notice', { inbox: inboxName }) }}</p>
        </div>
      </div>

      <!-- WhatsApp Web's bar: emoji, the message and send. -->
      <div class="relative shrink-0 px-2 pb-2 pt-1 md:px-3 md:pb-3 md:pt-1.5">
        <EmojiPicker
          v-if="emojiOpen"
          ref="emojiEl"
          :native="true"
          class="absolute bottom-full left-2 z-20 mb-1 md:left-3"
          @select="insertEmoji"
        />
        <div
          class="flex min-h-[52px] min-w-0 items-end rounded-[26px] bg-card p-1.5 shadow-[0_0_3px_rgba(0,0,0,0.06),0_2px_6px_rgba(0,0,0,0.05)]"
        >
          <Button
            ref="emojiButtonEl"
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground"
            :class="{ 'text-primary': emojiOpen }"
            :aria-label="t('globals.messages.addEmoji')"
            :aria-pressed="emojiOpen"
            @click="emojiOpen = !emojiOpen"
          >
            <IconMood />
          </Button>
          <textarea
            ref="inputEl"
            v-model="draftText"
            rows="1"
            class="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2 text-base leading-6 outline-none placeholder:text-muted-foreground lg:text-[15px]"
            :placeholder="t('globals.terms.typeMessage')"
            :aria-label="t('globals.terms.typeMessage')"
            :disabled="sending"
            @input="autosize"
            @keydown.enter.exact="onEnter"
            @keydown.esc="emojiOpen = false"
          />
          <Button
            type="button"
            size="icon"
            class="shrink-0 shadow-none transition-colors disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-100"
            :aria-label="t('globals.messages.send')"
            :disabled="!draftText.trim() || sending"
            :isLoading="sending"
            @click="send"
          >
            <IconSendFilled />
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { onClickOutside } from '@vueuse/core'
import IconChevronLeft from '~icons/material-symbols/chevron-left-outline'
import IconMood from '~icons/material-symbols/mood-outline'
import IconSendFilled from '~icons/material-symbols/send'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import { useIsMobile } from '@shared-ui/composables'
import { formatMessageTimestamp } from '@shared-ui/utils/datetime.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import api from '@main/api'
import { useClearBlockedSelfAssignee } from '../useClearBlockedSelfAssignee.js'
import { resetWhatsAppLinkedReady, useWhatsAppLinkedStatus } from '../useWhatsAppLinkedReady.js'
import { linkedBlockLines } from '../whatsappLinkedBlock.js'
import { contactName } from './newChat.js'
import { useNewWhatsAppChat } from './useNewWhatsAppChat.js'
import { useStartChat } from './useStartChat.js'

const MAX_INPUT_HEIGHT = 160

const EmojiPicker = defineAsyncComponent(async () => {
  const [mod] = await Promise.all([import('vue3-emoji-picker'), import('vue3-emoji-picker/css')])
  return mod.default
})

const { t } = useI18n()
const router = useRouter()
const emitter = useEmitter()
const isMobile = useIsMobile()
const userStore = useUserStore()
const conversationStore = useConversationStore()
const { draft, draftText, inboxes } = useNewWhatsAppChat()
const { openConversation, showError } = useStartChat()

const inputEl = ref(null)
const emojiEl = ref(null)
const emojiButtonEl = ref(null)
const emojiOpen = ref(false)
const sending = ref(false)
onClickOutside(emojiEl, () => (emojiOpen.value = false), { ignore: [emojiButtonEl] })

// Who starts the conversation takes it, as in the template form.
const agentId = ref(userStore.userID || null)
useClearBlockedSelfAssignee(() => agentId.value, () => (agentId.value = null))

const phone = computed(() =>
  formatPhoneNumber(
    draft.value?.contact?.phone_number || draft.value?.phone_number,
    draft.value?.contact?.phone_number_country_code
  )
)
const name = computed(() => contactName(draft.value?.contact || draft.value) || phone.value)
const inboxName = computed(
  () => inboxes.value.find(({ id }) => id === draft.value?.inboxId)?.name || ''
)
const status = useWhatsAppLinkedStatus(() => draft.value?.inboxId)
const blockLines = computed(() => linkedBlockLines(status.value, t, formatMessageTimestamp))

const autosize = () => {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT)}px`
}

const focus = () => nextTick(() => inputEl.value?.focus())

const insertEmoji = (emoji) => {
  const el = inputEl.value
  const start = el?.selectionStart ?? draftText.value.length
  const end = el?.selectionEnd ?? start
  draftText.value = draftText.value.slice(0, start) + emoji.i + draftText.value.slice(end)
  nextTick(() => {
    el?.focus()
    el?.setSelectionRange(start + emoji.i.length, start + emoji.i.length)
    autosize()
  })
}

// Enter sends on a computer; on a phone it starts a new line, as in WhatsApp.
const onEnter = (event) => {
  if (isMobile.value || event.isComposing) return
  event.preventDefault()
  send()
}

const send = async () => {
  const text = draftText.value.trim()
  const target = draft.value
  if (!text || sending.value || !target) return
  sending.value = true
  emojiOpen.value = false
  try {
    const { data } = await api.createConversation({
      inbox_id: target.inboxId,
      agent_id: agentId.value ? Number(agentId.value) : null,
      whatsapp_text: text,
      ...(target.contact
        ? { contact_id: target.contact.id }
        : {
            first_name: target.first_name,
            last_name: target.last_name,
            phone_number: target.phone_number,
            phone_number_country_code: target.country
          })
    })
    conversationStore.refreshConversationList()
    // Another chat may have been opened while this one was being created.
    if (draft.value === target) await openConversation(data.data.uuid)
  } catch (error) {
    showError(handleHTTPError(error).message)
    // The number may have just been blocked: ask again instead of trusting the last answer.
    resetWhatsAppLinkedReady()
  } finally {
    sending.value = false
    focus()
  }
}

const openTemplateForm = () =>
  emitter.emit(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, {
    template: true,
    contact: draft.value?.contact || null
  })

// Reloading the page leaves nobody to write to.
onMounted(() => {
  if (!draft.value) router.replace({ name: 'inbox', params: { type: 'all' } })
})
watch(
  draft,
  (value) => {
    if (!value) return
    focus()
    nextTick(autosize)
  },
  { immediate: true }
)
</script>
