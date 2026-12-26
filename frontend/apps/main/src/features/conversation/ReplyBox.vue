<template>
  <AlertDialog
    :open="!!pendingToolApproval && pendingToolConversationUUID === currentConversationUUID"
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('ai.toolApprovalTitle') }}</AlertDialogTitle>
        <AlertDialogDescription as="div">
          <ToolApprovalDetails v-if="pendingToolApproval" :approval="pendingToolApproval" />
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          type="button"
          variant="outline"
          :disabled="isGenerating"
          @click="resolveGenerateToolApproval(false)"
        >
          {{ $t('globals.messages.reject') }}
        </Button>
        <Button type="button" :disabled="isGenerating" @click="resolveGenerateToolApproval(true)">
          {{ $t('globals.messages.approveAndRun') }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>

  <SendQuestions ref="sendQuestions" :contact-email="conversationStore.current?.contact?.email" />

  <div class="text-foreground">
    <!-- Fullscreen editor -->
    <Dialog :open="isEditorFullscreen" @update:open="isEditorFullscreen = false">
      <DialogContent
        class="bg-card text-card-foreground p-4 flex flex-col overflow-hidden"
        :class="[
          isCramped
            ? 'left-0 top-0 h-[var(--visual-viewport-height,100dvh)] max-h-none w-full max-w-none rounded-none [translate:none]'
            : 'h-[70%] max-h-[75%] max-w-[60%]',
          { '!bg-private': messageType === 'private_note', 'ai-generating': isGenerating }
        ]"
        @escapeKeyDown="isEditorFullscreen = false"
        :hide-close-button="true"
      >
        <ReplyBoxContent
          v-if="isEditorFullscreen"
          ref="fullscreenContentRef"
          :isFullscreen="true"
          :isDraftLoading="isDraftLoading"
          :uploadingFiles="uploadingFiles"
          :uploadedFiles="mediaFiles"
          :mediaItems="mediaItems"
          v-model:htmlContent="htmlContent"
          v-model:textContent="textContent"
          v-model:to="to"
          v-model:cc="cc"
          v-model:bcc="bcc"
          :sendFrom="sendFrom"
          @update:sendFrom="pickSender"
          v-model:emailErrors="emailErrors"
          v-model:messageType="messageType"
          v-model:showCc="showCc"
          v-model:showBcc="showBcc"
          @toggleFullscreen="isEditorFullscreen = !isEditorFullscreen"
          :sendVoice="sendVoiceNote"
          @send="processSend"
          @fileUpload="handleFileUpload"
          @fileDelete="handleFileDelete"
          @filesDropped="uploadFiles"
          @removeMedia="removeMedia"
          @discardMedia="discardMedia"
          @aiGenerationChange="isGenerating = $event"
          :isGenerating="isGenerating"
          :canSendReply="canSendReply"
          :canSendPrivateNote="canSendPrivateNote"
          @generateReply="handleGenerateReply"
          class="h-full flex-grow"
        />
      </DialogContent>
    </Dialog>

    <div v-if="isCollapsed && !isEditorFullscreen" class="p-2">
      <Button
        type="button"
        variant="field"
        class="chat-composer h-11 w-full min-w-0 justify-start rounded-full border-0"
        :class="{ '!bg-private': messageType === 'private_note', 'ai-generating': isGenerating }"
        @click="expandComposer"
      >
        <IconEdit class="shrink-0 text-muted-foreground" />
        <span v-if="draftPreview" class="truncate">{{ draftPreview }}</span>
        <span v-else class="truncate text-muted-foreground">
          {{
            messageType === 'private_note'
              ? $t('globals.terms.privateNote')
              : $t('globals.terms.reply')
          }}
        </span>
        <span
          v-if="attachmentCount"
          class="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
        >
          <IconAttachFile />
          {{ attachmentCount }}
        </span>
      </Button>
    </div>

    <!-- Main Editor non-fullscreen -->
    <div
      v-if="!isCollapsed && !isEditorFullscreen"
      class="flex flex-col"
      :class="
        isChatLayout
          ? 'px-2 pb-2 pt-1 md:px-3 md:pb-3 md:pt-1.5'
          : [
              'chat-composer relative m-2 rounded-2xl p-2 md:m-3 md:mt-1.5',
              { '!bg-private': messageType === 'private_note', 'ai-generating': isGenerating }
            ]
      "
    >
      <ReplyBoxContent
        ref="replyBoxContentRef"
        :isFullscreen="false"
        :isDraftLoading="isDraftLoading"
        :uploadingFiles="uploadingFiles"
        :uploadedFiles="mediaFiles"
        :mediaItems="mediaItems"
        v-model:htmlContent="htmlContent"
        v-model:textContent="textContent"
        v-model:to="to"
        v-model:cc="cc"
        v-model:bcc="bcc"
        :sendFrom="sendFrom"
        @update:sendFrom="pickSender"
        v-model:emailErrors="emailErrors"
        v-model:messageType="messageType"
        v-model:showCc="showCc"
        v-model:showBcc="showBcc"
        @toggleFullscreen="isEditorFullscreen = !isEditorFullscreen"
        @minimize="toggleMinimize"
        :sendVoice="sendVoiceNote"
        @send="processSend"
        @fileUpload="handleFileUpload"
        @fileDelete="handleFileDelete"
        @filesDropped="uploadFiles"
        @removeMedia="removeMedia"
        @discardMedia="discardMedia"
        @aiGenerationChange="isGenerating = $event"
        :isGenerating="isGenerating"
        :canSendReply="canSendReply"
        :canSendPrivateNote="canSendPrivateNote"
        @generateReply="handleGenerateReply"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, reactive, shallowReactive } from 'vue'
