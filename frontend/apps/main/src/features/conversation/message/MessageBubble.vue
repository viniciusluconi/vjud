<template>
  <div class="flex flex-col text-left" :class="isOutgoing ? 'items-end' : 'items-start'">
    <!-- Message Bubble -->
    <div class="group/msg flex flex-row w-full group" :class="{ 'justify-end': isOutgoing }">
      <div
        ref="columnEl"
        :class="[columnWidthClass, { 'flex justify-end items-center gap-2': isOutgoing }]"
        style="contain: inline-size"
      >
        <!-- Right-click, or the chevron WhatsApp shows on hover, opens the message menu. -->
        <MessageContextMenu
          :capabilities="capabilities"
          :current-reaction="currentReaction"
          :can-delete-note="canDeleteNote"
          @update:open="menuOpen = $event"
          @reply="startReply"
          @react="react"
          @more-reactions="openReactionPicker"
          @forward="startForward"
          @copy="copyText"
          @download="downloadFiles"
          @delete-note="alertOpen = true"
        >
        <!-- As in WhatsApp, the first bubble of a run has a tail at its top corner. -->
        <div
          ref="frameEl"
          class="relative w-fit max-w-full"
          :class="{
            'mb-5': reactions.length > 0
          }"
          @contextmenu.capture="keepNativeMenuForSelection"
        >
          <span
            v-if="showTail"
            class="chat-tail"
            :class="[isOutgoing ? 'chat-tail-out' : 'chat-tail-in', bubbleColorClass]"
            aria-hidden="true"
          />
          <div
            ref="bubbleEl"
            class="relative flex flex-col justify-end message-bubble"
            :class="bubbleClasses"
            :style="bubbleStyle"
          >
            <!-- WhatsApp's chevron in the top corner, over a fade of the bubble's colour. -->
            <div
              v-if="showMenuButton"
              class="pointer-events-none absolute right-[3px] top-[3px] z-10 flex h-[27px] w-[42px] items-start justify-end rounded-tr-[5px] transition-opacity duration-75 ease-reveal can-hover:opacity-0 can-hover:group-hover/msg:opacity-100 focus-within:!opacity-100"
              :class="{ '!opacity-100': menuOpen }"
              :style="chevronBackdrop"
            >
              <button
                type="button"
                class="pointer-events-auto flex h-[22px] w-[26px] items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :class="chevronOnMedia ? 'text-white' : 'text-muted-foreground'"
                aria-haspopup="menu"
                :aria-expanded="menuOpen"
                :aria-label="t('conversation.message.options')"
                @click.stop="openMenuFromChevron"
              >
                <IconExpandMore class="size-5" aria-hidden="true" />
              </button>
            </div>

            <!-- Who wrote it, named inside the bubble as WhatsApp does in groups; not the contact. -->
            <p
              v-if="showAuthor"
              class="truncate text-[12.8px] font-medium leading-[22px]"
              :class="{ 'px-1': hasMedia }"
              :style="{ color: authorColor }"
            >
              <router-link v-if="authorRoute" :to="authorRoute" class="hover:underline">
                {{ getFullName }}
              </router-link>
              <template v-else>{{ getFullName }}</template>
            </p>

            <!-- WhatsApp's label on a forwarded message: an arrow and the word, in italics. -->
            <p
              v-if="isForwarded"
              class="mb-0.5 flex items-center gap-1 text-[13px] italic leading-5 text-muted-foreground"
              :class="{ 'px-1 pt-0.5': hasMedia }"
            >
              <component :is="message.meta?.frequently_forwarded ? IconKeyboardDoubleArrowRight : IconForward" class="size-4 shrink-0" aria-hidden="true" />
              {{ message.meta?.frequently_forwarded ? t('conversation.message.frequentlyForwarded') : t('conversation.message.forwarded') }}
            </p>

            <!-- The message this one replies to, 3px in from the bubble's edges as in WhatsApp. -->
            <QuotedMessage
              v-if="replyRef && !isDeleted"
              :quote="replyRef"
              :class="quoteClass"
              @open="openQuotedMessage"
            />

            <div v-if="isDeleted" ref="deletedEl" class="text-sm italic text-muted-foreground">
              <IconBlock class="mr-1 inline size-4 align-text-bottom" aria-hidden="true" />{{ message.content }}
            </div>
            <template v-else>
              <!-- Message Envelope -->
              <MessageEnvelope :message="message" v-if="showEnvelope" />

              <hr class="mb-2 border-muted-foreground/20" v-if="showEnvelope" />

              <!-- As in WhatsApp, pictures, voice messages and files come first, their caption below. -->
              <BubbleAttachmentPreview
                v-if="attachmentsFirst && nonInlineAttachments.length > 0"
                ref="attachmentsEl"
                :attachments="nonInlineAttachments"
                :outgoing="isOutgoing"
                :sticker="isSticker"
                :shade-media="statusOnMedia"
                :avatar-url="senderAvatarUrl"
                :avatar-name="senderAvatarName"
                :message="message"
                :sender-name="viewerSenderName"
                @resize="layoutStatus"
              />

              <MissingMedia
                v-if="message.meta?.wa_media_missing"
                :missing="message.meta.wa_media_missing"
                :class="{ 'mb-1': !hasText }"
              />

              <!-- Message Content -->
              <div
                v-if="message.meta?.wa_unsupported"
                class="mb-1 text-muted-foreground italic text-sm"
              >
                {{ isOutgoing ? message.content : t('conversation.whatsapp.unsupportedMessage') }}
              </div>
              <div
                v-else-if="!message.meta?.wa_media_missing?.notice"
                ref="contentWrapperEl"
                class="relative"
                :class="{
                  'max-h-[400px] overflow-hidden': isExpandable && !isExpanded,
                  'px-1 pt-1': hasMedia && hasText
                }"
              >
                <!-- The text is escaped before WhatsApp's *bold*, _italic_ and ~strikethrough~ are applied. -->
                <div
                  v-if="message.content_type === 'text' && sanitizedContent"
                  class="native-html whitespace-pre-wrap"
                  :class="{ 'mb-3': !attachmentsFirst && message.attachments.length > 0 }"
                  v-html="formattedText"
                />
                <div
                  v-else-if="message.content_type !== 'text' && sanitizedContent"
                  ref="messageContentEl"
                  @click="onMessageContentClick"
                  :class="{
                    'email-light-canvas': onPaper
                  }"
                >
                  <Letter
                    :html="sanitizedContent"
                    :allowedSchemas="allowedSchemas"
                    :rewriteExternalLinks="rewriteMessageLink"
                    :allowed-css-properties="extendedCssProperties"
                    class="native-html break-words"
                    :class="{ 'mb-3': !attachmentsFirst && message.attachments.length > 0 }"
                  />
                </div>

                <div
                  v-if="isExpandable && !isExpanded"
                  class="absolute left-0 right-0 bottom-0 h-24 flex items-end justify-center pointer-events-none"
                  :style="expandFadeStyle"
                >
                  <button
                    type="button"
                    @click="isExpanded = true"
                    class="pointer-events-auto mb-1 flex h-7 items-center gap-1.5 rounded-full bg-popover px-3 text-xs font-semibold text-popover-foreground shadow-[0_1px_4px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.1)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <IconOpenInFull class="size-3.5" aria-hidden="true" />
                    {{ t('globals.terms.expand') }}
                  </button>
                </div>
              </div>

              <!-- Quoted Text Toggle (incoming only) -->
              <button
                v-if="!isOutgoing && hasQuotedContent"
                type="button"
                @click="toggleQuote"
                class="w-max rounded-full px-2 py-1 text-xs text-muted-foreground outline-none can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring"
              >
                {{ showQuotedText ? t('conversation.hideQuotedText') : t('conversation.showQuotedText') }}
              </button>

              <!-- Email keeps its files below the text. -->
              <BubbleAttachmentPreview
                v-if="!attachmentsFirst && nonInlineAttachments.length > 0"
                :attachments="nonInlineAttachments"
                :outgoing="isOutgoing"
                :avatar-url="senderAvatarUrl"
                :avatar-name="senderAvatarName"
                :message="message"
                :sender-name="viewerSenderName"
              />

              <!-- Accept or reject the suggestion in an AI assistant's note to the team. -->
              <AISuggestionActions
                v-if="showAISuggestion"
                :message="message"
                :conversation-uuid="convStore.current?.uuid || message.conversation_uuid"
              />

              <!-- CSAT Response -->
              <CSATResponseDisplay :message="message" />
            </template>

            <!-- Time, then status icons on outgoing messages: on the last text line when it has room,
                 over a picture without caption, as in WhatsApp. -->
            <div
              ref="statusEl"
              class="flex items-center gap-[3px] mt-1 self-end whitespace-nowrap text-xs leading-4"
              :class="statusClasses"
              :style="statusStyle"
            >
              <IconLock class="size-[11px]" v-if="isPrivateMessage" aria-hidden="true" />
              <span v-if="isEdited">{{ t('conversation.message.edited') }}</span>
              <Tooltip>
                <TooltipTrigger as-child>
                  <time :datetime="messageSentAt(message)" class="tabular-nums">{{ messageTime }}</time>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{{ fullTime }}</p>
                </TooltipContent>
              </Tooltip>
              <!-- Until the server takes it, WhatsApp shows a clock where the ticks go. -->
              <IconSchedule
                v-if="showsClock"
                class="size-4"
                role="img"
                :aria-label="t('conversation.message.sending')"
              />
              <Tooltip v-if="deliveryStatus">
                <TooltipTrigger :aria-label="deliveryStatusLabel">
                  <IconDoneAll class="size-4"
                    v-if="deliveryStatus === 'delivered' || deliveryStatus === 'read'"
                    :class="{ [readTickClass]: deliveryStatus === 'read' }"
                    aria-hidden="true"
                  />
                  <IconCheck class="size-4" v-else aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>
                  <p>{{ deliveryStatusLabel }}</p>
                </TooltipContent>
              </Tooltip>
              <span
                v-if="deliveryStatus"
                class="sr-only"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {{ deliveryStatusLabel }}
              </span>
              <Tooltip v-if="message.meta?.wa_business_app">
                <TooltipTrigger :aria-label="t('admin.inbox.whatsapp.embeddedSignup.businessAppLabel')">
                  <IconSmartphone class="size-3" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>
                  <p>{{ t('admin.inbox.whatsapp.embeddedSignup.businessAppLabel') }}</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip v-if="message.meta?.continuity_emailed">
                <TooltipTrigger>
                  <IconMail class="size-3" />
                </TooltipTrigger>
                <TooltipContent>
                  <p>{{ t('conversation.sentViaEmail') }}</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip v-if="sendFailureReason">
                <TooltipTrigger>
                  <IconError class="size-3 text-destructive" />
                </TooltipTrigger>
                <TooltipContent>
                  <p class="max-w-xs break-words">{{ sendFailureReason }}</p>
                </TooltipContent>
              </Tooltip>
              <button
                v-if="showRetry"
                type="button"
                class="rounded-full text-muted-foreground outline-none can-hover:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="t('globals.terms.tryAgain')"
                :title="t('globals.terms.tryAgain')"
                @click="retryMessage(message)"
              >
                <IconReplay class="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          <!-- The react button WhatsApp shows beside the bubble on hover. -->
          <Popover v-if="capabilities.react" v-model:open="reactOpen">
            <PopoverAnchor as-child>
              <div
                class="absolute top-1/2 z-10 -translate-y-1/2"
                :class="isOutgoing ? 'right-full mr-1.5' : 'left-full ml-1.5'"
              >
                <PopoverTrigger as-child>
                  <button
                    type="button"
                    class="invisible flex size-[26px] items-center justify-center rounded-full bg-[var(--chat-composer)] text-muted-foreground shadow-[0_1px_4px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.1)] outline-none transition-opacity duration-75 focus-visible:ring-2 focus-visible:ring-ring can-hover:visible can-hover:opacity-0 can-hover:group-hover/msg:opacity-100 can-hover:focus-visible:opacity-100"
                    :class="{ '!visible !opacity-100': reactOpen }"
                    :aria-label="t('conversation.message.react')"
                    @click="reactPicker = false"
                  >
                    <IconMood class="size-5" aria-hidden="true" />
                  </button>
                </PopoverTrigger>
              </div>
            </PopoverAnchor>
            <PopoverContent
              side="top"
              :align="isOutgoing ? 'end' : 'start'"
              :side-offset="8"
              :collision-padding="12"
              class="w-auto overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
            >
              <MessageReactionBar
                v-if="!reactPicker"
                :current="currentReaction"
                @select="react"
                @more="reactPicker = true"
              />
              <ReactionEmojiPicker v-else @select="react" />
            </PopoverContent>
          </Popover>

          <!-- Reactions hang off the bubble's bottom edge, 8px in from its outer corner. -->
          <div
            v-if="reactions.length > 0"
            class="absolute top-full z-[1] -mt-1"
            :class="isOutgoing ? 'right-2' : 'left-2'"
          >
            <MessageReactions
              :reactions="reactions"
              :outgoing="isOutgoing"
              :can-react="capabilities.react"
              @remove="react('')"
              @add="openReactionPicker"
            />
          </div>
        </div>
        </MessageContextMenu>
      </div>
    </div>
  </div>

  <AlertDialog :open="alertOpen" @update:open="alertOpen = $event">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('globals.messages.areYouAbsolutelySure') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ t('conversation.deletePrivateNoteConfirmation') }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" @click="deleteNote">{{ t('globals.messages.delete') }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount, nextTick, watch, inject } from 'vue'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import { useI18n } from 'vue-i18n'
