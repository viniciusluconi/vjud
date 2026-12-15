<template>
  <!-- Chat channels get the WhatsApp Web style composer, email and fullscreen keep the full editor. -->
  <div
    v-if="isChatLayout"
    class="flex flex-col"
    data-suggestion-anchor
    @keydown.escape.exact="cancelReplyOnEscape"
  >
    <!-- Kept mounted while hidden: the editor's move into its caption box needs the box in place. -->
    <MediaSendPreview
      v-show="mediaPreviewOpen"
      :open="mediaPreviewOpen"
      :items="mediaItems"
      :captionTarget="captionTargetId"
      :privateNote="messageType === 'private_note'"
      :sending="isSending || sendWhenUploaded"
      :accept="attachAccept"
      @send="handleSend"
      @remove="(item) => emit('removeMedia', item)"
      @discard="discardMedia"
      @addFiles="handleFilesDropped"
      @emojiSelect="handleEmojiSelect"
    >
      <template v-if="replyQuote" #quote>
        <ComposerReplyPreview :quote="replyQuote" class="mb-2" @cancel="cancelReply" />
      </template>
    </MediaSendPreview>

    <div
      v-if="messageType === 'private_note'"
      class="mb-1.5 flex items-center gap-1.5 px-3 text-xs font-medium text-muted-foreground"
    >
      <IconStickyNote2 class="size-3.5 shrink-0" />
      <span class="truncate">{{ $t('globals.terms.privateNote', 1) }}</span>
      <button
        v-if="canSendReply"
        type="button"
        class="ml-auto rounded-full p-1 hover:bg-background/60 hover:text-foreground max-md:p-2"
        :aria-label="$t('globals.terms.reply', 1)"
        @click="toggleMessageType"
      >
        <IconClose class="size-3.5" />
      </button>
    </div>

    <MacroActionsPreview
      v-if="conversationStore.getMacro(MACRO_CONTEXT.REPLY)?.actions?.length > 0"
      :actions="conversationStore.getMacro(MACRO_CONTEXT.REPLY).actions"
      :onRemove="(action) => conversationStore.removeMacroAction(action, MACRO_CONTEXT.REPLY)"
      class="mb-2"
    />

    <ReplyBoxMenuBar
      variant="chat"
      :pillClass="{ '!bg-private': messageType === 'private_note', 'ai-generating': isGenerating }"
      :isPrivateNote="messageType === 'private_note'"
      :canToggleMessageType="canSendReply && canSendPrivateNote"
      :isWhatsApp="isWhatsAppReply"
      :showWhatsAppTemplate="isWhatsAppReply"
      :handleFileUpload="handleFileUpload"
      :isSending="isSending"
      :enableSend="enableSend"
      :handleSend="handleSend"
      :isGenerating="isGenerating"
      :showGenerateReply="messageType !== 'private_note'"
      :canRecordVoice="voiceSupported"
      :isEmpty="composerEmpty"
      :sendVoice="sendVoice"
      @emojiSelect="handleEmojiSelect"
      @generateReply="$emit('generateReply')"
      @toggleMessageType="toggleMessageType"
      @toggleFullscreen="toggleFullscreen"
    >
      <template v-if="replyQuote && !mediaPreviewOpen" #header>
        <ComposerReplyPreview :quote="replyQuote" @cancel="cancelReply" />
      </template>
      <!-- With files staged, the same editor becomes the caption on WhatsApp's send screen. -->
      <Teleport defer :to="`#${captionTargetId}`" :disabled="!mediaPreviewOpen">
        <Editor
          ref="editorRef"
          class="chat-composer-editor"
          v-model:htmlContent="htmlContent"
          v-model:textContent="textContent"
          v-bind="editorProps"
          :placeholder="
            mediaPreviewOpen ? t('conversation.media.addCaption') : t('globals.terms.typeMessage')
          "
          v-on="editorListeners"
        />
      </Teleport>
    </ReplyBoxMenuBar>
  </div>

  <!-- Set fixed width only when not in fullscreen. -->
  <div
    v-else
    class="flex flex-col h-full"
    :class="{ 'max-h-[600px]': !isFullscreen }"
    data-suggestion-anchor
  >
    <!-- Message type toggle -->
    <div
      class="flex items-center justify-between"
      :class="{ 'mb-4': !isFullscreen, 'border-b border-border pb-4': isFullscreen }"
    >
      <Tabs v-model="messageType" class="rounded-lg">
        <TabsList>
          <TabsTrigger
            v-if="canSendReply"
            value="reply"
            class="max-md:py-2.5"
          >
            {{ $t('globals.terms.reply') }}
          </TabsTrigger>
          <TabsTrigger
            v-if="canSendPrivateNote"
            value="private_note"
            class="max-md:py-2.5"
          >
            {{ $t('globals.terms.privateNote') }}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div class="flex items-center">
        <Button
          v-if="!isFullscreen"
          type="button"
          size="icon-sm"
          class="text-muted-foreground max-md:size-11"
          variant="ghost"
          :aria-label="t('globals.terms.collapse')"
          @click="emit('minimize')"
        >
          <IconRemove class="translate-y-1" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          class="text-muted-foreground max-md:size-11"
          variant="ghost"
          :aria-label="isFullscreen ? t('globals.terms.collapse') : t('globals.terms.expand')"
          @click="toggleFullscreen"
        >
          <component :is="isFullscreen ? IconCloseFullscreen : IconOpenInFull" />
        </Button>
      </div>
    </div>

    <!-- To, CC, and BCC fields -->
    <div v-if="conversationStore.current.inbox_channel === 'email'">
      <div
        :class="['grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2 gap-y-3', isFullscreen ? 'border-b border-border p-4' : 'mb-3']"
        v-if="messageType === 'reply'"
      >
        <div v-if="conversationStore.currentFromOptions.length > 1" :class="RECIPIENT_ROW_CLASS">
          <label :for="`${recipientId}-from`" :class="RECIPIENT_LABEL_CLASS">{{ $t('globals.terms.from') }}</label>
          <div class="flex min-w-0 items-center gap-2">
            <Select v-model="sendFrom">
              <SelectTrigger :id="`${recipientId}-from`" :class="RECIPIENT_INPUT_CLASS"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="address in conversationStore.currentFromOptions" :key="address" :value="address">
                  {{ address }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div :class="RECIPIENT_ROW_CLASS">
          <label :for="`${recipientId}-to`" :class="RECIPIENT_LABEL_CLASS">{{ $t('globals.terms.to') }}</label>
          <div class="flex min-w-0 items-center gap-2">
            <Input
              :id="`${recipientId}-to`"
              type="text"
              :placeholder="t('replyBox.emailAddresess')"
              v-model="to"
              :class="RECIPIENT_INPUT_CLASS"
              @blur="validateEmails"
            />
            <Button
              v-if="!showCc"
              type="button"
              size="sm"
              variant="ghost"
              :class="RECIPIENT_TOGGLE_CLASS"
              @click="showRecipientField('cc')"
            >
              {{ $t('replyBox.cc') }}
            </Button>
            <Button
              v-if="!showBcc"
              type="button"
              size="sm"
              variant="ghost"
              :class="RECIPIENT_TOGGLE_CLASS"
              @click="showRecipientField('bcc')"
            >
              {{ $t('replyBox.bcc') }}
            </Button>
          </div>
        </div>
        <div v-if="showCc" :class="RECIPIENT_ROW_CLASS">
          <label :for="`${recipientId}-cc`" :class="RECIPIENT_LABEL_CLASS">{{ $t('replyBox.cc') }}</label>
          <div class="flex min-w-0 items-center gap-2">
            <Input
              ref="ccInputRef"
              :id="`${recipientId}-cc`"
              type="text"
              :placeholder="t('replyBox.emailAddresess')"
              v-model="cc"
              :class="RECIPIENT_INPUT_CLASS"
              @blur="validateEmails"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              :class="RECIPIENT_TOGGLE_CLASS"
              :aria-label="t('replyBox.removeCC')"
              @click="hideRecipientField('cc')"
            >
              <IconClose />
            </Button>
          </div>
        </div>
        <div v-if="showBcc" :class="RECIPIENT_ROW_CLASS">
          <label :for="`${recipientId}-bcc`" :class="RECIPIENT_LABEL_CLASS">{{ $t('replyBox.bcc') }}</label>
          <div class="flex min-w-0 items-center gap-2">
            <Input
              ref="bccInputRef"
              :id="`${recipientId}-bcc`"
              type="text"
              :placeholder="t('replyBox.emailAddresess')"
              v-model="bcc"
              :class="RECIPIENT_INPUT_CLASS"
              @blur="validateEmails"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              :class="RECIPIENT_TOGGLE_CLASS"
              :aria-label="t('replyBox.removeBCC')"
              @click="hideRecipientField('bcc')"
            >
              <IconClose />
            </Button>
          </div>
        </div>
      </div>

      <!-- email errors -->
      <div
        v-if="emailErrors.length > 0"
        class="mb-3 rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-destructive"
      >
        <p v-for="error in emailErrors" :key="error" class="text-sm">{{ error }}</p>
      </div>
    </div>

    <!-- Main tiptap editor -->
    <div class="flex-grow flex flex-col overflow-hidden">
      <Editor
        ref="editorRef"
        v-model:htmlContent="htmlContent"
        v-model:textContent="textContent"
        v-bind="editorProps"
        :placeholder="isCramped ? t('globals.terms.typeMessage') : t('editor.hint.full')"
        v-on="editorListeners"
      />
    </div>

    <!-- Macro preview -->
    <MacroActionsPreview
      v-if="conversationStore.getMacro(MACRO_CONTEXT.REPLY)?.actions?.length > 0"
      :actions="conversationStore.getMacro(MACRO_CONTEXT.REPLY).actions"
      :onRemove="(action) => conversationStore.removeMacroAction(action, MACRO_CONTEXT.REPLY)"
      class="mt-2"
    />

    <!-- Attachments preview -->
    <ReplyBoxAttachmentPreview
      :attachments="uploadedFiles"
      :uploadingFiles="uploadingFiles"
      :onDelete="handleOnFileDelete"
      v-if="uploadedFiles.length > 0 || uploadingFiles.length > 0"
      class="mt-2"
    />

    <!-- Editor menu bar with send button -->
    <ReplyBoxMenuBar
      class="mt-2"
      :isFullscreen="isFullscreen"
      :isWhatsApp="isWhatsAppReply"
      :showWhatsAppTemplate="isWhatsAppReply"
      :handleFileUpload="handleFileUpload"
      :isSending="isSending"
      :enableSend="enableSend"
      :handleSend="handleSend"
      :isGenerating="isGenerating"
      :showGenerateReply="messageType !== 'private_note'"
      @emojiSelect="handleEmojiSelect"
      @generateReply="$emit('generateReply')"
    />
  </div>
</template>

<script setup>
const RECIPIENT_ROW_CLASS = 'col-span-2 grid grid-cols-subgrid items-center gap-x-2'
const RECIPIENT_LABEL_CLASS = 'whitespace-nowrap text-right text-sm text-muted-foreground'
const RECIPIENT_INPUT_CLASS =
  'min-w-0 flex-1 border-input bg-card px-2 py-2 text-sm shadow-none focus-visible:ring-1 focus-visible:ring-ring'
const RECIPIENT_TOGGLE_CLASS = 'shrink-0 px-2 text-muted-foreground'

import { ref, computed, nextTick, watch, useId } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { MACRO_CONTEXT } from '@main/constants/conversation'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconCloseFullscreen from '~icons/material-symbols/close-fullscreen-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import IconRemove from '~icons/material-symbols/remove-outline-rounded'
import IconStickyNote2 from '~icons/material-symbols/sticky-note-2-outline-rounded'
import Editor from '@main/components/editor/ConversationEditor.vue'
import { hasInlineImage, hasPendingInlineUpload } from '@main/composables/useInlineImageUpload'
import { useConversationStore } from '@main/stores/conversation'
import { WHATSAPP_CHANNEL } from '@main/features/conversation/whatsappTemplate'
import { useIsComposerCramped } from '@main/composables/useIsComposerCramped'
import { Input } from '@shared-ui/components/ui/input'
import { Button } from '@shared-ui/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared-ui/components/ui/select'
import { useEmitter } from '@main/composables/useEmitter'
import ReplyBoxAttachmentPreview from '@/features/conversation/message/attachment/ReplyBoxAttachmentPreview.vue'
import MacroActionsPreview from '@/features/conversation/MacroActionsPreview.vue'
import ReplyBoxMenuBar from '@/features/conversation/ReplyBoxMenuBar.vue'
import ComposerReplyPreview from '@/features/conversation/ComposerReplyPreview.vue'
import MediaSendPreview from '@/features/conversation/MediaSendPreview.vue'
import { WHATSAPP_MEDIA_ACCEPT } from '@/features/conversation/whatsappMedia'
import { canRecordVoice } from '@/features/conversation/voice/useVoiceRecorder'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useI18n } from 'vue-i18n'
import { validateEmail } from '@shared-ui/utils/string'
import { useMacroStore } from '@main/stores/macro'
import { createQuickReplySource } from '@main/features/conversation/quickReplies'
import { closedSuggestionList } from '@main/components/editor/suggestionRenderer'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import {
  createLatestConversationSuggestionFetcher,
  getConversationSuggestions as fetchConversationSuggestions
} from '@main/components/editor/conversationReference'