import { useStorage } from '@vueuse/core'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { getTextFromHTML } from '@shared-ui/utils/string'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { MACRO_CONTEXT } from '@main/constants/conversation'
import { WHATSAPP_CHANNEL } from '@main/features/conversation/whatsappTemplate'
import { whatsAppMaxFileMB } from '@main/features/conversation/whatsappMedia'
import { useUserStore } from '@main/stores/user'
import { draftOf, returnToDraft, useDraftManager } from '@main/composables/useDraftManager'
import api from '@main/api'
import { useI18n } from 'vue-i18n'
import { useConversationStore } from '@main/stores/conversation'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useInboxStore } from '@main/stores/inbox'
import { useOutboxStore } from '@main/stores/outbox'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Dialog, DialogContent } from '@shared-ui/components/ui/dialog'
import { Button } from '@shared-ui/components/ui/button'
import ToolApprovalDetails from '@/features/conversation/ToolApprovalDetails.vue'
import IconAttachFile from '~icons/material-symbols/attach-file-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-outline-rounded'
import { useVisualViewportHeight } from '@main/composables/useVisualViewportHeight'
import { useIsComposerCramped } from '@main/composables/useIsComposerCramped'
import { useEmitter } from '@main/composables/useEmitter'
import { useFileUpload } from '@main/composables/useFileUpload'
import { hasInlineImage, hasPendingInlineUpload } from '@main/composables/useInlineImageUpload'
import ReplyBoxContent from '@/features/conversation/ReplyBoxContent.vue'
import SendQuestions from '@/features/conversation/SendQuestions.vue'
import { buildMediaItems } from '@/features/conversation/mediaItems'
import { permissions as perms } from '@main/constants/permissions.js'

const { t } = useI18n()
const conversationStore = useConversationStore()
const messageActions = useMessageActionsStore()
const inboxStore = useInboxStore()
const outbox = useOutboxStore()
const emitter = useEmitter()
const userStore = useUserStore()
const isCramped = useIsComposerCramped()
useVisualViewportHeight()

const canSendReply = computed(() => userStore.can(perms.MESSAGES_WRITE))
const canSendPrivateNote = computed(() => userStore.can(perms.MESSAGES_WRITE_PRIVATE))
const defaultMessageType = computed(() => (canSendReply.value ? 'reply' : 'private_note'))
const isAllowedMessageType = (type) =>
  (type === 'reply' && canSendReply.value) || (type === 'private_note' && canSendPrivateNote.value)
const resolveAllowedDraftType = (uuid) => {
  const type = conversationStore.resolveDraftType(uuid)
  return isAllowedMessageType(type) ? type : defaultMessageType.value
}

// The picked file behind each upload, so the send screen shows it from the computer, not the server.
const localFiles = shallowReactive(new Map())

