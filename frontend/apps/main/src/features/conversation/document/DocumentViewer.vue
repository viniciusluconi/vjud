<template>
  <!-- WhatsApp Web's document viewer: the whole window, a header naming the sender, file and date,
       the message's actions on the right, and the document's pages below. -->
  <!-- Teleported when it opens, so it covers the "Media" dialog it may have been opened from. -->
  <Teleport v-if="current" to="body">
    <div
      ref="rootEl"
      class="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
      role="dialog"
      aria-modal="true"
      :aria-label="fileName"
      tabindex="-1"
    >
      <header class="flex h-[61px] shrink-0 items-center gap-[15px] border-b border-border pl-7 pr-5">
        <Avatar class="size-10 shrink-0 rounded-full">
          <AvatarImage :src="current.avatarUrl || ''" class="object-cover" />
          <AvatarFallback :name="current.avatarName" />
        </Avatar>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium leading-5">
            <template v-if="current.senderName">{{ current.senderName }} · </template>{{ fileName }}
          </p>
          <p class="truncate text-[13px] leading-5 text-muted-foreground">
            {{ sentAt }}<template v-if="caption"> • {{ caption }}</template>
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <Tooltip v-if="current.message?.uuid && current.conversationUUID">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.document.goToMessage')"
                @click="goToMessage"
              >
                <IconReplyAll aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.document.goToMessage') }}</TooltipContent>
          </Tooltip>
          <Tooltip v-if="capabilities.reply">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.message.reply')"
                @click="reply"
              >
                <IconReply aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.message.reply') }}</TooltipContent>
          </Tooltip>
          <Popover v-if="capabilities.react" v-model:open="reactOpen">
            <Tooltip>
              <TooltipTrigger as-child>
                <PopoverTrigger as-child>
                  <button
                    type="button"
                    :class="HEADER_BUTTON_CLASS"
                    :aria-label="t('conversation.message.react')"
                  >
                    <IconMood aria-hidden="true" />
                  </button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{{ t('conversation.message.react') }}</TooltipContent>
            </Tooltip>
            <PopoverContent
              align="end"
              :side-offset="8"
              class="w-auto overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
              @close-auto-focus="reactPicker = false"
            >
              <ReactionEmojiPicker v-if="reactPicker" @select="react" />
              <MessageReactionBar
                v-else
                :current="currentReaction"
                @select="react"
                @more="reactPicker = true"
              />
            </PopoverContent>
          </Popover>
          <Tooltip v-if="capabilities.forward">
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.message.forward')"
                @click="forward"
              >
                <IconForward aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.message.forward') }}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger as-child>
              <a
                :href="downloadHref"
                :download="fileName"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('conversation.document.downloadAction')"
              >
                <IconDownload aria-hidden="true" />
              </a>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.document.downloadAction') }}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                :class="HEADER_BUTTON_CLASS"
                :aria-label="t('globals.messages.close')"
                @click="close"
              >
                <IconClose aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ t('globals.messages.close') }}</TooltipContent>
          </Tooltip>
        </div>
      </header>

      <div class="relative min-h-0 flex-1 bg-muted" @pointerdown.capture="notePress">
        <PdfDocument
          v-if="kind === 'pdf' && !failed"
          :key="attachment.uuid"
          :src="attachment.url"
          :label="fileName"
          @failed="failed = true"
          @outside="onOutside"
        />
        <DocxDocument
          v-else-if="kind === 'docx' && !failed"
          :key="attachment.uuid"
          :src="attachment.url"
          :label="fileName"
          @failed="failed = true"
          @escape="close"
          @outside="onOutside"
        />
        <!-- A file that cannot be read, a damaged or protected one, can still be downloaded. -->
        <div v-else class="flex size-full items-center justify-center p-6" v-on="besideCard">
          <DocumentUnavailable :file="attachment" raised>
            <Button as="a" :href="downloadHref" :download="fileName" class="mt-6">
              <IconDownload aria-hidden="true" />
              {{ t('conversation.document.downloadAction') }}
            </Button>
          </DocumentUnavailable>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
// Viewer actions are the shared 40px icon button with its 24px icon.
const HEADER_BUTTON_CLASS = cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'text-muted-foreground')

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconForward from '~icons/material-symbols/forward-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconReplyAll from '~icons/material-symbols/reply-all-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Button, buttonVariants } from '@shared-ui/components/ui/button'
import { cn } from '@shared-ui/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { downloadUrl } from '@shared-ui/utils/file'
import { useMessageNavigation } from '@main/composables/useMessageNavigation'
import { useConversationStore } from '@main/stores/conversation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useMessageActionsStore } from '@main/stores/messageActions'
import MessageReactionBar from '@main/features/conversation/message/MessageReactionBar.vue'
import ReactionEmojiPicker from '@main/features/conversation/message/ReactionEmojiPicker.vue'
import {
  agentReaction,
  messageCapabilities,
  messagePlainText
} from '@main/features/conversation/message/messageActions.js'
import { documentViewerKind } from '@main/features/conversation/message/attachment/documentKinds'
import { clickBeside } from './clickBeside'
import DocumentUnavailable from './DocumentUnavailable.vue'
import DocxDocument from './DocxDocument.vue'
import PdfDocument from './PdfDocument.vue'