const MENTION_LIMIT = 10
const MENTION_DEBOUNCE_MS = 250

const messageType = defineModel('messageType', { default: 'reply' })
const to = defineModel('to', { default: '' })
const cc = defineModel('cc', { default: '' })
const bcc = defineModel('bcc', { default: '' })
const sendFrom = defineModel('sendFrom', { default: '' })
const showCc = defineModel('showCc', { default: false })
const showBcc = defineModel('showBcc', { default: false })
const emailErrors = defineModel('emailErrors', { default: () => [] })
const htmlContent = defineModel('htmlContent', { default: '' })
const textContent = defineModel('textContent', { default: '' })
const mentions = defineModel('mentions', { default: () => [] })
const macroStore = useMacroStore()

// Get suggestions for the mention dropdown
const fetchSuggestions = async (query) => {
  // Mentions run their own query so typing here never disturbs the shared agent and team pickers.
  const [agentsResponse, teamsResponse] = await Promise.all([
    api.getUsersCompact({ q: query, page_size: MENTION_LIMIT, type: 'agent', enabled: true }),
    api.getTeamsCompact({ q: query, page_size: MENTION_LIMIT })
  ])

  const users = (agentsResponse?.data?.data || [])
    .map((u) => ({
      id: u.id,
      type: 'agent',
      label: `${u.first_name} ${u.last_name}`.trim(),
      avatar_url: u.avatar_url
    }))

  const teams = (teamsResponse?.data?.data || []).map((t) => ({
    id: t.id,
    type: 'team',
    label: t.name,
    emoji: t.emoji
  }))

  return [...users, ...teams].slice(0, MENTION_LIMIT)
}

