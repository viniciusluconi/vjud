<template>
  <Dialog :open="!!forwarding" @update:open="(open) => !open && close()">
    <DialogContent
      class="flex max-h-[min(720px,calc(100dvh-2rem))] w-[436px] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden rounded-[24px] p-0"
      hide-close-button
      @open-auto-focus.prevent="searchEl?.focus()"
    >
      <!-- WhatsApp's forward dialog: close, title, a search field and the recent chats to tick. -->
      <div class="flex items-center gap-4 px-4 pb-3 pt-4">
        <DialogClose
          class="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="t('globals.messages.close')"
        >
          <IconClose class="size-6" aria-hidden="true" />
        </DialogClose>
        <DialogTitle class="text-base font-medium leading-6 text-foreground">
          {{ t('conversation.forward.title') }}
        </DialogTitle>
        <DialogDescription class="sr-only">{{ t('conversation.forward.limit', { max: MAX_TARGETS }) }}</DialogDescription>
      </div>

      <div class="px-4 pb-2">
        <label
          class="flex h-10 items-center gap-3 rounded-full bg-[var(--chat-hover)] px-3.5 transition-colors hover:bg-[var(--chat-hover-strong)] focus-within:bg-[var(--chat-hover-strong)]"
        >
          <IconSearch class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref="searchEl"
            v-model="term"
            type="search"
            class="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            :placeholder="t('conversation.forward.search')"
            :aria-label="t('conversation.forward.search')"
          />
          <IconProgressActivity v-if="loading" class="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        </label>
      </div>

      <div class="min-h-[160px] flex-1 overflow-y-auto overscroll-contain">
        <p class="px-6 pb-2 pt-3 text-[15px] leading-5 text-primary">
          {{ selected.length >= MAX_TARGETS ? t('conversation.forward.limit', { max: MAX_TARGETS }) : t('conversation.forward.recent') }}
        </p>
        <p v-if="!loading && targets.length === 0" class="px-6 py-8 text-center text-sm text-muted-foreground">
          {{ t('conversation.forward.noResults') }}
        </p>
        <ul>
          <li v-for="target in targets" :key="target.uuid">
            <button
              type="button"
              role="checkbox"
              :aria-checked="isSelected(target)"
              :disabled="!canPick(target)"
              class="flex h-[72px] w-full items-center gap-4 px-6 text-left outline-none transition-colors hover:bg-[var(--chat-hover)] focus-visible:bg-[var(--chat-hover)] disabled:cursor-not-allowed disabled:hover:bg-transparent"
              @click="toggle(target)"
            >
              <span
                class="flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border-2 transition-colors"
                :class="[
                  isSelected(target) ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60',
                  { 'opacity-40': !windowOpen(target) }
                ]"
                aria-hidden="true"
              >
                <IconCheck v-if="isSelected(target)" class="size-3.5" />
              </span>
              <Avatar class="size-12 shrink-0" :class="{ 'opacity-50': !windowOpen(target) }">
                <AvatarImage v-if="target.contact?.avatar_url" :src="target.contact.avatar_url" alt="" class="object-cover" />
                <AvatarFallback :name="avatarNameOf(target)" />
              </Avatar>
              <span class="flex min-w-0 flex-1 flex-col">
                <span
                  class="truncate text-base leading-[21px]"
                  :class="windowOpen(target) ? 'text-foreground' : 'text-muted-foreground'"
                >
                  {{ nameOf(target) }}
                </span>
                <span class="truncate text-sm leading-5 text-muted-foreground">
                  {{ windowOpen(target) ? subtitleOf(target) : t('conversation.forward.windowClosed') }}
                </span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <!-- The message as it will go out, then who receives it and WhatsApp's round send button. -->
      <div v-if="previewRef" class="border-t border-border px-4 py-3">
        <QuotedMessage :quote="previewRef" :interactive="false" compact />
      </div>
      <p v-else class="border-t border-border px-6 py-3 text-sm leading-5 text-muted-foreground">
        {{ t('conversation.forward.messages', messages.length) }}
      </p>
      <div
        v-if="selected.length > 0"
        class="flex items-center gap-3 bg-[var(--chat-hover)] py-3 pl-6 pr-4"
      >
        <p class="min-w-0 flex-1 truncate text-[15px] text-foreground">{{ selectedNames }}</p>
        <Button
          type="button"
          size="icon-lg"
          class="shrink-0 shadow-md"
          :aria-label="t('globals.messages.send')"
          :isLoading="sending"
          :disabled="sending"
          @click="send"
        >
          <IconSendFilled aria-hidden="true" />
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useDebounceFn } from '@vueuse/core'
import IconCheck from '~icons/material-symbols/check-outline'
import IconClose from '~icons/material-symbols/close-outline'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline'
import IconSearch from '~icons/material-symbols/search-outline'
import IconSendFilled from '~icons/material-symbols/send'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@shared-ui/components/ui/dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { isWhatsAppWindowOpen } from '@main/features/conversation/whatsappTemplate'
import QuotedMessage from '@main/features/conversation/message/QuotedMessage.vue'
import { buildReplyRef } from '@main/features/conversation/message/messageActions.js'