import IconBlock from '~icons/material-symbols/block-outline-rounded'
import IconCheck from '~icons/material-symbols/tick-sent-rounded'
import IconDoneAll from '~icons/material-symbols/tick-twice-rounded'
import IconError from '~icons/material-symbols/error-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconForward from '~icons/material-symbols/forward-outline-rounded'
import IconKeyboardDoubleArrowRight from '~icons/material-symbols/keyboard-double-arrow-right-outline-rounded'
import IconLock from '~icons/material-symbols/lock-outline-rounded'
import IconMail from '~icons/material-symbols/mail-outline-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import IconReplay from '~icons/material-symbols/replay-outline-rounded'
import IconSchedule from '~icons/material-symbols/schedule-outline-rounded'
import IconSmartphone from '~icons/material-symbols/mobile-outline-rounded'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { personColor } from '@shared-ui/utils/avatar'
import { formatFullTimestamp } from '@shared-ui/utils/datetime.js'
import { startDownloads } from '@shared-ui/utils/file'
import { Letter } from 'vue-letter'
import { allowedCssProperties } from 'lettersanitizer'
import { mediaEntry } from '@main/features/conversation/media/mediaGallery'
import { useMediaViewerStore } from '@main/stores/mediaViewer'
import BubbleAttachmentPreview from '@main/features/conversation/message/attachment/BubbleAttachmentPreview.vue'
import MissingMedia from '@main/features/conversation/message/attachment/MissingMedia.vue'
import MessageEnvelope from './MessageEnvelope.vue'
import CSATResponseDisplay from './CSATResponseDisplay.vue'
import AISuggestionActions from './AISuggestionActions.vue'
import { hasAISuggestion } from './aiSuggestion.js'
import api from '@main/api'
import { containsQuoteMarkers } from '@shared-ui/utils/quotedContent.js'
import { getMessageDeliveryStatus } from './messageDeliveryStatus.js'
import { bubbleTime, messageSentAt } from './messageTime.js'
import { formatWhatsAppText } from './whatsappFormat.js'
import { groupAttachments, isStickerMessage } from './attachment/attachmentKinds.js'
import { useMessageActionsStore } from '@main/stores/messageActions'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import MessageContextMenu from './MessageContextMenu.vue'
import MessageReactionBar from './MessageReactionBar.vue'
import MessageReactions from './MessageReactions.vue'
import QuotedMessage from './QuotedMessage.vue'
import ReactionEmojiPicker from './ReactionEmojiPicker.vue'
import { agentReaction, messageCapabilities, messagePlainText } from './messageActions.js'

