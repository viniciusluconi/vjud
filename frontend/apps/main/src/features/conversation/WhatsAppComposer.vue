<template>
  <div>
    <div
      v-if="messageType !== 'private_note' && !windowOpen && linkedBlocked"
      :class="NOTICE_CLASS"
      role="alert"
    >
      <div class="flex min-w-0 items-start gap-3">
        <IconGppMaybe class="size-5 shrink-0 text-destructive" aria-hidden="true" />
        <div class="space-y-0.5">
          <p class="font-semibold">{{ $t('conversation.whatsapp.linkedBlocked.title') }}</p>
          <p v-for="line in linkedBlockedLines" :key="line" class="text-muted-foreground">{{ line }}</p>
        </div>
      </div>
      <Button size="sm" variant="secondary" class="shrink-0" @click="openTemplatePicker">
        {{ $t('globals.messages.sendTemplate') }}
      </Button>
    </div>
    <div
      v-else-if="messageType !== 'private_note' && !windowOpen && linkedReady"
      :class="NOTICE_CLASS"
    >
      <div class="flex min-w-0 items-start gap-3">
        <IconSmartphone class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p>{{ $t('conversation.whatsapp.windowClosed.linkedDevice') }}</p>
      </div>
      <Button size="sm" variant="secondary" class="shrink-0" @click="openTemplatePicker">
        {{ $t('globals.messages.sendTemplate') }}
      </Button>
    </div>
    <div
      v-else-if="messageType !== 'private_note' && !windowOpen"
      :class="NOTICE_CLASS"
    >
      <div class="flex min-w-0 items-start gap-3">
        <IconWarning class="size-5 shrink-0 text-destructive" aria-hidden="true" />
        <p class="font-semibold">{{ $t('conversation.whatsapp.windowClosed.title') }}</p>
      </div>
      <Button size="sm" variant="secondary" class="shrink-0" @click="openTemplatePicker">
        {{ $t('globals.messages.sendTemplate') }}
      </Button>
    </div>
    <div
      v-else-if="messageType !== 'private_note' && windowClosingSoon"
      :class="NOTICE_CLASS"
    >
      <div class="flex min-w-0 items-start gap-3">
        <IconLightbulb class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p>{{ $t('conversation.whatsapp.windowClosing', { time: windowExpiresIn }) }}</p>
      </div>
    </div>

    <ReplyBox v-model:messageType="messageType" />

    <Dialog v-model:open="pickerOpen">
      <DialogContent class="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{{ $t('globals.messages.sendTemplate') }}</DialogTitle>
        </DialogHeader>

        <WhatsAppTemplatePicker
          :approved-templates="approvedTemplates"
          :selected-template="selectedTemplate"
          :template-params="templateParams"
          :placeholders="placeholders"
          :url-button-params="urlButtonParams"
          :rendered-preview="renderedPreview"
          :needs-document="needsDocument"
          :document="templateDocument"
          :is-fetching="isFetchingTemplates"
          autofocus
          @pick="pickTemplate"
          @back="selectedTemplate = null"
          @update:param="(key, v) => (templateParams[key] = v)"
          @update:document="(v) => (templateDocument = v)"
        />

        <DialogFooter v-if="selectedTemplate">
          <Button variant="outline" @click="pickerOpen = false" :disabled="isSending">
            {{ $t('globals.messages.cancel') }}
          </Button>
          <Button :is-loading="isSending" :disabled="isSending || !allParamsFilled" @click="sendTemplate">
            {{ $t('globals.messages.send') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconGppMaybe from '~icons/material-symbols/gpp-maybe-outline-rounded'
import IconLightbulb from '~icons/material-symbols/lightbulb-outline-rounded'
import IconSmartphone from '~icons/material-symbols/mobile-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import ReplyBox from './ReplyBox.vue'
import WhatsAppTemplatePicker from './WhatsAppTemplatePicker.vue'
import { useConversationStore } from '@main/stores/conversation'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { WHATSAPP_WINDOW_MS as WINDOW_MS, whatsAppWindowInboundAt } from './whatsappTemplate.js'
import { useWhatsAppTemplatePicker } from './useWhatsAppTemplatePicker.js'
import { useWhatsAppLinkedStatus } from './useWhatsAppLinkedReady.js'
import { isLinkedBlocked, linkedBlockLines } from './whatsappLinkedBlock.js'
import { formatMessageTimestamp } from '@shared-ui/utils/datetime.js'

// A notice over the wallpaper, on the same surface as the composer under it.
const NOTICE_CLASS =
  'mx-3 mb-2 flex items-center justify-between gap-3 rounded-2xl bg-[var(--chat-composer)] px-4 py-3 text-sm leading-5 shadow-composer max-sm:flex-wrap'

const CLOSING_SOON_MS = 4 * 60 * 60 * 1000

const { t } = useI18n()
const conversationStore = useConversationStore()
const emitter = useEmitter()
const messageType = ref('reply')

const nowTick = ref(Date.now())
let tickerHandle = setInterval(() => {
  nowTick.value = Date.now()
}, 60_000)
onBeforeUnmount(() => {
  if (tickerHandle) {
    clearInterval(tickerHandle)
    tickerHandle = null
  }
})

const lastInboundAt = computed(() => whatsAppWindowInboundAt(conversationStore.current))

const windowRemainingMs = computed(() => {
  const ts = lastInboundAt.value
  if (!ts) return 0
  return WINDOW_MS - (nowTick.value - ts)
})

const windowOpen = computed(() => windowRemainingMs.value > 0)

// Outside the window a linked device of the WhatsApp Business app still sends free-form replies,
// unless the number shows signs of a restriction: then only a template goes out.
const linkedStatus = useWhatsAppLinkedStatus(() => conversationStore.current?.inbox_id)
const linkedReady = computed(() => linkedStatus.value.ready)
const linkedBlocked = computed(() => isLinkedBlocked(linkedStatus.value))
const linkedBlockedLines = computed(() =>
  linkedBlockLines(linkedStatus.value, t, formatMessageTimestamp)
)

const windowClosingSoon = computed(
  () => windowOpen.value && windowRemainingMs.value <= CLOSING_SOON_MS
)

const windowExpiresIn = computed(() => {
  const remainingMs = windowRemainingMs.value
  if (remainingMs <= 0) return ''
  const hours = Math.floor(remainingMs / (60 * 60 * 1000))
  const minutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000))
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
})