// Setup file upload composable
const {
  uploadingFiles,
  handleFileUpload: _handleFileUpload,
  handleFileDelete,
  uploadFiles: _uploadFiles,
  cancelUpload,
  cancelUploads,
  takeUploads,
  mediaFiles,
  clearMediaFiles,
  setMediaFiles
} = useFileUpload({
  linkedModel: 'messages',
  onFileUploadSuccess: (uploaded, file) => localFiles.set(uploaded.uuid, file)
})

// A picked file is let go once its upload leaves the message: sent, removed or discarded.
watch(
  () => mediaFiles.value.map((file) => file.uuid),
  (uuids) => {
    for (const uuid of localFiles.keys()) if (!uuids.includes(uuid)) localFiles.delete(uuid)
  }
)

// The files staged for the next message, as WhatsApp's send screen lists them.
const mediaItems = computed(() =>
  buildMediaItems({ uploaded: mediaFiles.value, uploading: uploadingFiles.value, localFiles })
)

// One file taken out of the send screen: an upload is deleted, a file still uploading is let go.
const removeMedia = (item) => {
  if (item.record) {
    handleFileDelete(item.record.uuid)
    localFiles.delete(item.record.uuid)
  } else if (item.file) {
    cancelUpload(item.file)
  }
}

// Discarding the send screen takes every staged file back; the caption stays as the draft.
const discardMedia = () => {
  cancelUploads()
  clearMediaFiles()
  localFiles.clear()
}

function validateWhatsAppFiles(files) {
  if (messageType.value === 'private_note') return files
  if (conversationStore.current?.inbox_channel !== WHATSAPP_CHANNEL) return files
  const valid = []
  for (const file of files) {
    const maxMB = whatsAppMaxFileMB(file.type)
    if (file.size > maxMB * 1024 * 1024) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: t('conversation.whatsapp.fileSizeExceeded', {
          name: file.name,
          size: Math.floor(maxMB)
        })
      })
    } else {
      valid.push(file)
    }
  }
  return valid
}

const handleFileUpload = (event) => {
  const files = validateWhatsAppFiles(Array.from(event.target.files))
  if (files.length) _handleFileUpload({ target: { files } })
}

const uploadFiles = (files) => {
  const valid = validateWhatsAppFiles(Array.from(files))
  if (valid.length) _uploadFiles(valid)
}

const messageType = defineModel('messageType', { default: 'reply' })
const currentConversationUUID = computed(() => conversationStore.current?.uuid || null)
watch(
  currentConversationUUID,
  async (uuid, prevUuid) => {
    if (prevUuid) conversationStore.setSelectedDraftType(prevUuid, messageType.value)
    if (!uuid) {
      messageType.value = defaultMessageType.value
      return
    }
    const initialType = resolveAllowedDraftType(uuid)
    messageType.value = initialType
    // Prefetch may still be in flight on first load; re-resolve once drafts land.
    await conversationStore.draftsReady
    if (uuid !== currentConversationUUID.value || messageType.value !== initialType) return
    messageType.value = resolveAllowedDraftType(uuid)
  },
  { immediate: true }
)

// Setup draft management composable, keyed per conversation and message type.
const {
  htmlContent,
  textContent,
  isLoading: isDraftLoading,
  takeDraft,
  draftOpened
} = useDraftManager(currentConversationUUID, messageType, { mediaFiles, setMediaFiles })

// Rest of existing state
const isEditorFullscreen = ref(false)
const isMinimized = useStorage('replyBoxMinimized', false)
const isGenerating = ref(false)
const sendFrom = ref('')
const senderPickedFor = ref(null)

const emailErrors = ref([])
const recipients = reactive({ to: '', cc: '', bcc: '' })
const shownRecipients = reactive({ cc: false, bcc: false })
const touchedRecipients = new Set()
// A recipient field, or whether it shows, as the agent changes it.
const recipientModel = (state, name) =>
  computed({
    get: () => state[name],
    set: (value) => {
      touchedRecipients.add(name)
      state[name] = value
    }
  })
const to = recipientModel(recipients, 'to')
const cc = recipientModel(recipients, 'cc')
const bcc = recipientModel(recipients, 'bcc')
const showCc = recipientModel(shownRecipients, 'cc')
const showBcc = recipientModel(shownRecipients, 'bcc')