const extendedCssProperties = [...allowedCssProperties, 'transform', 'transform-origin']
// The sanitizer has no strikethrough tag, so these are rewritten to a styled span it keeps.
const STRIKE_OPEN_TAG = /<(s|del|strike)(?=[\s>])[^>]*>/gi
const STRIKE_CLOSE_TAG = /<\/(s|del|strike)\s*>/gi

const COLLAPSE_THRESHOLD_PX = 400

const contentWrapperEl = ref(null)
const isExpandable = ref(false)
const isExpanded = ref(false)

const measureExpandable = () => {
  const el = contentWrapperEl.value
  if (!el) return
  // An AI note with a suggestion stays whole: the team reads all of it before accepting.
  isExpandable.value = !showAISuggestion.value && el.scrollHeight > COLLAPSE_THRESHOLD_PX
}

onMounted(async () => {
  await nextTick()
  measureExpandable()

  // Email HTML images change height after initial paint - re-measure on load.
  const imgs = contentWrapperEl.value?.querySelectorAll?.('img') ?? []
  imgs.forEach((img) => {
    if (!img.complete) img.addEventListener('load', measureExpandable, { once: true })
  })
})

const OWN_COLORS = /[\s;"'](?:background(?:-color)?|color)\s*[:=]|bgcolor\s*=/i

const props = defineProps({
  message: Object,
  direction: {
    type: String,
    validator: (v) => ['incoming', 'outgoing'].includes(v)
  },
  groupWithPrev: {
    type: Boolean,
    default: false
  }
})

const convStore = useConversationStore()
const { t, locale } = useI18n()
const userStore = useUserStore()
const messageActions = useMessageActionsStore()
const emitter = useEmitter()
// The message list scrolls to a quoted message, loading older pages when it is further back.
const jumpToMessage = inject('jumpToMessage', null)

const alertOpen = ref(false)

const deleteNote = () => {
  const conversationUUID = convStore.current?.uuid
  if (!conversationUUID) return
  convStore.deleteMessage(conversationUUID, props.message.uuid)
  alertOpen.value = false
}

const isSystemUser = computed(() => props.message.author?.email === 'System')
const isAIAssistant = computed(() => props.message.author?.type === 'ai_assistant')
const canManageUsers = computed(
  () => !isSystemUser.value && !isAIAssistant.value && userStore.can('users:manage')
)
const canManageAI = computed(() => isAIAssistant.value && userStore.can('ai:manage'))
const aiAssistantRoute = computed(() => {
  const id = props.message.meta?.ai_assistant_id
  return id ? { name: 'edit-ai-assistant', params: { id } } : { name: 'ai-assistants' }
})

const isOutgoing = computed(() => props.direction === 'outgoing')
const showsClock = computed(() => isOutgoing.value && props.message.status === 'pending' && !isDeleted.value)

const getFullName = computed(() => {
  const author = props.message.author ?? {}
  const firstName = author.first_name ?? 'User'
  const lastName = author.last_name ?? ''
  return `${firstName} ${lastName}`.trim()
})

// Their name has the colour of their photo's placeholder, as in WhatsApp.
const authorColor = computed(() => personColor(getFullName.value))

// As in a one-to-one WhatsApp chat the header names the contact, so only other authors are named.
const isFromContact = computed(() => {
  if (isOutgoing.value) return false
  const authorID = props.message.author?.id ?? props.message.sender_id
  return String(authorID) === String(convStore.current?.contact_id)
})
// Chat bubbles stay narrow as in WhatsApp; email keeps the room its HTML needs.
const columnWidthClass = computed(() =>
  convStore.current?.inbox_channel === 'email' ? 'w-[85%] lg:w-4/5' : 'w-[85%] lg:w-[65%]'
)
// A failed message is outlined in red, which a tail would break.
const isFailed = computed(() => isOutgoing.value && props.message.status === 'failed')
const showTail = computed(() => !props.groupWithPrev && !isFailed.value && !isSticker.value)
// A message sent from the phone, in the WhatsApp app, has no teammate to name.
const isFromPhone = computed(() => isOutgoing.value && !!props.message.meta?.wa_business_app)
const showAuthor = computed(() => !props.groupWithPrev && !isFromContact.value && !isFromPhone.value)
const authorRoute = computed(() => {
  if (!isOutgoing.value) {
    return props.message.author?.id ? { name: 'contact-detail', params: { id: props.message.author.id } } : null
  }
  if (canManageAI.value) return aiAssistantRoute.value
  if (canManageUsers.value) return { name: 'edit-agent', params: { id: props.message.author?.id } }
  return null
})

const messageTime = computed(() => bubbleTime(props.message, locale.value))
const fullTime = computed(() => {
  const arrived = formatFullTimestamp(props.message.created_at)
  const sent = props.message.meta?.sent_at
  return sent ? t('conversation.message.sentLate', { sent: formatFullTimestamp(sent), arrived }) : arrived
})

const allowedSchemas = ['cid', 'https', 'http', 'mailto']

// vue-letter skips its own href schema check once a rewrite hook is set.
const rewriteMessageLink = (href) => {
  if (href.startsWith('/') && !href.startsWith('//')) return `${window.location.origin}${href}`
  return allowedSchemas.includes(href.toLowerCase().split(':')[0]) ? href : ''
}

const sanitizedContent = computed(() => {
  if (props.message.meta?.is_csat) {
    return t('globals.messages.pleaseRateConversation')
  }
  const content = props.message.content || ''
  if (props.message.content_type === 'text') return content
  return content
    .replace(STRIKE_OPEN_TAG, '<span style="text-decoration: line-through">')
    .replace(STRIKE_CLOSE_TAG, '</span>')
})

const nonInlineAttachments = computed(() =>
  props.message.attachments.filter((attachment) => attachment.disposition !== 'inline')
)

const formattedText = computed(() => formatWhatsAppText(sanitizedContent.value))
const hasText = computed(() => {
  if (props.message.meta?.wa_unsupported || props.message.meta?.wa_media_missing?.notice) return false
  const content = sanitizedContent.value
  if (props.message.content_type === 'text' || props.message.meta?.is_csat) return !!content.trim()
  // The editor sends an empty paragraph when only a file goes out.
  return /<img\b/i.test(content) || !!content.replace(/<[^>]*>|&nbsp;/g, '').trim()
})

const isEmail = computed(() => convStore.current?.inbox_channel === 'email')
// The colours in an e-mail were chosen for white paper: a received one always has it, and a sent one when it brings any.
const onPaper = computed(
  () => isEmail.value && (!isOutgoing.value || (!props.message.private && OWN_COLORS.test(sanitizedContent.value)))
)
// Chat channels put attachments above their caption, as WhatsApp does; email keeps them below the text.
const attachmentsFirst = computed(() => !isEmail.value)
const attachmentGroups = computed(() => groupAttachments(nonInlineAttachments.value))
const isSticker = computed(
  () => attachmentsFirst.value && !isDeleted.value && isStickerMessage(nonInlineAttachments.value, hasText.value)
)
// Pictures and documents fill the bubble with a thin margin and set its width.
const hasMedia = computed(
  () =>
    attachmentsFirst.value &&
    !isDeleted.value &&
    !isSticker.value &&
    (attachmentGroups.value.media.length > 0 || attachmentGroups.value.documents.length > 0)
)
// A picture without a caption carries the time over its bottom corner.
const statusOnMedia = computed(
  () =>
    hasMedia.value &&
    !hasText.value &&
    attachmentGroups.value.audio.length === 0 &&
    attachmentGroups.value.documents.length === 0
)

// A voice message shows its sender's photo: the contact's, or the agent's on outgoing ones.
const senderAvatarUrl = computed(
  () =>
    props.message.author?.avatar_url ||
    (isOutgoing.value ? '' : convStore.current?.contact?.avatar_url) ||
    ''
)
// The document viewer names the sender as WhatsApp does, the agent's own messages as "You".
const viewerSenderName = computed(() =>
  isOutgoing.value && props.message.sender_id === userStore.userID ? t('globals.terms.you') : getFullName.value
)
// The sender's placeholder colour and letter come from their full name.
const senderAvatarName = computed(() =>
  [props.message.author?.first_name, props.message.author?.last_name].filter(Boolean).join(' ')
)

// WhatsApp's blue theme: grey for what was received, blue for what was sent.
const bubbleColorClass = computed(() => {
  if (isOutgoing.value && props.message.private) return 'bg-private'
  return isOutgoing.value ? 'chat-bubble-out' : 'chat-bubble-in'
})

const bubbleClasses = computed(() => [
  bubbleColorClass.value,
  {
    'message-bubble-media': hasMedia.value,
    'message-bubble-sticker': isSticker.value,
    'message-bubble-tail-in': showTail.value && !isOutgoing.value,
    'message-bubble-tail-out': showTail.value && isOutgoing.value,
    'outline outline-1 outline-destructive': isFailed.value,
    'show-quoted-text': !isOutgoing.value && showQuotedText.value,
    'hide-quoted-text': !isOutgoing.value && !showQuotedText.value
  }
])

const bubbleColor = computed(
  () =>
    ({
      'bg-private': 'hsl(var(--private))',
      'chat-bubble-out': 'var(--chat-bubble-out)',
      'chat-bubble-in': 'var(--chat-bubble-in)'
    })[bubbleColorClass.value]
)

const expandFadeStyle = computed(() => ({
  background: `linear-gradient(to top, ${bubbleColor.value} 30%, transparent)`
}))

const isPrivateMessage = computed(() => isOutgoing.value && props.message.private)
const showAISuggestion = computed(
  () => isPrivateMessage.value && isAIAssistant.value && !isDeleted.value && hasAISuggestion(props.message)
)

// Over a picture the time is white; on a sticker it sits in a small pill of the bubble's colour.
const statusClasses = computed(() => {
  if (isSticker.value) {
    return ['absolute bottom-1 right-1 mt-0 rounded-full px-1.5 py-0.5 text-muted-foreground shadow-sm', bubbleColorClass.value]
  }
  if (statusOnMedia.value) return 'chat-media-meta absolute bottom-[7px] right-[9px] mt-0 text-white'
  return ['text-muted-foreground', hasMedia.value ? 'mb-0.5 mr-1' : '-mb-[5px]']
})
const readTickClass = computed(() => (statusOnMedia.value ? 'chat-tick-read-on-media' : 'chat-tick-read'))
const isDeleted = computed(() => !!props.message.meta?.deleted_at)
const canDeleteNote = computed(
  () =>
    isPrivateMessage.value &&
    !isDeleted.value &&
    (props.message.sender_id === userStore.userID || userStore.hasAdminRole)
)
const deliveryStatus = computed(() =>
  getMessageDeliveryStatus(props.message, props.direction, convStore.current)
)
const deliveryStatusLabel = computed(() => {
  if (deliveryStatus.value === 'read') return t('globals.terms.read')
  if (deliveryStatus.value === 'delivered') return t('globals.terms.delivered')
  return t('globals.terms.sent')
})
const showRetry = computed(() => isOutgoing.value && props.message.status === 'failed' && props.message.sender_id === userStore.userID)

const sendFailureReason = computed(() =>
  props.message.status === 'failed' ? props.message.meta?.provider_failure_reason : null
)

const retryMessage = async (msg) => {
  try {
    await api.retryMessage(msg.conversation_uuid || convStore.current.uuid, msg.uuid)
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
  }
}

// What WhatsApp lets the agent do with this message: reply quoting it, react, forward, copy.
const capabilities = computed(() => messageCapabilities(props.message, convStore.current))
const reactions = computed(() =>
  isDeleted.value ? [] : (props.message.meta?.reactions || []).filter((r) => r?.emoji)
)
const currentReaction = computed(() => agentReaction(props.message.meta?.reactions))
const replyRef = computed(() => props.message.meta?.reply_to || null)
const isEdited = computed(() => !!props.message.meta?.edited_at && !isDeleted.value)
const isForwarded = computed(() => !!props.message.meta?.forwarded && !isDeleted.value)

const frameEl = ref(null)
const menuOpen = ref(false)
const reactOpen = ref(false)
const reactPicker = ref(false)

const showMenuButton = computed(
  () =>
    !isDeleted.value &&
    (capabilities.value.menu || capabilities.value.download || capabilities.value.forward || canDeleteNote.value)
)
// Over a picture at the top of the bubble the chevron is white on a dark fade, as in WhatsApp.
const chevronOnMedia = computed(
  () =>
    hasMedia.value &&
    attachmentGroups.value.media.length > 0 &&
    !showAuthor.value &&
    !isForwarded.value &&
    !replyRef.value
)
const chevronBackdrop = computed(() => ({
  background: chevronOnMedia.value
    ? 'radial-gradient(at 100% 0%, rgb(11 20 26 / 0.45) 0%, rgb(11 20 26 / 0) 70%)'
    : `radial-gradient(at 100% 0%, ${bubbleColor.value} 60%, transparent 80%)`
}))

// The quote sits 3px in from the bubble's edges; a picture's bubble already has that margin.
// The quote stretches across the bubble, past its padding. Beside a photo or a document
// it takes the media's width rather than widening the bubble, as in WhatsApp.
const quoteClass = computed(() => {
  if (hasMedia.value || isSticker.value) return 'mb-[3px] w-0 !min-w-full'
  return ['-ml-[6px] -mr-[4px] mb-1.5', !showAuthor.value && !isForwarded.value ? '-mt-[3px]' : '']
})

// The chevron opens the same menu as a right-click, just below itself.
const openMenuFromChevron = (event) => {
  const frame = frameEl.value
  if (!frame) return
  const rect = event.currentTarget.getBoundingClientRect()
  frame.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left, clientY: rect.bottom + 2 })
  )
}

