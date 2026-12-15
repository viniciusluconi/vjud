<template>
  <!-- WhatsApp Web style: one rounded bar with the add menu, emoji, the editor and a round send button. -->
  <div
    v-if="variant === 'chat'"
    class="relative flex items-end"
    @keydown.capture="emojiPickerPointerOpened = false"
  >
    <Transition
      :css="emojiPickerPointerOpened"
      enter-active-class="transition-[opacity,transform] [transition-duration:125ms] ease-out motion-reduce:duration-100"
      enter-from-class="opacity-0 scale-[0.98] motion-reduce:scale-100"
      enter-to-class="opacity-100 scale-100"
      leave-active-class="transition-[opacity,transform] duration-100 ease-out"
      leave-from-class="opacity-100 scale-100"
      leave-to-class="opacity-0 scale-[0.98] motion-reduce:scale-100"
    >
      <EmojiPicker
        ref="emojiPickerRef"
        :native="true"
        @select="onSelectEmoji"
        class="origin-bottom-left absolute bottom-full mb-2 left-0 z-20"
        v-if="isEmojiPickerVisible"
      />
    </Transition>
    <input
      type="file"
      class="hidden"
      ref="attachmentInput"
      multiple
      :accept="attachmentAccept"
      @change="handleFileUpload"
    />
    <!-- Replying, the pill opens into a rounded box with the quoted message above the input, as in WhatsApp. -->
    <div
      class="relative flex min-h-[52px] min-w-0 flex-1 flex-col bg-card p-1.5 shadow-[0_0_3px_rgba(0,0,0,0.06),0_2px_6px_rgba(0,0,0,0.05)]"
      :class="[$slots.header ? 'rounded-[20px]' : 'rounded-[26px]', pillClass]"
    >
      <div v-if="$slots.header" class="pb-1">
        <slot name="header" />
      </div>
      <div class="flex min-w-0 items-end">
      <!-- While a voice message records, its controls take the bar; the editor stays mounted, hidden. -->
      <VoiceRecorder v-if="voiceOpen" :send="sendVoice" @close="voiceOpen = false" />
      <div v-show="!voiceOpen" class="contents">
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger as-child>
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                :class="[CHAT_ICON_BUTTON_CLASS, '[&[data-state=open]>svg]:rotate-45']"
                :aria-label="$t('globals.terms.more')"
              >
                <IconAdd class="transition-transform" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{{ $t('globals.terms.more') }}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="top" align="start" :side-offset="10" class="min-w-56">
          <!-- WhatsApp Web's attach entries, each opening the picker on its own kind of file. -->
          <DropdownMenuItem @click="triggerFileUpload('document')">
            <IconDescription />
            {{ $t('conversation.attach.document') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="triggerFileUpload('media')">
            <IconPhotoLibrary />
            {{ $t('conversation.attach.media') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="triggerFileUpload('audio')">
            <IconHeadphones />
            {{ $t('conversation.attach.audio') }}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem v-if="showWhatsAppTemplate" @click="openTemplatePicker">
            <WhatsAppIcon />
            {{ $t('globals.messages.sendTemplate') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="openMacroPicker">
            <IconBolt />
            {{ $t('actions.applyMacro') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="showGenerateReply"
            :disabled="isGenerating"
            @click="emit('generateReply')"
          >
            <IconAutoAwesome />
            {{ $t('replyBox.generateReply') }}
          </DropdownMenuItem>
          <DropdownMenuSeparator v-if="canToggleMessageType || showSendButton" />
          <DropdownMenuItem
            v-if="canToggleMessageType"
            :disabled="isGenerating"
            @click="emit('toggleMessageType')"
          >
            <component :is="isPrivateNote ? IconChatBubble : IconStickyNote2" />
            {{ isPrivateNote ? $t('globals.terms.reply', 1) : $t('globals.terms.privateNote', 1) }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="emit('toggleFullscreen')">
            <IconOpenInFull />
            {{ $t('globals.terms.expand') }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            ref="emojiTriggerRef"
            type="button"
            variant="ghost"
            size="icon"
            :class="[CHAT_ICON_BUTTON_CLASS, { 'text-primary': isEmojiPickerVisible }]"
            :aria-label="$t('globals.messages.addEmoji')"
            :aria-pressed="isEmojiPickerVisible"
            @click="toggleEmojiPicker"
          >
            <IconMood />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.addEmoji') }}</TooltipContent>
      </Tooltip>
      <div class="min-w-0 flex-1 self-center px-1.5 py-1.5">
        <slot />
      </div>
      <IconProgressActivity
        v-if="isGenerating"
        class="mb-3 mr-1 size-4 shrink-0 animate-spin text-muted-foreground"
      />
      <!-- As in WhatsApp, an empty bar offers the microphone where the send button goes. -->
      <Tooltip v-if="showMic">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :class="CHAT_ICON_BUTTON_CLASS"
            :aria-label="$t('conversation.voice.record')"
            @click="voiceOpen = true"
          >
            <IconMic />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('conversation.voice.record') }}</TooltipContent>
      </Tooltip>
      <!-- Empty, the send icon rests plain where WhatsApp keeps its microphone; with text it fills a circle. -->
      <Button
        v-else-if="showSendButton"
        type="button"
        size="icon"
        class="shrink-0 shadow-none transition-colors disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-100"
        :aria-label="$t('globals.messages.send')"
        :disabled="!enableSend"
        :isLoading="isSending"
        @click="handleSend"
      >
        <IconSendFilled />
      </Button>
      </div>
      </div>
    </div>
  </div>

  <div
    v-else
    class="relative flex min-h-14 shrink-0 flex-wrap justify-between gap-y-2"
    @keydown.capture="emojiPickerPointerOpened = false"
    :class="{ 'items-end': isFullscreen, 'items-center': !isFullscreen }"
  >
    <Transition
      :css="emojiPickerPointerOpened"
      enter-active-class="transition-[opacity,transform] [transition-duration:125ms] ease-out motion-reduce:duration-100"
      enter-from-class="opacity-0 scale-[0.98] motion-reduce:scale-100"
      enter-to-class="opacity-100 scale-100"
      leave-active-class="transition-[opacity,transform] duration-100 ease-out"
      leave-from-class="opacity-100 scale-100"
      leave-to-class="opacity-0 scale-[0.98] motion-reduce:scale-100"
    >
      <EmojiPicker
        ref="emojiPickerRef"
        :native="true"
        @select="onSelectEmoji"
        class="origin-bottom-left absolute bottom-14 left-0 md:left-14 z-20"
        v-if="isEmojiPickerVisible"
      />
    </Transition>
    <div class="flex items-center gap-1">
      <input
        type="file"
        class="hidden"
        ref="attachmentInput"
        multiple
        :accept="attachmentAccept"
        @change="handleFileUpload"
      />
      <!-- <input
        type="file"
        class="hidden"
        ref="inlineImageInput"
        accept="image/*"
        @change="handleInlineImageUpload"
      /> -->
      <!-- Editor buttons -->
      <Tooltip>
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
            size="icon-sm"
            :aria-label="$t('globals.messages.attachFile')"
            @click="triggerFileUpload"
            :pressed="false"
          >
            <IconAttachFile />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.attachFile') }}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
            size="icon-sm"
            :aria-label="$t('globals.messages.addEmoji')"
            ref="emojiTriggerRef"
            @click="toggleEmojiPicker"
            :pressed="isEmojiPickerVisible"
          >
            <IconMood />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.addEmoji') }}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Toggle
            :class="[ICON_BUTTON_CLASS, 'md:hidden']"
            variant="outline"
            size="icon-sm"
            :aria-label="$t('actions.applyMacro')"
            @click="openMacroPicker"
            :pressed="false"
          >
            <IconBolt />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('actions.applyMacro') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="showWhatsAppTemplate">
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
            size="icon-sm"
            :aria-label="$t('globals.messages.sendTemplate')"
            @click="openTemplatePicker"
            :pressed="false"
          >
            <WhatsAppIcon class="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.sendTemplate') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="showGenerateReply">
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
            size="icon-sm"
            :pressed="false"
            :disabled="isGenerating"
            :aria-label="$t('replyBox.generateReply')"
            @click="emit('generateReply')"
          >
            <IconProgressActivity v-if="isGenerating" class="animate-spin" />
            <IconAutoAwesome v-else />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('replyBox.generateReply') }}</TooltipContent>
      </Tooltip>
    </div>
    <div class="ml-auto flex items-center rounded-md shadow-sm">
      <Button
        class="h-8 max-md:h-11 px-4"
        @click="handleSend"
        :disabled="!enableSend"
        :isLoading="isSending"
        v-if="showSendButton"
      >
        {{ $t('globals.messages.send') }}
      </Button>
    </div>
  </div>
</template>

<script setup>
const ICON_BUTTON_CLASS =
  'border-border/70 bg-background text-muted-foreground shadow-none max-md:size-11'
const CHAT_ICON_BUTTON_CLASS =
  'shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground'

import { ref, computed, defineAsyncComponent } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { Button } from '@shared-ui/components/ui/button'
import { Toggle } from '@shared-ui/components/ui/toggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconAttachFile from '~icons/material-symbols/attach-file-outline-rounded'
import IconAutoAwesome from '~icons/material-symbols/auto-awesome-outline-rounded'
import IconBolt from '~icons/material-symbols/bolt-outline-rounded'
import IconChatBubble from '~icons/material-symbols/chat-bubble-outline-rounded'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconHeadphones from '~icons/material-symbols/headphones-outline-rounded'
import IconMic from '~icons/material-symbols/mic-outline-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-outline-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import IconStickyNote2 from '~icons/material-symbols/sticky-note-2-outline-rounded'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenuSeparator
} from '@shared-ui/components/ui/dropdown-menu'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { ATTACH_KINDS, WHATSAPP_MEDIA_ACCEPT } from '@main/features/conversation/whatsappMedia'
import { MACROS_COMMAND, useCommandPalette } from '@main/features/command/useCommandPalette'
import VoiceRecorder from '@main/features/conversation/voice/VoiceRecorder.vue'

const EmojiPicker = defineAsyncComponent(async () => {
  const [mod] = await Promise.all([import('vue3-emoji-picker'), import('vue3-emoji-picker/css')])
  return mod.default
})

const attachmentInput = ref(null)
const isEmojiPickerVisible = ref(false)
const emojiPickerPointerOpened = ref(false)
const emojiPickerRef = ref(null)
const emojiTriggerRef = ref(null)
const emit = defineEmits(['emojiSelect', 'generateReply', 'toggleMessageType', 'toggleFullscreen'])

const props = defineProps({
  // 'chat' renders the WhatsApp Web style bar, the editor goes in the default slot.
  variant: {
    type: String,
    default: 'default'
  },
  pillClass: {
    type: [String, Array, Object],
    default: ''
  },
  isPrivateNote: Boolean,
  canToggleMessageType: Boolean,
  isFullscreen: Boolean,
  isWhatsApp: Boolean,
  showWhatsAppTemplate: Boolean,
  isSending: Boolean,
  isGenerating: Boolean,
  enableSend: Boolean,
  handleSend: Function,
  showSendButton: {
    type: Boolean,
    default: true
  },
  showGenerateReply: {
    type: Boolean,
    default: true
  },
  handleFileUpload: Function,
  handleInlineImageUpload: Function,
  // The chat bar records voice messages when the browser can and nothing is typed or attached.
  canRecordVoice: Boolean,
  isEmpty: Boolean,
  // Sends a recorded voice message; resolves to false when it could not.
  sendVoice: Function
})

const voiceOpen = ref(false)
const showMic = computed(
  () => props.canRecordVoice && !!props.sendVoice && props.isEmpty && !props.isSending && !props.isGenerating
)

onClickOutside(
  emojiPickerRef,
  () => {
    isEmojiPickerVisible.value = false
  },
  { ignore: [emojiTriggerRef] }
)

// The chat bar's menu picks the kind of file; the other buttons take any file the channel allows.
const pickKind = ref('')

const acceptFor = (kind) => {
  const kinds = ATTACH_KINDS[kind]
  if (kinds) return props.isWhatsApp ? kinds.whatsapp : kinds.other
  return props.isWhatsApp ? WHATSAPP_MEDIA_ACCEPT : undefined
}

const triggerFileUpload = (kind) => {
  const input = attachmentInput.value
  if (!input) return
  pickKind.value = typeof kind === 'string' ? kind : ''
  // Set now, not on the next render: the picker opens with the list the input has at the click.
  const accept = acceptFor(pickKind.value)
  if (accept) input.setAttribute('accept', accept)
  else input.removeAttribute('accept')
  // Clear the value to allow the same file to be uploaded again.
  input.value = ''
  input.click()
}

const toggleEmojiPicker = (event) => {
  emojiPickerPointerOpened.value = event.detail > 0
  isEmojiPickerVisible.value = !isEmojiPickerVisible.value
}

const emitter = useEmitter()
const palette = useCommandPalette()

const attachmentAccept = computed(() => acceptFor(pickKind.value))

const openMacroPicker = () => {
  palette.openPalette({ parent: MACROS_COMMAND })
}

const openTemplatePicker = () => {
  emitter.emit(EMITTER_EVENTS.WHATSAPP_TEMPLATE_PICKER_OPEN)
}

function onSelectEmoji(emoji) {
  emit('emojiSelect', emoji.i)
}
</script>