const debouncedFetchSuggestions = useDebounceFn(fetchSuggestions, MENTION_DEBOUNCE_MS)

const getSuggestions = async (query) => {
  if (messageType.value !== 'private_note') return []
  return (await debouncedFetchSuggestions(query)) || []
}

const debouncedFetchConversationSuggestions = useDebounceFn(fetchConversationSuggestions, MENTION_DEBOUNCE_MS)
const fetchLatestConversationSuggestions = createLatestConversationSuggestionFetcher(
  debouncedFetchConversationSuggestions
)

const getConversationSuggestions = async (query) => {
  if (messageType.value !== 'private_note') return []
  const messageTypeAtRequest = messageType.value
  const suggestions = (await fetchLatestConversationSuggestions(query)) || []
  return messageType.value === messageTypeAtRequest ? suggestions : []
}

// "/" in the composer lists the macros that carry a message, narrowed by the shortcut typed after it.
const findQuickReplies = createQuickReplySource(macroStore.searchQuickReplies)

const getQuickReplies = async (query) => {
  try {
    return await findQuickReplies(query, macroStore.currentView)
  } catch {
    return []
  }
}

const getQuickReplyContent = async (reply) => {
  try {
    return await macroStore.fetchMacroContent(reply.id)
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
    return ''
  }
}

