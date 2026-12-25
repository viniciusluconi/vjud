<template>
  <!-- WhatsApp Web's composer: add, emoji, the text and, at its end, the microphone, send or stop. -->
  <div class="shrink-0 px-2 pb-2 pt-1 md:px-3 md:pb-3" @keydown.escape.exact="replyTo && emit('cancelReply')">
    <input ref="fileInput" type="file" class="hidden" multiple @change="handleFileUpload" />
    <div
      class="relative flex min-h-[52px] min-w-0 flex-col bg-card p-1.5 shadow-[0_1px_6px_rgb(0_0_0/0.12)]"
      :class="replyTo || hasFiles ? 'rounded-[20px]' : 'rounded-[26px]'"
    >
      <div v-if="replyTo" class="flex items-center gap-1 pb-1.5">
        <JunoQuote :quote="{ uuid: replyTo.uuid, role: replyTo.role, text: replyTo.content }" compact class="flex-1" @open="(uuid) => emit('jump', uuid)" />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="shrink-0"
          :aria-label="t('conversation.reply.cancel')"
          @click="emit('cancelReply')"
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
                    <IconAdd class="transition-transform" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>{{ t('globals.messages.attachFile') }}</TooltipContent>
            </Tooltip>
            <DropdownMenuContent side="top" align="start" :side-offset="10">
              <DropdownMenuItem v-for="kind in ATTACH" :key="kind.key" @select="pickFiles(kind.accept)">
                <component :is="kind.icon" aria-hidden="true" />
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
            :placeholder="t('globals.terms.typeMessage')"
            :aria-label="t('globals.terms.typeMessage')"
            @keydown.enter.exact="onEnter"
            @paste="onPaste"
          />
          <Tooltip v-if="canStop">
            <TooltipTrigger as-child>
              <Button type="button" size="icon" class="shrink-0 shadow-none" :aria-label="t('juno.stop')" @click="stop">
                <IconStopFilled aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t('juno.stop') }}</TooltipContent>
          </Tooltip>
          <Tooltip v-else-if="isEmpty && canRecord">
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
            size="icon"
            class="shrink-0 shadow-none transition-colors disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-100"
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
import { computed, nextTick, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import IconAdd from '~icons/material-symbols/add-outline'
import IconClose from '~icons/material-symbols/close-outline'
import IconDescription from '~icons/material-symbols/description-outline'
import IconHeadphones from '~icons/material-symbols/headphones-outline'
import IconMic from '~icons/material-symbols/mic-outline'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-outline'
import IconStopFilled from '~icons/material-symbols/stop'
import { Button } from '@shared-ui/components/ui/button'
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
import JunoQuote from './JunoQuote.vue'
import JunoSendIcon from './JunoSendIcon.vue'

const MAX_INPUT_PX = 160
const ATTACH = [
  { key: 'document', icon: IconDescription, accept: '' },
  { key: 'media', icon: IconPhotoLibrary, accept: 'image/*,video/*' },
  { key: 'audio', icon: IconHeadphones, accept: 'audio/*' }
]

const props = defineProps({
  // The message being answered, or null.
  replyTo: { type: Object, default: null }
})
const emit = defineEmits(['cancelReply', 'sent', 'jump'])

const { t } = useI18n()
const emitter = useEmitter()
const isMobile = useIsMobile()
const store = useJunoStore()
const {
  mediaFiles, uploadingFiles, isUploading, upload, uploadFiles, handleFileUpload, handleFileDelete, clearMediaFiles
} = useFileUpload({ linkedModel: 'juno' })

const inputEl = ref(null)
const fileInput = ref(null)
const recording = ref(false)
const sending = ref(false)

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
watch(() => props.replyTo?.uuid, (uuid) => uuid && inputEl.value?.focus())

const insert = async (text) => {
  const el = inputEl.value
  const { selectionStart: start, selectionEnd: end } = el
  store.draft = store.draft.slice(0, start) + text + store.draft.slice(end)
  await nextTick()
  el.setSelectionRange(start + text.length, start + text.length)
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

const post = async (message) => {
  await store.send({ ...message, replyTo: props.replyTo?.uuid })
  emit('sent')
}

const submit = async () => {
  if (isEmpty.value || isUploading.value || sending.value) return
  sending.value = true
  try {
    await post({ content: store.draft.trim(), attachments: mediaFiles.value.map((file) => file.id) })
    store.draft = ''
    clearMediaFiles()
  } catch (error) {
    toastError(error)
  } finally {
    sending.value = false
    focus()
  }
}

// Enter sends on a computer; on a phone it starts a new line, as in WhatsApp.
const onEnter = (event) => {
  if (isMobile.value || event.isComposing) return
  event.preventDefault()
  submit()
}

// The recorder keeps what it recorded when this resolves to false.
const sendVoice = async (file) => {
  const uploaded = await upload(file)
  if (!uploaded) return false
  try {
    await post({ content: '', attachments: [uploaded.id] })
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

const stop = () => store.stop().catch(toastError)

defineExpose({ focus, uploadFiles })
</script>