// With text selected in the bubble, a right-click keeps the browser's menu, to copy part of a message.
const keepNativeMenuForSelection = (event) => {
  if (!event.isTrusted) return
  const selection = window.getSelection?.()
  if (selection && !selection.isCollapsed && bubbleEl.value?.contains(selection.anchorNode)) {
    event.stopImmediatePropagation()
  }
}

const startReply = () => messageActions.startReply(convStore.current?.uuid, props.message)

// The dialog opens once the menu has closed: the menu's focus trap would otherwise
// take focus back from the dialog's search field.
const downloadFiles = () => startDownloads(nonInlineAttachments.value)

const startForward = () => {
  const conversationUUID = convStore.current?.uuid
  setTimeout(() => messageActions.startForward(conversationUUID, props.message), 0)
}

const react = (emoji) => {
  reactOpen.value = false
  reactPicker.value = false
  if (!capabilities.value.react || !convStore.current?.uuid) return
  messageActions.react(convStore.current.uuid, props.message, emoji)
}

// Every emoji, opened from the menu or the reactions list once that has closed.
const openReactionPicker = () => {
  if (!capabilities.value.react) return
  reactPicker.value = true
  setTimeout(() => {
    reactOpen.value = true
  }, 0)
}

const copyText = async () => {
  try {
    await navigator.clipboard.writeText(messagePlainText(props.message))
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.copied') })
  } catch {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: t('globals.messages.somethingWentWrong')
    })
  }
}