// A picked reply counts as an applied macro, so its actions run and its use is counted when the reply goes.
// One without actions leaves a macro the agent already applied in place. The message is in the editor already.
const stageQuickReply = (reply) => {
  if (conversationStore.getMacro(MACRO_CONTEXT.REPLY)?.id && !reply.actions?.length) return
  conversationStore.setMacro(
    { ...JSON.parse(JSON.stringify(reply)), message_content: '' },
    MACRO_CONTEXT.REPLY
  )
}

// Handle mentions changed from editor
const handleMentionsChanged = (newMentions) => {
  mentions.value = newMentions
}

const toggleMessageType = () => {
  if (props.isGenerating || !props.canSendReply || !props.canSendPrivateNote) return
  messageType.value = messageType.value === 'private_note' ? 'reply' : 'private_note'
}

// The message the agent is answering, quoted above the input until sent or cancelled.
const messageActions = useMessageActionsStore()
const replyQuote = computed(() => messageActions.getReplyTo(conversationStore.current?.uuid))
const cancelReply = () => {
  messageActions.cancelReply(conversationStore.current?.uuid)
  focus()
}
// Escape drops the quote, as in WhatsApp, unless it only closed a suggestion list.
const cancelReplyOnEscape = (event) => {
  if (!replyQuote.value || closedSuggestionList(event)) return
  event.preventDefault()
  cancelReply()
}

