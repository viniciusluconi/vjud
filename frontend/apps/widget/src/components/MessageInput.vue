<template>
  <div class="relative focus:ring-0 focus:outline-none">
    <!-- Quick replies float over the bottom of the message list, with no background of their own,
         and turn almost transparent while the visitor scrolls up to read older messages. -->
    <div
      v-if="quickReplies.length"
      ref="quickRepliesEl"
      class="quick-replies pointer-events-none absolute inset-x-0 bottom-full z-10 px-2 pb-2 transition-opacity duration-200"
      :class="{ 'is-faded': chatStore.messagesScrolledUp }"
    >
      <ReplyButtons
        :replies="quickReplies"
        :disabled="isSending"
        align="end"
        class="pointer-events-auto"
        @select="sendQuickReply"
      />
    </div>
    <!-- Composer: the message on top, the actions and the send button on the row below. -->
    <div class="px-4 pt-1 pb-3">
      <div
        class="rounded-2xl border border-input bg-background transition-[border-color,box-shadow] duration-150 focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground"
      >
        <div class="px-4 pt-3 pb-1">
          <Textarea
            v-model="newMessage"
            @keydown="handleKeydown"
            @input="handleTyping"
            :aria-label="$t('globals.terms.typeMessage')"
            :placeholder="$t('globals.terms.typeMessage')"
            :disabled="isSending"
            maxlength="10000"
            rows="1"
            class="block w-full max-h-32 resize-none border-0 bg-transparent focus:ring-0 focus:outline-none focus-visible:ring-0 p-0 shadow-none text-sm leading-[21px] placeholder:text-muted-foreground"
            style="min-height: 21px; height: 21px"
            ref="messageInput"
          ></Textarea>
        </div>
        <div class="flex items-center gap-1 px-2 pb-2">
          <MessageInputActions
            class="shrink-0"
            :fileUploadEnabled="config.features?.file_upload || false"
            :emojiEnabled="config.features?.emoji || false"
            :uploading="isUploading"
            :canUploadFiles="!!chatStore.currentConversation?.uuid"
            :disabled="isSending"
            @fileUpload="handleFileUpload"
            @emojiSelect="handleEmojiSelect"
          />
          <button
            type="button"
            @click="sendMessage"
            :aria-label="$t('globals.messages.send')"
            class="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed"
            :class="
              canSend
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-foreground/10 text-background'
            "
            :disabled="!canSend"
          >
            <IconArrowUpward class="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <p
        v-if="privacyNotice"
        class="mt-2 text-center text-xs leading-[14px] text-muted-foreground"
      >
        {{ privacyNotice.text }}
        <a
          v-if="privacyNotice.url"
          :href="privacyNotice.url"
          target="_blank"
          rel="noopener noreferrer"
          class="underline underline-offset-2 hover:text-foreground"
          >{{ privacyNotice.link_text || privacyNotice.url }}</a
        >
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import IconArrowUpward from '~icons/material-symbols/arrow-upward-outline-rounded'
import ReplyButtons from './ReplyButtons.vue'
import { Textarea } from '@shared-ui/components/ui/textarea'
import { useWidgetStore } from '@widget/store/widget.js'
import { useChatStore } from '@widget/store/chat.js'
import { useUserStore } from '@widget/store/user.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { sendWidgetTyping } from '@widget/websocket.js'
import { useTypingIndicator } from '@shared-ui/composables/useTypingIndicator.js'
import MessageInputActions from './MessageInputActions.vue'
import api, { saveSession } from '@widget/api/index.js'

import { useProactiveStore } from '@widget/store/proactive.js'
const proactive = useProactiveStore()
const emit = defineEmits(['error'])
const widgetStore = useWidgetStore()
const chatStore = useChatStore()
const userStore = useUserStore()
const messageInput = ref(null)
const draftKey = computed(
  () => chatStore.currentConversation?.uuid || proactive.pending?.id || 'new'
)
const newMessage = computed({
  get: () => chatStore.drafts[draftKey.value] || '',
  set: (value) => {
    chatStore.drafts[draftKey.value] = value
  }
})
const isUploading = ref(false)
const isSending = ref(false)
const config = computed(() => widgetStore.config)
const canSend = computed(() => !!newMessage.value.trim() && !isUploading.value && !isSending.value)