const { t, locale } = useI18n()
const navigation = useMessageNavigation()
const conversationStore = useConversationStore()
const messageActions = useMessageActionsStore()
const viewer = useDocumentViewerStore()
const { current } = storeToRefs(viewer)

const rootEl = ref(null)
const reactOpen = ref(false)
const reactPicker = ref(false)

const attachment = computed(() => current.value?.attachment || {})
const message = computed(() => current.value?.message || null)
const fileName = computed(() => attachment.value.name || '')
const kind = computed(() => documentViewerKind(attachment.value))
// Set when the document could not be read; each opened document starts over.
const failed = ref(false)
watch(attachment, () => (failed.value = false))
const downloadHref = computed(() => downloadUrl(attachment.value.url))

// "02/12/2026 às 14:50", as WhatsApp dates the message.
const sentAt = computed(() => {
  const date = new Date(message.value?.created_at)
  if (Number.isNaN(date.getTime())) return ''
  return t('conversation.document.sentAt', {
    date: date.toLocaleDateString(locale.value, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  })
})

const caption = computed(() => (message.value ? messagePlainText(message.value).trim() : ''))

// Only the conversation the message is in can act on it.
const inOpenConversation = computed(
  () => !!current.value?.conversationUUID && current.value.conversationUUID === conversationStore.current?.uuid
)
const capabilities = computed(() => {
  // A document opened from a list of several conversations says what its message takes.
  if (current.value?.capabilities) return current.value.capabilities
  return message.value && inOpenConversation.value
    ? messageCapabilities(message.value, conversationStore.current)
    : { reply: false, react: false, forward: false }
})
const currentReaction = computed(() => agentReaction(message.value?.meta?.reactions))

let returnFocus = null

const close = () => {
  reactOpen.value = false
  viewer.close()
}

// A click beside the document closes the viewer. With the reactions open it only closes them, as Escape
// does. Open reactions close when the pointer goes down, before the click, but a press inside a Word
// file's frame is not seen here and leaves them open.
let reactWasOpen = false
const notePress = () => (reactWasOpen = reactOpen.value)
const onOutside = () => {
  const forReactions = reactOpen.value || reactWasOpen
  reactWasOpen = false
  if (forReactions) reactOpen.value = false
  else close()
}
const besideCard = clickBeside(onOutside)

const goToMessage = () => {
  const { conversationUUID } = current.value
  const uuid = message.value?.uuid
  close()
  navigation.goToMessage(conversationUUID, uuid)
}

const reply = () => {
  const { conversationUUID } = current.value
  const quoted = message.value
  close()
  navigation.replyTo(conversationUUID, quoted)
}

const react = (emoji) => {
  reactOpen.value = false
  if (!capabilities.value.react || !message.value) return
  messageActions.react(current.value.conversationUUID, message.value, emoji)
}

// The forward dialog opens over the thread, so the viewer closes first, as WhatsApp's does.
const forward = () => {
  if (!capabilities.value.forward || !message.value) return
  const { conversationUUID } = current.value
  const forwarded = message.value
  close()
  setTimeout(() => messageActions.startForward(conversationUUID, forwarded), 0)
}

// Capture phase, so the conversation's own shortcuts never see this Escape. An open reaction
// popover closes first.
const onKeydown = (event) => {
  if (event.key !== 'Escape' || reactOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

watch(
  () => !!current.value,
  async (open) => {
    if (open) {
      returnFocus = document.activeElement
      document.addEventListener('keydown', onKeydown, true)
      // The viewer itself takes the focus: on a button it would open that button's tooltip.
      await nextTick()
      rootEl.value?.focus()
    } else {
      document.removeEventListener('keydown', onKeydown, true)
      reactPicker.value = false
      if (returnFocus?.isConnected) returnFocus.focus()
      returnFocus = null
    }
  },
  { immediate: true }
)

// Another conversation's document has no place over this one.
watch(
  () => conversationStore.current?.uuid,
  (uuid) => {
    if (current.value && current.value.conversationUUID !== uuid) close()
  }
)

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  viewer.close()
})
</script>
