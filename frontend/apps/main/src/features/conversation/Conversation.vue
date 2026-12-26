<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Header -->
    <div class="relative z-10 flex h-16 shrink-0 items-center justify-between gap-2 px-4 shadow-header">
      <div class="flex items-center gap-1 min-w-0">
        <Button
          v-if="isMobile"
          variant="ghost"
          size="icon"
          class="max-lg:size-11 shrink-0 -ml-2 lg:-ml-1"
          :aria-label="t('globals.messages.back')"
          @click="goBackToList"
        >
          <IconArrowBack />
        </Button>
        <!-- As in WhatsApp: the contact's photo, name and a line under it; opens their details, which
             close from their own header. -->
        <button
          type="button"
          class="flex min-w-0 items-center gap-[15px] rounded-lg py-1 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :title="conversationStore.currentContactName"
          :aria-expanded="detailsOpen"
          @click="openDetails"
        >
          <Avatar class="size-10 shrink-0 rounded-full">
            <AvatarImage :src="contact?.avatar_url || ''" class="object-cover" />
            <AvatarFallback :name="conversationStore.currentContactName" />
          </Avatar>
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-base font-normal leading-[21px]">
              {{ conversationStore.currentContactName }}
            </span>
            <span
              v-if="contactSubtitle"
              class="truncate text-[13px] leading-5"
              :class="isTyping ? 'text-brand' : 'text-muted-foreground'"
            >
              {{ contactSubtitle }}
            </span>
          </span>
        </button>
      </div>
      <div class="flex shrink-0 items-center gap-1 lg:gap-4">
        <Tooltip v-if="userStore.can(perms.MESSAGES_READ)">
          <TooltipTrigger as-child>
            <Button
              variant="ghost"
              size="icon"
              :class="MOBILE_ICON_BUTTON_CLASS"
              :aria-label="t('conversation.messageSearch.title')"
              :disabled="!conversationStore.current"
              @click="emit('open-search')"
            >
              <IconSearch aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t('conversation.messageSearch.title') }}</TooltipContent>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="icon"
              :class="MOBILE_ICON_BUTTON_CLASS"
              :aria-label="t('globals.messages.moreActions')"
            >
              <IconMoreVert />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="min-w-56">
            <DropdownMenuItem @click="openDetails">
              <IconInfo aria-hidden="true" />
              {{ t('conversation.sidebar.contactInfo') }}
            </DropdownMenuItem>
            <DropdownMenuItem v-if="userStore.can(perms.MESSAGES_READ)" @click="emit('open-search')">
              <IconSearch aria-hidden="true" />
              {{ t('globals.terms.search') }}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconDownload aria-hidden="true" />
                {{ t('conversation.downloadTranscript') }}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent class="min-w-56">
                <DropdownMenuItem @click="downloadTranscript('txt')">
                  {{ t('globals.terms.plainText') }}
                </DropdownMenuItem>
                <DropdownMenuItem @click="downloadTranscript('pdf')">
                  {{ t('globals.terms.pdf') }}
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem
              v-if="userStore.can(perms.MESSAGES_WRITE_PRIVATE)"
              :disabled="isSummarizing"
              @click="summarize"
            >
              <IconSummarize aria-hidden="true" />
              {{ t('conversation.summarize') }}
            </DropdownMenuItem>
            <DropdownMenuItem @click="goBackToList">
              <IconCancel aria-hidden="true" />
              {{ t('conversation.close') }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>

    <!-- Messages & reply box, on one wallpaper so the notices above the composer share it -->
    <!-- Files dragged over the messages and the composer show WhatsApp's drop mask. -->
    <div
      class="chat-wallpaper relative flex min-h-0 flex-1 flex-col overflow-hidden"
      v-on="fileDrop.handlers"
    >
      <MessageList class="min-h-0 flex-1 overflow-y-auto" />
      <WhatsAppComposer v-if="isWhatsAppChannel && canCompose" />
      <ReplyBox v-else-if="canCompose" />
      <FileDropMask v-if="fileDrop.isDragging.value" />
    </div>
  </div>
</template>

<script setup>
const MOBILE_ICON_BUTTON_CLASS = 'max-lg:size-11'

import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import IconCancel from '~icons/material-symbols/cancel-outline-rounded'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconInfo from '~icons/material-symbols/info-outline-rounded'
import IconSummarize from '~icons/material-symbols/summarize-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import { useRoute, useRouter } from 'vue-router'
import { useIsMobile } from '@shared-ui/composables'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import MessageList from '@/features/conversation/message/MessageList.vue'
import ReplyBox from './ReplyBox.vue'
import WhatsAppComposer from './WhatsAppComposer.vue'
import FileDropMask from './FileDropMask.vue'
import { useFileDrop } from './useFileDrop'
import { WHATSAPP_CHANNEL } from '@main/features/conversation/whatsappTemplate'
import { EMITTER_EVENTS, CONVERSATION_ACTIONS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useI18n } from 'vue-i18n'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { downloadBlobResponse, parseBlobError } from '@shared-ui/utils/file'
import { printTranscript } from '@main/features/conversation/print-transcript'
import api from '@main/api'
import { permissions as perms } from '@main/constants/permissions.js'
const props = defineProps({ detailsOpen: { type: Boolean, default: false } })
const emit = defineEmits(['open-details', 'open-search'])
const conversationStore = useConversationStore()
const userStore = useUserStore()
const emitter = useEmitter()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()
const canCompose = computed(
  () => userStore.can(perms.MESSAGES_WRITE) || userStore.can(perms.MESSAGES_WRITE_PRIVATE)
)

// Files dropped on the conversation go to its composer, as attachments for the next message.
const fileDrop = useFileDrop({
  enabled: () => canCompose.value && !!conversationStore.current,
  onDrop: (files) => emitter.emit(EMITTER_EVENTS.REPLY_BOX_ADD_FILES, files)
})

// Each detail route is `<list route name>-conversation`.
const contact = computed(() => conversationStore.current?.contact)
const isTyping = computed(() => !!conversationStore.conversation.isTyping)
// Under the name: "typing..." while the contact types, otherwise how to reach them.
const contactSubtitle = computed(() => {
  if (isTyping.value) return t('globals.terms.typing').toLowerCase()
  const { phone_number: phone, phone_number_country_code: country, email } = contact.value || {}
  const byEmail = conversationStore.current?.inbox_channel === 'email'
  if (phone && !(byEmail && email)) return formatPhoneNumber(phone, country)
  return email || ''
})
const openDetails = () => {
  if (!props.detailsOpen) emit('open-details')
}

const goBackToList = () => {
  const listName = String(route.name).replace(/-conversation$/, '')
  const params = { ...route.params }
  delete params.uuid
  const target = router.resolve({ name: listName, params })
  if (window.history.state?.back?.split('?')[0] === target.path) router.back()
  else router.push(target)
}

const downloadTranscript = async (format = 'txt') => {
  const conversation = conversationStore.current
  if (!conversation) return
  try {
    const response = await api.getConversationTranscript(conversation.uuid)
    const filename = t('conversation.transcriptFilename', { reference: conversation.reference_number })
    if (format === 'pdf') {
      await printTranscript(await response.data.text(), filename)
    } else {
      downloadBlobResponse(response, `${filename}.txt`)
    }
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(await parseBlobError(error)).message
    })
  }
}

const isWhatsAppChannel = computed(
  () => conversationStore.current?.inbox_channel === WHATSAPP_CHANNEL
)

const isSummarizing = ref(false)

const summarize = async () => {
  const conversation = conversationStore.current
  if (!conversation || isSummarizing.value) return
  try {
    isSummarizing.value = true
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'info',
      description: t('conversation.summarizing')
    })
    await api.aiSummarizeConversation({ conversation_uuid: conversation.uuid })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('conversation.summarizeAdded')
    })
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isSummarizing.value = false
  }
}

const paletteActions = {
  [CONVERSATION_ACTIONS.DOWNLOAD_TRANSCRIPT]: downloadTranscript,
  [CONVERSATION_ACTIONS.DOWNLOAD_TRANSCRIPT_PDF]: () => downloadTranscript('pdf'),
  [CONVERSATION_ACTIONS.SUMMARIZE]: summarize
}
const onPaletteAction = (action) => paletteActions[action]?.()

onMounted(() => emitter.on(EMITTER_EVENTS.CONVERSATION_ACTION, onPaletteAction))
onUnmounted(() => emitter.off(EMITTER_EVENTS.CONVERSATION_ACTION, onPaletteAction))
</script>
