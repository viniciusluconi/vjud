<template>
  <!-- WhatsApp Web's composer: add, emoji, the text and, at its end, the microphone, send or stop. -->
  <div class="shrink-0 px-2 pb-2 pt-1 md:px-3 md:pb-3" @keydown.escape.exact="replyTo = null">
    <input ref="fileInput" type="file" class="hidden" multiple @change="handleFileUpload" />
    <div
      class="chat-composer relative flex min-h-[52px] min-w-0 flex-col rounded-b-[26px] p-1.5"
      :class="replyTo || hasFiles ? 'rounded-t-[14px]' : 'rounded-t-[26px]'"
    >
      <JunoComposerMenu :id="menuId" :menu="menu" />
      <div v-if="replyTo" class="flex items-center gap-1 pb-1.5">
        <JunoQuote :quote="{ uuid: replyTo.uuid, role: replyTo.role, text: replyTo.content }" compact class="flex-1" @open="(uuid) => emit('jump', uuid)" />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="shrink-0"
          :aria-label="t('conversation.reply.cancel')"
          @click="replyTo = null"
        >
          <IconClose aria-hidden="true" />
        </Button>
      </div>
      <ReplyBoxAttachmentPreview
        v-if="hasFiles"
        class="px-1.5 pb-1.5"
        :attachments="mediaFiles"
        :uploading-files="uploadingFiles"
        :on-delete="handleFileDelete"
      />
      <div class="flex min-w-0 items-end">
        <VoiceRecorder v-if="recording" :send="sendVoice" @close="recording = false" />
        <div v-show="!recording" class="contents">
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger as-child>
                <DropdownMenuTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class="shrink-0 [&[data-state=open]>svg]:rotate-45"
                    :aria-label="t('globals.messages.attachFile')"
                  >
                    <IconAdd class="transition-transform duration-150 ease-press" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>{{ t('globals.messages.attachFile') }}</TooltipContent>
            </Tooltip>
            <DropdownMenuContent side="top" align="start" :side-offset="14">
              <DropdownMenuItem v-for="kind in ATTACH" :key="kind.key" @select="pickFiles(kind.accept)">
                <component :is="kind.icon" :class="kind.color" aria-hidden="true" />
                {{ t(`conversation.attach.${kind.key}`) }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <EmojiButton @select="insert" />
          <textarea
            ref="inputEl"
            v-model="store.draft"
            rows="1"
            class="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2 text-base leading-6 outline-none placeholder:text-muted-foreground lg:text-[15px]"
            :placeholder="t(isMobile ? 'globals.terms.typeMessage' : 'juno.placeholder')"
            :aria-label="t('globals.terms.typeMessage')"
            aria-autocomplete="list"
            :aria-controls="menu.items.value.length ? menuId : undefined"
            :aria-activedescendant="menu.items.value.length ? `${menuId}-${menu.selected.value}` : undefined"
            @keydown="menu.onKeydown"
            @keydown.enter.exact="onEnter"
            @input="menu.follow"
            @keyup="menu.follow"
            @click="menu.follow"
            @focus="onFocus"
            @blur="menu.focused.value = false"
            @paste="onPaste"
          />
          <Tooltip v-if="canStop">
            <TooltipTrigger as-child>
              <Button type="button" size="icon" class="shrink-0" :aria-label="t('juno.stop')" @click="stop">
                <IconStopFilled aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t('juno.stop') }}</TooltipContent>
          </Tooltip>
          <Tooltip v-else-if="isEmpty && canRecord && !sending">
            <TooltipTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="shrink-0"
                :aria-label="t('conversation.voice.record')"
                @click="recording = true"
              >
                <IconMic aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t('conversation.voice.record') }}</TooltipContent>
          </Tooltip>
          <Button
            v-else
            type="button"
            variant="send"
            size="icon"
            :class="['shrink-0', { [EMPTY_SEND_CLASS]: !sending }]"
            :aria-label="t('globals.messages.send')"
            :disabled="isEmpty || isUploading || sending"
            :is-loading="sending"
            @click="submit"
          >
            <JunoSendIcon />
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onDeactivated, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useElementSize } from '@vueuse/core'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDescription from '~icons/material-symbols/description-rounded'
import IconHeadphones from '~icons/material-symbols/headphones-rounded'
import IconMic from '~icons/material-symbols/mic-outline-rounded'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-rounded'
import IconStopFilled from '~icons/material-symbols/stop-rounded'
import { Button, EMPTY_SEND_CLASS } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useIsMobile } from '@shared-ui/composables'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { useFileUpload } from '@main/composables/useFileUpload'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import EmojiButton from '@main/features/emoji/EmojiButton.vue'
import ReplyBoxAttachmentPreview from '@main/features/conversation/message/attachment/ReplyBoxAttachmentPreview.vue'
import VoiceRecorder from '@main/features/conversation/voice/VoiceRecorder.vue'
import { canRecordVoice } from '@main/features/conversation/voice/useVoiceRecorder'
import { useJunoStore } from '@main/stores/juno'
import JunoComposerMenu from './JunoComposerMenu.vue'
import JunoQuote from './JunoQuote.vue'
import JunoSendIcon from './JunoSendIcon.vue'
import { mentionsIn } from './composerMenu'
import { useComposerMenu } from './useComposerMenu'

