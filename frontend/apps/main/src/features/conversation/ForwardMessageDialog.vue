<template>
  <Dialog :open="!!forwarding" @update:open="(open) => !open && close()">
    <DialogContent
      class="flex max-h-[min(720px,calc(100dvh-2rem))] w-[436px] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0"
      hide-close-button
      @open-auto-focus.prevent="searchEl?.input?.$el?.focus()"
    >
      <!-- WhatsApp's forward dialog: close, title, a search field and the recent chats to tick. -->
      <div class="flex h-16 shrink-0 items-center gap-2 px-2.5">
        <DialogClose as-child>
          <Button type="button" variant="ghost" size="icon" :aria-label="t('globals.messages.close')">
            <IconClose aria-hidden="true" />
          </Button>
        </DialogClose>
        <DialogTitle class="text-base leading-6">
          {{ t('conversation.forward.title') }}
        </DialogTitle>
        <DialogDescription class="sr-only">{{ t('conversation.forward.limit', { max: MAX_TARGETS }) }}</DialogDescription>
      </div>

      <SearchInput
        ref="searchEl"
        v-model="term"
        class="mx-5 mb-2 shrink-0"
        :placeholder="t('conversation.forward.search')"
        :clear-label="t('globals.messages.clearSearch')"
        :loading="loading"
      />

      <div class="min-h-[160px] flex-1 overflow-y-auto overscroll-contain">
        <p class="px-6 pb-2 pt-3 text-sm font-semibold tracking-label text-muted-foreground">
          {{ selected.length >= MAX_TARGETS ? t('conversation.forward.limit', { max: MAX_TARGETS }) : t('conversation.forward.recent') }}
        </p>
        <p v-if="!loading && targets.length === 0" class="px-6 py-8 text-center text-sm text-muted-foreground">
          {{ t('conversation.forward.noResults') }}
        </p>
        <ul class="px-2.5 pb-2.5">
          <li v-for="target in targets" :key="target.uuid">
            <button
              type="button"
              role="checkbox"
              :aria-checked="isSelected(target)"
              :disabled="!canPick(target)"
              class="flex h-[72px] w-full items-center gap-[15px] rounded-lg px-[13px] text-left outline-none transition-colors can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:hover:bg-transparent"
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
        class="flex items-center gap-3 bg-secondary py-3 pl-6 pr-4"
      >
        <p class="min-w-0 flex-1 truncate text-sm">{{ selectedNames }}</p>
        <Button
          type="button"
          variant="send"
          size="icon-lg"
          class="shrink-0"
          :aria-label="t('globals.messages.send')"
          :isLoading="sending"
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
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@shared-ui/components/ui/dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button } from '@shared-ui/components/ui/button'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import api from '@main/api'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { forwardMessages } from '@main/features/conversation/forwardMessages'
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
// What already arrived while the dialog is open: trying again after a failure sends only the rest.
let delivered = new Set()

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
    delivered = new Set()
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
  const total = selected.value.length
  try {
    const { sent, error } = await forwardMessages(
      messages.value,
      selected.value.map((s) => s.uuid),
      delivered,
      async (...args) => (await api.forwardMessage(...args)).data.data || []
    )
    if (sent === 0) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: error || t('conversation.forward.failed')
      })
      return
    }
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: sent < total ? 'destructive' : undefined,
      description:
        sent < total
          ? `${t('conversation.forward.partial', { ok: sent, total })}. ${error || ''}`.trim()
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