const openQuotedMessage = (uuid) => {
  if (uuid) jumpToMessage?.(uuid)
}

const showQuotedText = ref(false)
const hasQuotedContent = computed(
  () => !isOutgoing.value && containsQuoteMarkers(sanitizedContent.value)
)
const toggleQuote = () => {
  showQuotedText.value = !showQuotedText.value
}

// Enumerate from rendered DOM (not HTML source) to inherit vue-letter's
// sanitization and dodge regex parsing of attributes containing '>'.
const messageContentEl = ref(null)
const mediaViewer = useMediaViewerStore()

// Re-walk on click instead of caching - cheaper than watching sanitizedContent
// and always reflects what the user actually sees.
const inlineImages = () => {
  const root = messageContentEl.value
  if (!root) return []
  return Array.from(root.querySelectorAll('img'))
    .map((el, position) => ({
      uuid: `${props.message.uuid}-inline-${position}`,
      url: el.getAttribute('src'),
      name: el.getAttribute('alt') || '',
      // Any type the browser draws, so the viewer's strip shows it as a picture.
      content_type: 'image/png'
    }))
    .filter((img) => img.url)
}

const onMessageContentClick = (event) => {
  // closest('img') so clicks on <a><img></a> wrappers still resolve.
  const img = event.target?.closest?.('img')
  if (!img || !messageContentEl.value?.contains(img)) return

  // Suppress anchor navigation so the lightbox can take over.
  const wrappingAnchor = img.closest('a')
  if (wrappingAnchor && messageContentEl.value.contains(wrappingAnchor)) {
    event.preventDefault()
  }

  // The email's own pictures, in the media viewer with its sender in the header.
  const images = inlineImages()
  const src = img.getAttribute('src')
  const idx = images.findIndex((entry) => entry.url === src)
  const entries = images.map((attachment) =>
    mediaEntry({
      attachment,
      message: props.message,
      senderName: viewerSenderName.value,
      avatarUrl: senderAvatarUrl.value,
      avatarName: senderAvatarName.value
    })
  )
  mediaViewer.open(entries, Math.max(idx, 0), convStore.current?.uuid || '')
}