const MAX_INPUT_PX = 160
const ATTACH = [
  { key: 'document', icon: IconDescription, color: 'text-[var(--attach-purple)]', accept: '' },
  { key: 'media', icon: IconPhotoLibrary, color: 'text-[var(--attach-blue)]', accept: 'image/*,video/*' },
  { key: 'audio', icon: IconHeadphones, color: 'text-[var(--attach-orange)]', accept: 'audio/*' }
]

// The message being answered, or null.
const replyTo = defineModel('replyTo', { type: Object, default: null })
const emit = defineEmits(['sent', 'jump'])

const { t } = useI18n()
const emitter = useEmitter()
const isMobile = useIsMobile()
const store = useJunoStore()
const {
  mediaFiles, uploadingFiles, isUploading, upload, uploadFiles, handleFileUpload, handleFileDelete, setMediaFiles
} = useFileUpload({ linkedModel: 'juno' })

const inputEl = ref(null)
const fileInput = ref(null)
const recording = ref(false)
const sending = ref(false)

const menuId = useId()
const { draft, draftMentions } = storeToRefs(store)
const menu = useComposerMenu({ inputEl, draft, mentions: draftMentions })
const onFocus = () => {
  menu.focused.value = true
  menu.follow()
}

const canRecord = canRecordVoice()
const hasFiles = computed(() => mediaFiles.value.length + uploadingFiles.value.length > 0)
const isEmpty = computed(() => !store.draft.trim() && !hasFiles.value)
const canStop = computed(() => store.working && isEmpty.value)

const toastError = (error) =>
  emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })

const autosize = async () => {
  await nextTick()
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`
}
// A narrower conversation breaks the text into more lines.
const { width: inputWidth } = useElementSize(inputEl)
watch([() => store.draft, inputWidth], autosize)

const focus = () => !isMobile.value && inputEl.value?.focus()
onMounted(() => {
  autosize()
  focus()
})
// The microphone does not stay on behind another page.
onDeactivated(() => (recording.value = false))
// Answering a message puts the cursor in the box, as WhatsApp does.
watch(() => replyTo.value?.uuid, (uuid) => uuid && inputEl.value?.focus())

const insert = async (text) => {
  const el = inputEl.value
  const { selectionStart: start, selectionEnd: end } = el
  store.draft = store.draft.slice(0, start) + text + store.draft.slice(end)
  await nextTick()
  el.setSelectionRange(start + text.length, start + text.length)
  menu.follow()
}

const pickFiles = (accept) => {
  fileInput.value.accept = accept
  // The same file can be picked again.
  fileInput.value.value = ''
  fileInput.value.click()
}

const onPaste = (event) => {
  const files = [...(event.clipboardData?.files || [])]
  if (!files.length) return
  event.preventDefault()
  uploadFiles(files)
}

// The quote goes with the message at once, and comes back when the message does not go.
const post = async (message) => {
  const quote = replyTo.value
  replyTo.value = null
  try {
    await store.send({ ...message, replyTo: quote?.uuid })
    emit('sent')
    return true
  } catch (error) {
    replyTo.value ??= quote
    toastError(error)
    return false
  }
}

const submit = async () => {
  if (isEmpty.value || isUploading.value || sending.value) return
  const content = store.draft.trim()
  const files = mediaFiles.value
  const mentions = mentionsIn(content, store.draftMentions)
  // What is typed or attached from here on is the next message.
  store.draft = ''
  store.draftMentions = []
  setMediaFiles([])
  sending.value = true
  focus()
  if (!(await post({ content, mentions, attachments: files.map((file) => file.id) }))) {
    store.draft = [content, store.draft].filter(Boolean).join('\n')
    store.draftMentions = [...mentions, ...store.draftMentions]
    setMediaFiles([...files, ...mediaFiles.value])
  }
  sending.value = false
}

// Enter sends on a computer; on a phone it starts a new line, as in WhatsApp.
const onEnter = (event) => {
  // The list open over the box took it.
  if (isMobile.value || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  submit()
}

// The recorder hands over a promise of the file, null when nothing was recorded, and keeps the recording when this
// resolves to false.
const sendVoice = async (recording) => {
  const file = await recording
  if (!file) return
  const uploaded = await upload(file)
  return !!uploaded && post({ content: '', attachments: [uploaded.id], voice: true })
}

const stop = () => store.stop().catch(toastError)

/** Begins a message with a command, by its key, and leaves the cursor after it. */
const startCommand = async (key) => {
  await store.loadCommands()
  const command = store.commands.find((one) => one.key === key)
  if (!command) return
  const text = `/${command.name} `
  // What was being written becomes what the command is about.
  await menu.write({ text: text + store.draft.replace(/^\s*\/\S*\s*/, ''), caret: text.length })
}

defineExpose({ focus, uploadFiles, startCommand })
</script>