// WhatsApp forwards one message to at most five chats at once.
const MAX_TARGETS = 5
const SEARCH_DEBOUNCE_MS = 250

const { t } = useI18n()
const emitter = useEmitter()
const messageActions = useMessageActionsStore()
const { forwarding } = storeToRefs(messageActions)

const searchEl = ref(null)
const term = ref('')
const targets = ref([])
const selected = ref([])
const loading = ref(false)
const sending = ref(false)
let requestSeq = 0

const messages = computed(() => forwarding.value?.messages || [])
const previewRef = computed(() => (messages.value.length === 1 ? buildReplyRef(messages.value[0].message) : null))

const nameOf = (target) =>
  `${target.contact?.first_name || ''} ${target.contact?.last_name || ''}`.trim() ||
  target.contact?.phone_number ||
  ''
const subtitleOf = (target) => target.contact?.phone_number || target.last_message || ''
const avatarNameOf = (target) => [target.contact?.first_name, target.contact?.last_name].filter(Boolean).join(' ')
const windowOpen = (target) => isWhatsAppWindowOpen(target)
const isSelected = (target) => selected.value.some((s) => s.uuid === target.uuid)
// A chat outside its 24-hour window takes only templates, so WhatsApp would refuse the copy.
const canPick = (target) =>
  !sending.value && windowOpen(target) && (isSelected(target) || selected.value.length < MAX_TARGETS)

const selectedNames = computed(() => selected.value.map(nameOf).join(', '))

const toggle = (target) => {
  if (!canPick(target)) return
  selected.value = isSelected(target)
    ? selected.value.filter((s) => s.uuid !== target.uuid)
    : [...selected.value, target]
}

const fetchTargets = async () => {
  const seq = ++requestSeq
  loading.value = true
  try {
    const response = await api.getForwardTargets({ q: term.value.trim() })
    if (seq === requestSeq) targets.value = response.data.data || []
  } catch (error) {
    if (seq === requestSeq) {
      targets.value = []
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}
const fetchTargetsDebounced = useDebounceFn(fetchTargets, SEARCH_DEBOUNCE_MS)

watch(term, () => forwarding.value && fetchTargetsDebounced())

watch(
  forwarding,
  (value) => {
    if (!value) return
    term.value = ''
    selected.value = []
    targets.value = []
    fetchTargets()
  },
  { immediate: true }
)

const close = () => {
  if (!sending.value) messageActions.closeForward()
}

const send = async () => {
  if (messages.value.length === 0 || selected.value.length === 0) return
  sending.value = true
  try {
    // One message after the other, so each chat gets them in order. A chat counts when all arrived.
    let results = []
    for (const { conversationUUID, message } of messages.value) {
      const response = await api.forwardMessage(conversationUUID, message.uuid, selected.value.map((s) => s.uuid))
      const round = response.data.data || []
      results = results.length
        ? results.map((before) => (before.ok ? round.find((r) => r.conversation_uuid === before.conversation_uuid) || before : before))
        : round
    }
    const sent = results.filter((r) => r.ok).length
    const firstError = results.find((r) => !r.ok)?.error
    if (sent === 0) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: firstError || t('conversation.forward.failed')
      })
      return
    }
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: sent < results.length ? 'destructive' : undefined,
      description:
        sent < results.length
          ? `${t('conversation.forward.partial', { ok: sent, total: results.length })}. ${firstError || ''}`.trim()
          : t('conversation.forward.sent', sent)
    })
    sending.value = false
    forwarding.value?.onSent?.()
    messageActions.closeForward()
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
  } finally {
    sending.value = false
  }
}
</script>