const props = defineProps({
  isFullscreen: {
    type: Boolean,
    default: false
  },
  isSending: {
    type: Boolean,
    required: true
  },
  uploadingFiles: {
    type: Array,
    required: true
  },
  uploadedFiles: {
    type: Array,
    required: false,
    default: () => []
  },
  // The staged files as the send screen lists them, uploaded or still uploading.
  mediaItems: {
    type: Array,
    default: () => []
  },
  isDraftLoading: {
    type: Boolean,
    required: false,
    default: false
  },
  isGenerating: {
    type: Boolean,
    default: false
  },
  canSendReply: {
    type: Boolean,
    required: true
  },
  canSendPrivateNote: {
    type: Boolean,
    required: true
  },
  // Uploads and sends a recorded voice message; resolves to false when it could not.
  sendVoice: {
    type: Function,
    default: undefined
  }
})

const emit = defineEmits([
  'toggleFullscreen',
  'minimize',
  'send',
  'fileUpload',
  'inlineImageUpload',
  'fileDelete',
  'filesDropped',
  'removeMedia',
  'discardMedia',
  'aiGenerationChange',
  'generateReply'
])

const conversationStore = useConversationStore()
const isWhatsAppReply = computed(
  () =>
    conversationStore.current?.inbox_channel === WHATSAPP_CHANNEL &&
    messageType.value !== 'private_note'
)
const isChatLayout = computed(
  () => !props.isFullscreen && conversationStore.current?.inbox_channel !== 'email'
)
const isCramped = useIsComposerCramped()
const emitter = useEmitter()
const { t } = useI18n()
const recipientId = useId()

// WhatsApp's send screen opens over the conversation while files are staged, and steps aside
// while the message goes out.
const mediaPreviewOpen = computed(
  () => isChatLayout.value && props.mediaItems.length > 0 && !props.isSending
)
const captionTargetId = `media-caption-${useId().replace(/[^\w-]/g, '')}`
const attachAccept = computed(() => (isWhatsAppReply.value ? WHATSAPP_MEDIA_ACCEPT : undefined))

// Sent before its files finish uploading, the message waits for them, as WhatsApp never makes
// the agent wait to press send.
const sendWhenUploaded = ref(false)
watch(
  () => props.uploadingFiles.length,
  (count) => {
    if (count > 0 || !sendWhenUploaded.value) return
    sendWhenUploaded.value = false
    // Nothing left to send when every waiting file was taken back or failed.
    if (props.uploadedFiles.length > 0) handleSend()
  }
)
watch(
  () => [props.mediaItems.length, conversationStore.current?.uuid],
  ([count], [, previousUUID] = []) => {
    if (count === 0 || conversationStore.current?.uuid !== previousUUID) sendWhenUploaded.value = false
  }
)

const discardMedia = () => {
  sendWhenUploaded.value = false
  emit('discardMedia')
}

// The caption takes the focus when the send screen opens, the bar gets it back when it closes.
watch(mediaPreviewOpen, async () => {
  await nextTick()
  if (!props.isDraftLoading) editorRef.value?.focus()
})
const insertContent = ref(null)
const editorRef = ref(null)
const ccInputRef = ref(null)
const bccInputRef = ref(null)

const showRecipientField = async (field) => {
  if (field === 'cc') showCc.value = true
  else showBcc.value = true
  await nextTick()
  const input = field === 'cc' ? ccInputRef.value : bccInputRef.value
  input?.$el?.focus()
}

// A hidden field must stay empty, its address would still be sent otherwise.
const hideRecipientField = async (field) => {
  if (field === 'cc') {
    showCc.value = false
    cc.value = ''
  } else {
    showBcc.value = false
    bcc.value = ''
  }
  await nextTick()
  validateEmails()
}

