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
    <div
      class="relative flex min-h-11 min-w-0 flex-1 items-end gap-0.5 rounded-3xl bg-card px-1.5 py-1 shadow-sm max-md:min-h-12"
      :class="pillClass"
    >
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
                <Plus class="!size-5 transition-transform" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{{ $t('globals.terms.more') }}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="top" align="start" :side-offset="10" class="min-w-56">
          <DropdownMenuItem class="gap-2" @click="triggerFileUpload">
            <Paperclip class="size-4 text-muted-foreground" />
            {{ $t('globals.messages.attachFile') }}
          </DropdownMenuItem>
          <DropdownMenuItem v-if="showWhatsAppTemplate" class="gap-2" @click="openTemplatePicker">
            <WhatsAppIcon class="size-4 text-muted-foreground" />
            {{ $t('globals.messages.sendTemplate') }}
          </DropdownMenuItem>
          <DropdownMenuItem class="gap-2" @click="openMacroPicker">
            <Zap class="size-4 text-muted-foreground" />
            {{ $t('actions.applyMacro') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="showGenerateReply"
            class="gap-2"
            :disabled="isGenerating"
            @click="emit('generateReply')"
          >
            <Sparkles class="size-4 text-muted-foreground" />
            {{ $t('replyBox.generateReply') }}
          </DropdownMenuItem>
          <DropdownMenuSeparator v-if="canToggleMessageType || showSendButton" />
          <DropdownMenuItem
            v-if="canToggleMessageType"
            class="gap-2"
            :disabled="isGenerating"
            @click="emit('toggleMessageType')"
          >
            <component
              :is="isPrivateNote ? MessageSquare : StickyNote"
              class="size-4 text-muted-foreground"
            />
            {{ isPrivateNote ? $t('globals.terms.reply', 1) : $t('globals.terms.privateNote', 1) }}
          </DropdownMenuItem>
          <DropdownMenuSub v-if="showSendButton">
            <DropdownMenuSubTrigger :disabled="!enableSend" class="gap-2">
              <CircleCheck class="size-4 text-muted-foreground" />
              {{ $t('replyBox.sendAndSetAs') }}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem
                v-for="status in conversationStore.statusOptionsNoSnooze"
                :key="status.value"
                @click="handleSendAndSetStatus(status.name)"
              >
                {{ status.label }}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem class="gap-2" @click="emit('toggleFullscreen')">
            <Maximize2 class="size-4 text-muted-foreground" />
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
            <Smile class="!size-5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.addEmoji') }}</TooltipContent>
      </Tooltip>
      <div class="min-w-0 flex-1 self-center px-1.5 py-1.5">
        <slot />
      </div>
      <Loader2
        v-if="isGenerating"
        class="mb-2.5 mr-1 size-4 shrink-0 animate-spin text-muted-foreground"
      />
      <Button
        v-if="showSendButton"
        type="button"
        size="icon"
        class="size-9 shrink-0 rounded-full shadow-none transition-opacity max-md:size-10 disabled:opacity-40"
        :aria-label="$t('globals.messages.send')"
        :disabled="!enableSend"
        :isLoading="isSending"
        @click="handleSend"
      >
        <SendHorizontal class="!size-[18px]" />
      </Button>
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
            :aria-label="$t('globals.messages.attachFile')"
            @click="triggerFileUpload"
            :pressed="false"
          >
            <Paperclip class="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.attachFile') }}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
            :aria-label="$t('globals.messages.addEmoji')"
            ref="emojiTriggerRef"
            @click="toggleEmojiPicker"
            :pressed="isEmojiPickerVisible"
          >
            <Smile class="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('globals.messages.addEmoji') }}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Toggle
            :class="[ICON_BUTTON_CLASS, 'md:hidden']"
            variant="outline"
            :aria-label="$t('actions.applyMacro')"
            @click="openMacroPicker"
            :pressed="false"
          >
            <Zap class="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('actions.applyMacro') }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="showWhatsAppTemplate">
        <TooltipTrigger as-child>
          <Toggle
            :class="ICON_BUTTON_CLASS"
            variant="outline"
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
            :pressed="false"
            :disabled="isGenerating"
            :aria-label="$t('replyBox.generateReply')"
            @click="emit('generateReply')"
          >
            <Loader2 v-if="isGenerating" class="h-4 w-4 animate-spin" />
            <Sparkles v-else class="h-4 w-4" />
          </Toggle>
        </TooltipTrigger>
        <TooltipContent>{{ $t('replyBox.generateReply') }}</TooltipContent>
      </Tooltip>
    </div>
    <div class="ml-auto flex items-center rounded-md shadow-sm">
      <Button
        class="h-8 max-md:h-11 px-4 rounded-r-none"
        @click="handleSend"
        :disabled="!enableSend"
        :isLoading="isSending"
        v-if="showSendButton"
      >
        {{ $t('globals.messages.send') }}
      </Button>
      <DropdownMenu v-if="showSendButton">
        <DropdownMenuTrigger as-child>
          <Button
            class="h-8 max-md:h-11 px-2 rounded-l-none border-l border-primary-foreground/30 [&[data-state=open]>svg]:rotate-180"
            :disabled="!enableSend"
          >
            <ChevronDownIcon class="text-primary-foreground transition-transform" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{{ $t('replyBox.sendAndSetAs') }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="status in conversationStore.statusOptionsNoSnooze"
            :key="status.value"
            @click="handleSendAndSetStatus(status.name)"
          >
            {{ status.label }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </div>
</template>

<script setup>
const ICON_BUTTON_CLASS =
  'border-border/70 bg-background px-2 py-2 text-muted-foreground shadow-none max-md:min-h-11 max-md:min-w-11'
const CHAT_ICON_BUTTON_CLASS =
  'size-9 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground max-md:size-10'

import { ref, computed, defineAsyncComponent } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { Button } from '@shared-ui/components/ui/button'
import { Toggle } from '@shared-ui/components/ui/toggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import {
  Paperclip,
  Smile,
  Zap,
  ChevronDownIcon,
  Sparkles,
  Loader2,
  Plus,
  SendHorizontal,
  StickyNote,
  MessageSquare,
  CircleCheck,
  Maximize2
} from 'lucide-vue-next'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent
} from '@shared-ui/components/ui/dropdown-menu'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { useConversationStore } from '@main/stores/conversation'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { WHATSAPP_MEDIA_ACCEPT } from '@main/features/conversation/whatsappMedia'
import { MACROS_COMMAND, useCommandPalette } from '@main/features/command/useCommandPalette'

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
  handleSendAndSetStatus: Function,
  showSendButton: {
    type: Boolean,
    default: true
  },
  showGenerateReply: {
    type: Boolean,
    default: true
  },
  handleFileUpload: Function,
  handleInlineImageUpload: Function
})

onClickOutside(
  emojiPickerRef,
  () => {
    isEmojiPickerVisible.value = false
  },
  { ignore: [emojiTriggerRef] }
)

const triggerFileUpload = () => {
  if (attachmentInput.value) {
    // Clear the value to allow the same file to be uploaded again.
    attachmentInput.value.value = ''
    attachmentInput.value.click()
  }
}

const toggleEmojiPicker = (event) => {
  emojiPickerPointerOpened.value = event.detail > 0
  isEmojiPickerVisible.value = !isEmojiPickerVisible.value
}

const conversationStore = useConversationStore()
const emitter = useEmitter()
const palette = useCommandPalette()

const attachmentAccept = computed(() => (props.isWhatsApp ? WHATSAPP_MEDIA_ACCEPT : undefined))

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