const suggestRecipients = ({ replacing = false } = {}) => {
  if (replacing) {
    touchedRecipients.clear()
    emailErrors.value = []
  }
  const suggested = {
    to: conversationStore.currentTo,
    cc: conversationStore.currentCC,
    bcc: conversationStore.currentBCC
  }
  for (const [name, addresses] of Object.entries(suggested)) {
    if (touchedRecipients.has(name)) continue
    recipients[name] = addresses?.join(', ') || ''
    if (name in shownRecipients) shownRecipients[name] = recipients[name].length > 0
  }
}

const returnedRecipients = new Map()
const restoreRecipients = (typed) => {
  to.value = typed.to
  cc.value = typed.cc
  bcc.value = typed.bcc
  showCc.value = typed.cc.length > 0
  showBcc.value = typed.bcc.length > 0
}

const replyBoxContentRef = ref(null)
const fullscreenContentRef = ref(null)
const activeContentRef = () =>
  isEditorFullscreen.value ? fullscreenContentRef.value : replyBoxContentRef.value
const pendingToolApproval = ref(null)
const pendingToolConversationUUID = ref('')

watch(currentConversationUUID, (uuid) => {
  if (pendingToolApproval.value && pendingToolConversationUUID.value !== uuid) {
    pendingToolApproval.value = null
    pendingToolConversationUUID.value = ''
  }
})

// A file still uploading when the agent moves on lands in the draft it was picked for.
let picksFor = null
const landUploads = async () => {
  const taken = takeUploads()
  if (!picksFor) return
  const { uuid, type } = picksFor
  for (const { uploaded } of taken) {
    const record = await uploaded
    if (record) returnToDraft(uuid, type, draftOf({ files: [record] }), { after: true })
  }
}
watch(
  [currentConversationUUID, messageType],
  ([uuid, type]) => {
    landUploads()
    picksFor = uuid ? { uuid, type } : null
  },
  { immediate: true }
)
onBeforeUnmount(landUploads)

const runAiGeneration = async (requestFn) => {
  if (isGenerating.value || pendingToolApproval.value) return
  const uuid = currentConversationUUID.value
  if (!uuid) return
  isGenerating.value = true
  try {
    const resp = await requestFn(uuid)
    if (uuid !== currentConversationUUID.value) return
    const result = resp.data.data
    if (result.status === 'approval_required') {
      pendingToolApproval.value = result.approval
      pendingToolConversationUUID.value = uuid
      return
    }
    htmlContent.value = result.content || ''
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isGenerating.value = false
  }
}

const handleGenerateReply = () =>
  runAiGeneration((uuid) =>
    api.aiGenerateReply({ conversation_uuid: uuid, instruction: textContent.value })
  )

const resolveGenerateToolApproval = async (approved) => {
  const approval = pendingToolApproval.value
  const uuid = pendingToolConversationUUID.value
  if (!approval || isGenerating.value) return
  isGenerating.value = true
  try {
    const resp = approved
      ? await api.approveAIToolRun(approval.run_id)
      : await api.declineAIToolRun(approval.run_id)
    const result = resp.data.data
    if (uuid !== currentConversationUUID.value) return
    if (result.status === 'approval_required') {
      pendingToolApproval.value = result.approval
      pendingToolConversationUUID.value = uuid
      return
    }
    pendingToolApproval.value = null
    pendingToolConversationUUID.value = ''
    htmlContent.value = result.content || ''
  } catch (error) {
    if ([403, 404, 409].includes(error?.response?.status)) {
      pendingToolApproval.value = null
      pendingToolConversationUUID.value = ''
    }
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isGenerating.value = false
  }
}

// Copilot's "Insert into reply" replaces the draft with its answer (already HTML from the panel),
// forcing reply mode so a private note in progress does not silently receive customer-facing text.
const handleCopilotInsertReply = async (html) => {
  if (!html || !canSendReply.value) return
  const uuid = currentConversationUUID.value
  if (messageType.value === 'private_note') {
    messageType.value = 'reply'
    // The note is saved and the reply's draft opens before the answer takes its place.
    await draftOpened()
    if (currentConversationUUID.value !== uuid || messageType.value !== 'reply') return
  }
  isMinimized.value = false
  htmlContent.value = html
}

const setMessageTypeFromPalette = (type) => {
  if (isGenerating.value || !isAllowedMessageType(type)) return
  messageType.value = type
}