const showEnvelope = computed(() => {
  return (
    props.message.meta?.from?.length ||
    props.message.meta?.to?.length ||
    props.message.meta?.cc?.length ||
    props.message.meta?.bcc?.length ||
    props.message.meta?.subject
  )
})

// The time and status icons sit on the last text line, right aligned, when there is room
// for them there (as in WhatsApp). Otherwise they keep their own line below the text.
const STATUS_GAP_PX = 6
// Something other than text (an image, a table) below the last text line.
const STATUS_LAST_LINE_TOLERANCE_PX = 16
// Sub-pixel slack: layout widths are fractional, so an exact fit can measure a hair short.
const STATUS_FIT_SLACK_PX = 1
const STATUS_SPACER_CLASS = 'status-spacer'
// On the last line, the time and ticks sit a little below the text, towards the bubble's corner.
// In a text bubble that leaves WhatsApp's 3px under them, in a 34px bubble; captions sit closer.
const STATUS_DROP_PX = 6.5
const STATUS_DROP_MEDIA_PX = 4

const columnEl = ref(null)
const bubbleEl = ref(null)
const statusEl = ref(null)
const statusMarginTop = ref(null)
// What stands beside the last line, at its right: the photo of a received voice message.
const statusInset = ref(0)
const bubbleMinWidth = ref(null)