// Both layouts render the same editor, only its placeholder and position differ.
const editorProps = computed(() => ({
  messageType: messageType.value,
  insertContent: insertContent.value,
  autoFocus: false,
  disabled: props.isDraftLoading,
  enableMentions: messageType.value === 'private_note',
  enableConversationReferences: messageType.value === 'private_note',
  enableInlineImages: conversationStore.current.inbox_channel === 'email',
  whatsappFormatting: isWhatsAppReply.value,
  enableQuickReplies: true,
  getSuggestions,
  getConversationSuggestions,
  getQuickReplies,
  getQuickReplyContent
}))

const editorListeners = {
  aiGenerationChange: (value) => emit('aiGenerationChange', value),
  send: () => handleSend(),
  mentionsChanged: (value) => handleMentionsChanged(value),
  filesDropped: (files) => handleFilesDropped(files),
  toggleMessageType: () => toggleMessageType(),
  quickReplyPicked: (reply) => stageQuickReply(reply)
}

const toggleFullscreen = () => {
  emit('toggleFullscreen')
}

// The browser's microphone does not come and go while the page is open.
const voiceSupported = canRecordVoice()
// Nothing typed, attached or queued: WhatsApp then offers the microphone in place of send.
const composerEmpty = computed(
  () =>
    !textContent.value.trim() &&
    !hasInlineImage(htmlContent.value) &&
    props.uploadedFiles.length === 0 &&
    props.uploadingFiles.length === 0 &&
    !(conversationStore.getMacro('reply')?.actions?.length > 0)
)

const enableSend = computed(() => {
  const html = htmlContent.value
  return (
    !hasPendingInlineUpload(html) &&
    (textContent.value.trim().length > 0 ||
      hasInlineImage(html) ||
      conversationStore.getMacro('reply')?.actions?.length > 0 ||
      props.uploadedFiles.length > 0) &&
    emailErrors.value.length === 0 &&
    !props.uploadingFiles.length &&
    !props.isDraftLoading
  )
})

/**
 * Validates email addresses in To, CC, and BCC fields.
 * Populates `emailErrors` with invalid emails grouped by field.
 */
const validateEmails = async () => {
  emailErrors.value = []
  await nextTick()

  const fields = ['to', 'cc', 'bcc']
  const values = { to: to.value, cc: cc.value, bcc: bcc.value }

  fields.forEach((field) => {
    const invalid = values[field]
      .split(',')
      .map((e) => e.trim())
      .filter((e) => e && !validateEmail(e))

    if (invalid.length)
      emailErrors.value.push(`${t('replyBox.invalidEmailsIn')} '${field}': ${invalid.join(', ')}`)
  })
}

const validateBeforeSend = async () => {
  await validateEmails()
  if (emailErrors.value.length > 0) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: t('globals.messages.correctEmailErrors')
    })
    return false
  }
  return true
}

/**
 * Send the reply or private note
 */
const handleSend = async () => {
  if (isChatLayout.value && props.uploadingFiles.length > 0) {
    sendWhenUploaded.value = true
    return
  }
  if (!(await validateBeforeSend())) return
  emit('send')
}


const handleFileUpload = (event) => {
  emit('fileUpload', event)
}

const handleFilesDropped = (files) => {
  emit('filesDropped', files)
}

const handleOnFileDelete = (uuid) => {
  emit('fileDelete', uuid)
}

const handleEmojiSelect = (emoji) => {
  insertContent.value = undefined
  // Force reactivity so the user can select the same emoji multiple times
  nextTick(() => (insertContent.value = emoji))
}

// Watch and update macro view based on message type this filters our macros.
watch(
  messageType,
  (newType) => {
    if (newType === 'reply') {
      macroStore.setCurrentView('replying')
    } else if (newType === 'private_note') {
      macroStore.setCurrentView('adding_private_note')
    }
  },
  { immediate: true }
)

watch(
  [messageType, () => props.isDraftLoading, () => conversationStore.current?.uuid],
  async () => {
    await nextTick()
    if (props.isDraftLoading || document.activeElement?.matches('input, textarea')) return
    editorRef.value?.focus()
  },
  { immediate: true, flush: 'post' }
)

// Expose focus method for parent components
const focus = () => {
  editorRef.value?.focus()
}
defineExpose({ focus })
</script>