const {
  selectedTemplate,
  templateParams,
  templateDocument,
  needsDocument,
  templateAttachments,
  approvedTemplates,
  placeholders,
  urlButtonParams,
  allParamsFilled,
  renderedPreview,
  isFetchingTemplates,
  pickTemplate,
  fetchTemplates,
} = useWhatsAppTemplatePicker()

const pickerOpen = ref(false)
const isSending = ref(false)

watch(
  () => conversationStore.current?.uuid,
  () => {
    pickerOpen.value = false
    selectedTemplate.value = null
  }
)

watch(messageType, (type) => {
  if (type !== 'private_note') return
  pickerOpen.value = false
  selectedTemplate.value = null
})

const openTemplatePicker = async () => {
  if (messageType.value === 'private_note') return
  pickerOpen.value = true
  await fetchTemplates(conversationStore.current?.inbox_id)
}

emitter.on(EMITTER_EVENTS.WHATSAPP_TEMPLATE_PICKER_OPEN, openTemplatePicker)
onBeforeUnmount(() => {
  emitter.off(EMITTER_EVENTS.WHATSAPP_TEMPLATE_PICKER_OPEN, openTemplatePicker)
})

const sendTemplate = async () => {
  if (!selectedTemplate.value) return
  const convUUID = conversationStore.current?.uuid
  if (!convUUID) return

  try {
    isSending.value = true
    await api.sendMessage(convUUID, {
      sender_type: 'agent',
      private: false,
      message: '',
      whatsapp_template_id: selectedTemplate.value.id,
      whatsapp_template_params: { ...templateParams },
      attachments: templateAttachments.value
    })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('conversation.whatsapp.templateSent')
    })
    pickerOpen.value = false
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    isSending.value = false
  }
}
</script>