// "By chatting with us, you agree to our Privacy Policy", shown under the composer when turned on.
const privacyNotice = computed(() => {
  const notice = config.value.messenger?.privacy_notice
  if (!notice?.enabled || !(notice.text?.trim() || notice.url)) return null
  return notice
})
const quickReplies = computed(() => {
  if (chatStore.currentConversation?.uuid) return []
  // Answering a campaign with its own reply buttons: those show under its message, so none float here.
  if (proactive.pending?.snapshot?.quick_replies?.length) return []
  const audience = userStore.isVisitor ? config.value.visitors : config.value.users
  return audience?.quick_replies ?? []
})

// Tell the message list how tall the floating chips are, so it can pad its content and lift the
// scroll-to-bottom button above them.
const quickRepliesEl = ref(null)
useResizeObserver(quickRepliesEl, (entries) => {
  chatStore.quickRepliesHeight = Math.ceil(entries[0]?.target?.offsetHeight || 0)
})
watch(quickRepliesEl, (el) => {
  if (!el) chatStore.quickRepliesHeight = 0
})
onBeforeUnmount(() => {
  chatStore.quickRepliesHeight = 0
})

const getTextareaEl = () =>
  messageInput.value?.$el?.querySelector?.('textarea') || messageInput.value?.$el

const focusTextarea = () => {
  nextTick(() => getTextareaEl()?.focus())
}

onMounted(focusTextarea)
watch(
  () => widgetStore.isOpen,
  (open) => {
    if (open) focusTextarea()
  }
)

// Setup typing indicator
const { startTyping, stopTyping } = useTypingIndicator((isTyping) => {
  if (chatStore.currentConversation?.uuid) {
    sendWidgetTyping(isTyping, chatStore.currentConversation.uuid)
  }
})

const initChatConversation = async (messageText) => {
  const resp = await api.initChatConversation({ message: messageText, ...proactive.replyPayload() })
  const {
    conversation,
    session_token,
    user,
    messages,
    business_hours_id,
    working_hours_utc_offset
  } = resp.data.data
  conversation.business_hours_id = business_hours_id
  conversation.working_hours_utc_offset = working_hours_utc_offset

  if (!userStore.userSessionToken && session_token) {
    saveSession(session_token, user, userStore, true)
  }

  // Add the new conversation to the list
  chatStore.addConversationToList(conversation)

  // Update chat store with new conversation and messages.
  chatStore.setCurrentConversation(conversation)
  chatStore.replaceMessages(messages)
  proactive.replied()
}

const sendMessageToConversation = async (messageText, tempMessageID) => {
  const messageResp = await api.sendChatMessage(chatStore.currentConversation.uuid, {
    message: messageText
  })

  if (tempMessageID && messageResp.data.data) {
    chatStore.replaceMessage(
      chatStore.currentConversation.uuid,
      tempMessageID,
      messageResp.data.data
    )
  }
  if (messageResp.data.data) {
    chatStore.updateConversationListLastMessage(
      chatStore.currentConversation.uuid,
      messageResp.data.data
    )
  }
}