const statusStyle = computed(() =>
  statusMarginTop.value === null
    ? {}
    : { marginTop: `${statusMarginTop.value}px`, marginRight: statusInset.value ? `${statusInset.value}px` : undefined }
)
// Pulling the icons up leaves the content's bottom margin past the bubble's end;
// hiding vertical overflow keeps that from showing a scrollbar.
const bubbleStyle = computed(() => ({
  ...(bubbleMinWidth.value === null ? {} : { minWidth: `${bubbleMinWidth.value}px` }),
  ...(statusMarginTop.value === null ? {} : { overflowY: 'hidden' })
}))

const attachmentsEl = ref(null)
const deletedEl = ref(null)

// The icons follow the caption's last line, or, without a caption, the size of a document
// or the length of a voice message.
const canInlineStatus = computed(
  () =>
    !props.message.meta?.is_csat &&
    !isSticker.value &&
    !statusOnMedia.value &&
    !(isExpandable.value && !isExpanded.value) &&
    // The suggestion buttons sit between the text and the time.
    !showAISuggestion.value &&
    (isDeleted.value ||
      (hasText.value
        ? nonInlineAttachments.value.length === 0 || attachmentsFirst.value
        : attachmentsFirst.value && nonInlineAttachments.value.length > 0))
)
const statusLineRoot = () => {
  if (isDeleted.value) return deletedEl.value
  return hasText.value ? contentWrapperEl.value : attachmentsEl.value?.$el
}

// Text a player or picture shows for itself (initials, speed, video length) is not a line to follow.
const isStatusLineText = (node) =>
  !!node.textContent.trim() &&
  !node.parentElement?.classList.contains(STATUS_SPACER_CLASS) &&
  !node.parentElement?.closest('[data-status-ignore]')

// lastLine returns the box of the last rendered line of text in root, and how much of its right is taken.
const lastLine = (root) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (isStatusLineText(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
  })
  let last = null
  while (walker.nextNode()) last = walker.currentNode
  if (!last) return null
  const range = document.createRange()
  range.selectNodeContents(last)
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0)
  const line = rects[rects.length - 1]
  if (!line) return null
  return { line, inset: Number(last.parentElement?.closest('[data-status-inset]')?.dataset.statusInset) || 0 }
}

