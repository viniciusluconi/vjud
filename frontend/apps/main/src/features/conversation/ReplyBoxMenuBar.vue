<template>
  <!-- WhatsApp Web style: one rounded bar with the add menu, emoji, the editor and a round send button. -->
  <div v-if="variant === 'chat'" class="relative flex items-end">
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
      class="chat-composer relative flex min-h-[52px] min-w-0 flex-1 flex-col rounded-b-[26px] p-1.5"
      :class="[$slots.header ? 'rounded-t-[14px]' : 'rounded-t-[26px]', pillClass]"
    >
      <div v-if="$slots.header" class="pb-1.5">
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
                class="shrink-0 [&[data-state=open]>svg]:rotate-45"
                :aria-label="$t('globals.terms.more')"
              >
                <IconAdd class="transition-transform duration-150 ease-press" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{{ $t('globals.terms.more') }}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="top" align="start" :side-offset="14">
          <!-- WhatsApp Web's attach entries in their own colours, each opening the picker on its own kind of file. -->
          <DropdownMenuItem @click="triggerFileUpload('document')">
            <IconDescription class="text-[var(--attach-purple)]" />
            {{ $t('conversation.attach.document') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="triggerFileUpload('media')">
            <IconPhotoLibrary class="text-[var(--attach-blue)]" />
            {{ $t('conversation.attach.media') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="triggerFileUpload('audio')">
            <IconHeadphones class="text-[var(--attach-orange)]" />
            {{ $t('conversation.attach.audio') }}
          </DropdownMenuItem>
          <DropdownMenuItem v-if="showWhatsAppTemplate" @click="openTemplatePicker">
            <WhatsAppIcon class="text-brand" />
            {{ $t('globals.messages.sendTemplate') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="openMacroPicker">
            <IconBolt class="text-[var(--attach-yellow)]" />
            {{ $t('actions.applyMacro') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="showGenerateReply"
            :disabled="isGenerating"
            @click="emit('generateReply')"
          >
            <IconAutoAwesomeFilled class="text-[var(--attach-purple)]" />
            {{ $t('replyBox.generateReply') }}
          </DropdownMenuItem>
          <DropdownMenuSeparator v-if="canToggleMessageType || showSendButton" />
          <DropdownMenuItem
            v-if="canToggleMessageType"
            :disabled="isGenerating"
            @click="emit('toggleMessageType')"
          >
            <component
              :is="isPrivateNote ? IconChatBubble : IconStickyNote2"
              :class="isPrivateNote ? 'text-brand' : 'text-[var(--attach-pink)]'"
            />
            {{ isPrivateNote ? $t('globals.terms.reply', 1) : $t('globals.terms.privateNote', 1) }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="emit('toggleFullscreen')">
            <IconOpenInFull class="text-[var(--attach-sky)]" />
            {{ $t('globals.terms.expand') }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EmojiButton @select="(emoji) => emit('emojiSelect', emoji)" />
      <div class="min-w-0 flex-1 self-center px-1.5 py-1.5">
        <slot />
      </div>
      <SpinnerRing
        v-if="isGenerating"
        class="mb-3 mr-1 size-4 shrink-0 text-muted-foreground"
      />
      <!-- As in WhatsApp, an empty bar offers the microphone where the send button goes. -->
      <Tooltip v-if="showMic">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0"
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
        :class="['shrink-0', { [EMPTY_SEND_CLASS]: !enableSend }]"
        :aria-label="$t('globals.messages.send')"
        :disabled="!enableSend"
        @mousedown.prevent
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
    :class="{ 'items-end': isFullscreen, 'items-center': !isFullscreen }"
  >
    <div class="flex items-center">
      <input
        type="file"
        class="hidden"
        ref="attachmentInput"
        multiple
        :accept="attachmentAccept"
        @change="handleFileUpload"
      />
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="$t('globals.messages.attachFile')"
            @click="triggerFileUpload"
          >
            <IconAttachFile />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.attachFile') }}</TooltipContent>
      </Tooltip>
      <EmojiButton @select="(emoji) => emit('emojiSelect', emoji)" />
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="md:hidden"
            :aria-label="$t('actions.applyMacro')"
            @click="openMacroPicker"
          >
            <IconBoltOutline />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('actions.applyMacro') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="showWhatsAppTemplate">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="$t('globals.messages.sendTemplate')"
            @click="openTemplatePicker"
          >
            <WhatsAppIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.sendTemplate') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="showGenerateReply">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :disabled="isGenerating"
            :aria-label="$t('replyBox.generateReply')"
            @click="emit('generateReply')"
          >
            <SpinnerRing v-if="isGenerating" />
            <IconAutoAwesome v-else />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('replyBox.generateReply') }}</TooltipContent>
      </Tooltip>
    </div>
    <div class="ml-auto flex items-center">
      <Button v-if="showSendButton" :disabled="!enableSend" @click="handleSend">
        {{ $t('globals.messages.send') }}
      </Button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Button, EMPTY_SEND_CLASS } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconAttachFile from '~icons/material-symbols/attach-file-outline-rounded'
import IconAutoAwesome from '~icons/material-symbols/auto-awesome-outline-rounded'
import IconAutoAwesomeFilled from '~icons/material-symbols/auto-awesome-rounded'
import IconBolt from '~icons/material-symbols/bolt-rounded'
import IconBoltOutline from '~icons/material-symbols/bolt-outline-rounded'
import IconChatBubble from '~icons/material-symbols/chat-rounded'
import IconDescription from '~icons/material-symbols/description-rounded'
import IconHeadphones from '~icons/material-symbols/headphones-rounded'
import IconMic from '~icons/material-symbols/mic-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import IconStickyNote2 from '~icons/material-symbols/sticky-note-2-rounded'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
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
import EmojiButton from '@main/features/emoji/EmojiButton.vue'
import VoiceRecorder from '@main/features/conversation/voice/VoiceRecorder.vue'

const attachmentInput = ref(null)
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
  // The chat bar records voice messages when the browser can and nothing is typed or attached.
  canRecordVoice: Boolean,
  isEmpty: Boolean,
  // Sends a recorded voice message; resolves to false when it could not.
  sendVoice: Function
})

const voiceOpen = ref(false)
const showMic = computed(
  () => props.canRecordVoice && !!props.sendVoice && props.isEmpty && !props.isGenerating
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

const emitter = useEmitter()
const palette = useCommandPalette()

const attachmentAccept = computed(() => acceptFor(pickKind.value))

const openMacroPicker = () => {
  palette.openPalette({ parent: MACROS_COMMAND })
}

const openTemplatePicker = () => {
  emitter.emit(EMITTER_EVENTS.WHATSAPP_TEMPLATE_PICKER_OPEN)
}
</script>