const focusFromPalette = () => {
  // The cramped layout renders no editor until the fullscreen dialog opens.
  if (isCollapsed.value && isCramped.value && !isEditorFullscreen.value) {
    isEditorFullscreen.value = true
    nextTick(() => fullscreenContentRef.value?.focus())
    return
  }
  if (isCollapsed.value) {
    isMinimized.value = false
    nextTick(() => replyBoxContentRef.value?.focus())
    return
  }
  activeContentRef()?.focus()
}

const toggleMinimize = () => {
  // Unmounting the editor mid AI rewrite drops the result and leaves isGenerating stuck.
  if (isChatLayout.value || isCramped.value || isEditorFullscreen.value || isGenerating.value) return
  isMinimized.value = !isMinimized.value
  if (!isMinimized.value) nextTick(() => replyBoxContentRef.value?.focus())
}

// Files dropped on the conversation join the next message, in a composer opened to show them.
const addDroppedFiles = (files) => {
  if (isCollapsed.value) expandComposer()
  uploadFiles(files)
}

onMounted(() => {
  emitter.on(EMITTER_EVENTS.REPLY_BOX_ADD_FILES, addDroppedFiles)
  emitter.on(EMITTER_EVENTS.COPILOT_INSERT_REPLY, handleCopilotInsertReply)
  emitter.on(EMITTER_EVENTS.REPLY_BOX_SET_TYPE, setMessageTypeFromPalette)
  emitter.on(EMITTER_EVENTS.REPLY_BOX_FOCUS, focusFromPalette)
  emitter.on(EMITTER_EVENTS.REPLY_BOX_TOGGLE_MINIMIZE, toggleMinimize)
})

onUnmounted(() => {
  emitter.off(EMITTER_EVENTS.REPLY_BOX_ADD_FILES, addDroppedFiles)
  emitter.off(EMITTER_EVENTS.COPILOT_INSERT_REPLY, handleCopilotInsertReply)
  emitter.off(EMITTER_EVENTS.REPLY_BOX_SET_TYPE, setMessageTypeFromPalette)
  emitter.off(EMITTER_EVENTS.REPLY_BOX_FOCUS, focusFromPalette)
  emitter.off(EMITTER_EVENTS.REPLY_BOX_TOGGLE_MINIMIZE, toggleMinimize)
})

/**
 * Returns true if the editor has text content.
 */
const hasTextContent = computed(() => {
  return textContent.value.trim().length > 0
})

// textContent stays empty while the composer is collapsed, no editor is mounted to fill it.
const draftPreview = computed(() => textContent.value.trim() || getTextFromHTML(htmlContent.value))

// Chat channels use the WhatsApp Web style bar, always inline, never minimized.
const isChatLayout = computed(() => conversationStore.current?.inbox_channel !== 'email')

const isCollapsed = computed(() => !isChatLayout.value && (isCramped.value || isMinimized.value))

const expandComposer = () => {
  if (isCramped.value) isEditorFullscreen.value = true
  else isMinimized.value = false
}

const attachmentCount = computed(() => mediaFiles.value.length + uploadingFiles.value.length)

const sendQuestions = ref(null)
const askBeforeSending = (question) => {
  isEditorFullscreen.value = false
  return sendQuestions.value.ask(question)
}
watch(currentConversationUUID, () => sendQuestions.value?.dismiss())

/**
 * Sends what is in the composer. It leaves at once, so the agent goes on writing, here or in another conversation,
 * while the outbox delivers it. What fails comes back.
 */