const sendMessage = async () => {
  // Empty or already sending?
  if (!newMessage.value.trim() || isSending.value) return

  // Stop typing when sending message
  stopTyping()

  // Convert text to HTML.
  const messageText = newMessage.value.trim()

  // Clear input field immediately
  newMessage.value = ''

  // Add pending message before API call so we can remove it on failure.
  let tempMessageID = null
  if (chatStore.currentConversation?.uuid) {
    tempMessageID = chatStore.addPendingMessage(
      chatStore.currentConversation.uuid,
      messageText,
      userStore.isVisitor ? 'visitor' : 'contact',
      userStore.userID
    )
  }
  try {
    isSending.value = true
    if (!chatStore.currentConversation.uuid) {
      await initChatConversation(messageText)
    } else {
      await sendMessageToConversation(messageText, tempMessageID)
    }
    emit('error', '')
  } catch (error) {
    // Remove failed message if we have a temp ID.
    if (tempMessageID) {
      chatStore.removeMessage(chatStore.currentConversation.uuid, tempMessageID)
    }

    newMessage.value = messageText
    emit('error', handleHTTPError(error).message)
  } finally {
    isSending.value = false
    focusTextarea()
  }
}

const sendQuickReply = (reply) => {
  newMessage.value = reply
  sendMessage()
}

defineExpose({ sendQuickReply })

// A reply chip clicked on the campaign card above the launcher is sent as soon as the chat opens.
watch(
  () => proactive.queuedReply,
  (reply) => {
    if (!reply || isSending.value || chatStore.currentConversation?.uuid) return
    sendQuickReply(proactive.takeQueuedReply())
  },
  { immediate: true }
)

// Handle typing events
const handleTyping = () => {
  startTyping()
}

// Handle Enter vs Shift+Enter for new lines
const handleKeydown = (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    sendMessage()
  }
}

// File upload handler
const handleFileUpload = async (files) => {
  if (!chatStore.currentConversation.uuid || files.length === 0) return

  isUploading.value = true
  emit('error', '')

  // Create pending file message immediately
  const fileNames = Array.from(files)
    .map((f) => f.name)
    .join(', ')

  const trimmedFileNames =
    fileNames.length > 40 ? fileNames.slice(0, 40).trimEnd() + '...' : fileNames
  const pendingMessage = `${trimmedFileNames}`
  const tempMessageID = chatStore.addPendingMessage(
    chatStore.currentConversation.uuid,
    pendingMessage,
    userStore.isVisitor ? 'visitor' : 'contact',
    userStore.userID,
    Array.from(files)
  )

  try {
    const resp = await api.uploadMedia(chatStore.currentConversation.uuid, files)

    if (tempMessageID && resp.data.data) {
      chatStore.replaceMessage(chatStore.currentConversation.uuid, tempMessageID, resp.data.data)
    }
    if (resp.data.data) {
      chatStore.updateConversationListLastMessage(
        chatStore.currentConversation.uuid,
        resp.data.data
      )
    }
  } catch (error) {
    // Remove failed upload message
    if (tempMessageID) {
      chatStore.removeMessage(chatStore.currentConversation.uuid, tempMessageID)
    }
    emit('error', handleHTTPError(error).message)
  } finally {
    isUploading.value = false
  }
}

// Handle emoji selection.
const handleEmojiSelect = (emoji) => {
  const textarea = getTextareaEl()
  if (textarea && textarea.selectionStart !== undefined) {
    // Insert emoji at cursor position
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const before = newMessage.value.substring(0, start)
    const after = newMessage.value.substring(end)

    newMessage.value = before + emoji + after

    // Restore cursor position after emoji
    nextTick(() => {
      const newPos = start + emoji.length
      textarea.setSelectionRange(newPos, newPos)
      textarea.focus()
    })
  } else {
    // Fallback: append emoji
    newMessage.value += emoji
  }
}

// Auto-resize textarea on input.
watch(newMessage, () => {
  nextTick(() => {
    const textarea = getTextareaEl()
    if (!textarea) return
    textarea.style.height = '21px'
    textarea.style.height = Math.min(textarea.scrollHeight, 128) + 'px'
  })
})
</script>

<style scoped>
/* Almost transparent while reading older messages; full opacity again on hover or keyboard focus. */
.quick-replies.is-faded {
  opacity: 0.15;
}
.quick-replies.is-faded:hover,
.quick-replies.is-faded:focus-within {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .quick-replies {
    transition: none;
  }
}
</style>