// roomOnLastLine returns the free width right of the last text line, or null
// when the last line is not the bottom of the content.
const roomOnLastLine = (content) => {
  const last = lastLine(content)
  if (!last) return null
  const { line, inset } = last
  const box = content.getBoundingClientRect()
  // A clamped text still measures the lines it hides, which end past the bottom of the content.
  if (Math.abs(box.bottom - line.bottom) > STATUS_LAST_LINE_TOLERANCE_PX) return null
  return { line, inset, room: box.right - line.right - inset }
}

const removeStatusSpacer = (root) => {
  root?.querySelectorAll?.(`.${STATUS_SPACER_CLASS}`).forEach((el) => el.remove())
}

// insertStatusSpacer reserves room for the status icons after the last word, the way WhatsApp
// does: when the last line is full, the browser moves the last word down and the icons follow it.
const insertStatusSpacer = (root, width) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (isStatusLineText(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
  })
  let last = null
  while (walker.nextNode()) last = walker.currentNode
  if (!last?.parentNode) return false
  // Inline with a word joiner, so the spacer can never wrap apart from the last word.
  const spacer = document.createElement('span')
  spacer.className = STATUS_SPACER_CLASS
  spacer.setAttribute('aria-hidden', 'true')
  spacer.textContent = '\u2060'
  spacer.style.paddingLeft = `${Math.ceil(width)}px`
  last.parentNode.insertBefore(spacer, last.nextSibling)
  return true
}

let layoutToken = 0
const layoutStatus = async () => {
  const token = ++layoutToken
  removeStatusSpacer(bubbleEl.value)
  statusMarginTop.value = null
  statusInset.value = 0
  bubbleMinWidth.value = null
  if (!canInlineStatus.value) return
  await nextTick()
  if (token !== layoutToken) return
  const bubble = bubbleEl.value
  const status = statusEl.value
  const content = statusLineRoot()
  if (!bubble || !status || !content) return

  const need = status.getBoundingClientRect().width + STATUS_GAP_PX
  let fit = roomOnLastLine(content)
  if (!fit) return

  if (fit.room + STATUS_FIT_SLACK_PX < need) {
    // Widen the bubble if its column has space, like WhatsApp does; a picture or document sets
    // the width of its bubble, so its caption wraps instead.
    const column = columnEl.value
    if (!column) return
    const frame = bubble.parentElement
    const siblings = Array.from(column.children).filter((el) => el !== frame)
    const available =
      column.clientWidth - siblings.reduce((sum, el) => sum + el.offsetWidth + STATUS_GAP_PX, 0)
    const width = Math.ceil(
      bubble.getBoundingClientRect().width + (need - fit.room) + STATUS_FIT_SLACK_PX
    )
    if (!hasMedia.value && width <= available) {
      bubbleMinWidth.value = width
      await nextTick()
      if (token !== layoutToken) return
      fit = roomOnLastLine(content)
    }
    if (!fit || fit.room + STATUS_FIT_SLACK_PX < need) {
      // No room to widen: let the last word wrap with the icons instead.
      bubbleMinWidth.value = null
      await nextTick()
      if (token !== layoutToken) return
      if (!insertStatusSpacer(content, need)) return
      fit = roomOnLastLine(content)
      if (!fit || fit.room + STATUS_FIT_SLACK_PX < need) {
        removeStatusSpacer(content)
        return
      }
    }
  }

  statusInset.value = fit.inset
  const statusBox = status.getBoundingClientRect()
  const marginTop = parseFloat(getComputedStyle(status).marginTop) || 0
  statusMarginTop.value = marginTop - (statusBox.bottom - fit.line.bottom) +
    (hasMedia.value ? STATUS_DROP_MEDIA_PX : STATUS_DROP_PX)
}

let resizeObserver = null
let resizeFrame = 0
onMounted(() => {
  layoutStatus()
  // Text measured with a fallback font is the wrong width once the web font arrives.
  document.fonts?.ready?.then(() => layoutStatus())
  const column = columnEl.value
  if (!column || typeof ResizeObserver === 'undefined') return
  let lastWidth = column.clientWidth
  resizeObserver = new ResizeObserver(() => {
    if (column.clientWidth === lastWidth) return
    lastWidth = column.clientWidth
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(layoutStatus)
  })
  resizeObserver.observe(column)
  contentWrapperEl.value?.querySelectorAll?.('img')?.forEach((img) => {
    if (!img.complete) img.addEventListener('load', layoutStatus, { once: true })
  })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  cancelAnimationFrame(resizeFrame)
  layoutToken++
})

watch(
  () => [
    sanitizedContent.value,
    nonInlineAttachments.value.length,
    canInlineStatus.value,
    deliveryStatus.value,
    props.message.meta?.continuity_emailed,
    sendFailureReason.value,
    showRetry.value,
    replyRef.value?.uuid,
    isForwarded.value,
    isEdited.value,
    isDeleted.value
  ],
  layoutStatus,
  { flush: 'post' }
)
</script>

<style scoped lang="scss">
.native-html :deep(img) {
  max-width: 100%;
  height: auto;
  cursor: zoom-in;
}
</style>