const processSend = async () => {
  const conversation = conversationStore.current
  const type = messageType.value
  const isPrivate = type === 'private_note'
  if (!conversation?.uuid || !isAllowedMessageType(type) || isDraftLoading.value) return
  if (hasPendingInlineUpload(htmlContent.value) || !hasSomethingToSend()) return

  if (!isPrivate && lacksPromptedTags(conversation) && !(await askBeforeSending('missingTags'))) return

  const isEmailReply = !isPrivate && conversation.inbox_channel === 'email'
  if (isEmailReply) {
    // Require at least one recipient in `to`.
    if (!to.value.trim()) {
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: t('replyBox.toRequired')
      })
      return
    }
    if (lacksContactEmail(conversation) && !(await askBeforeSending('contactEmail'))) return
  }

  const { id: macroID, actions: macroActions = [] } = conversationStore.getMacro(MACRO_CONTEXT.REPLY)
  const typedRecipients = { ...recipients }
  const replyTo = messageActions.getReplyTo(conversation.uuid)
  const message = {
    conversation,
    type,
    html: htmlContent.value,
    text: textContent.value,
    files: [
      ...mediaFiles.value.map((record) => ({ record, file: localFiles.get(record.uuid) })),
      ...takeUploads()
    ],
    macro: macroID > 0 ? { id: macroID, actions: [...macroActions] } : null,
    recipients: isEmailReply
      ? {
          to: addressesIn(recipients.to),
          cc: addressesIn(recipients.cc),
          bcc: addressesIn(recipients.bcc),
          from: sendFrom.value
        }
      : null,
    replyTo
  }

  takeDraft()
  isEditorFullscreen.value = false
  if (replyTo) messageActions.cancelReply(conversation.uuid)
  if (isEmailReply) suggestRecipients({ replacing: true })

  const sent = await outbox.send(message)
  // The message came back: so do the recipients it was going to, now or when its conversation is opened again.
  if (sent || !isEmailReply) return
  if (currentConversationUUID.value === conversation.uuid) restoreRecipients(typedRecipients)
  else returnedRecipients.set(conversation.uuid, typedRecipients)
}

const hasSomethingToSend = () =>
  hasTextContent.value ||
  hasInlineImage(htmlContent.value) ||
  attachmentCount.value > 0 ||
  conversationStore.getMacro(MACRO_CONTEXT.REPLY).actions?.length > 0

const lacksPromptedTags = (conversation) =>
  Boolean(inboxStore.inboxes.find((inbox) => inbox.id === conversation.inbox_id)?.prompt_tags_on_reply) &&
  !(conversation.tags?.length > 0)

const lacksContactEmail = (conversation) => {
  const email = conversation.contact?.email?.toLowerCase()
  return Boolean(email) && !Object.values(recipients).flatMap(addressesIn).some((address) => address.toLowerCase() === email)
}

const addressesIn = (list) =>
  list
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)

// A recorded voice message goes out alone, to the conversation it was recorded in, whichever is open once its file is
// made. Resolves to false when it stays with the recorder.
const sendVoiceNote = async (recording) => {
  const conversation = conversationStore.current
  const type = messageType.value
  const replyTo = messageActions.getReplyTo(conversation.uuid)
  if (type === 'reply' && lacksPromptedTags(conversation) && !(await askBeforeSending('missingTags'))) return false

  const file = await recording
  if (!file) return true
  if (replyTo) messageActions.cancelReply(conversation.uuid)
  outbox.sendVoice({ conversation, type, replyTo }, file)
  return true
}

/**
 * Watches for changes in the conversation's macro id and update message content.
 */
watch(
  () => conversationStore.getMacro('reply').id,
  (newId) => {
    // No macro set.
    if (!newId) return

    // If macro has message content, set it in the editor.
    if (conversationStore.getMacro('reply').message_content) {
      htmlContent.value = conversationStore.getMacro('reply').message_content
    }
  },
  { deep: true }
)

const pickSender = (value) => {
  sendFrom.value = value
  senderPickedFor.value = currentConversationUUID.value
}

// Keep the agent's own sender pick while it is still allowed, since currentFrom changes whenever a new message arrives.
watch(
  [currentConversationUUID, () => conversationStore.currentFrom],
  ([uuid, value], [previousUUID] = []) => {
    if (uuid !== previousUUID) senderPickedFor.value = null
    const picked =
      senderPickedFor.value === uuid &&
      conversationStore.currentFromOptions.includes(sendFrom.value)
    if (!picked) sendFrom.value = value || ''
  },
  { immediate: true }
)

// The recipients follow what the conversation suggests. A field the agent touched keeps what they left in it until the
// message goes.
watch(
  [currentConversationUUID, () => conversationStore.currentTo, () => conversationStore.currentCC, () => conversationStore.currentBCC],
  ([uuid], [previousUUID]) => {
    suggestRecipients({ replacing: uuid !== previousUUID })
    if (!returnedRecipients.has(uuid)) return
    restoreRecipients(returnedRecipients.get(uuid))
    returnedRecipients.delete(uuid)
  },
  { immediate: true }
)
</script>
