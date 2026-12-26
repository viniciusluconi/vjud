<template>
  <!-- WhatsApp's quote: a bar in the author's colour, the author, then up to three lines of the message. -->
  <component
    :is="interactive ? 'button' : 'div'"
    :type="interactive ? 'button' : undefined"
    class="chat-quote flex min-w-0 overflow-hidden rounded-[7.5px] text-left"
    :class="{ 'cursor-pointer transition-[filter] hover:brightness-[0.97] dark:hover:brightness-110': interactive }"
    :aria-label="interactive ? ariaLabel : undefined"
    @click="interactive && emit('open', quote.uuid)"
  >
    <span class="w-1 shrink-0" :style="{ backgroundColor: color }" aria-hidden="true" />
    <!-- WhatsApp's padding around a name line and up to three lines of text (82px). -->
    <span
      class="flex min-w-0 flex-1 flex-col justify-center pr-3"
      :class="[
        compact ? 'pb-2.5 pl-[11px] pt-[7px]' : 'pb-2 pl-2 pt-1',
        compact && (isVisual && !thumbnail ? 'min-h-[83px]' : 'min-h-[59px]')
      ]"
    >
      <span
        v-if="name"
        class="truncate text-[12.8px] font-medium leading-[22px]"
        :style="{ color }"
      >
        {{ name }}
      </span>
      <span
        class="flex min-w-0 items-start gap-[3px] text-[13.2px] leading-5 text-muted-foreground"
        :class="{ italic: isGone }"
      >
        <component :is="mediaIcon" v-if="mediaIcon" class="size-5 shrink-0" aria-hidden="true" />
        <span
          class="min-w-0 break-words [overflow-wrap:anywhere]"
          :class="compact ? 'line-clamp-2' : 'line-clamp-3'"
          v-html="body"
        />
      </span>
    </span>
    <!-- In the compact card the picture is cropped to an 83px square, whatever its shape. -->
    <img
      v-if="thumbnailURL"
      :src="thumbnailURL"
      alt=""
      class="shrink-0 object-cover"
      :class="compact ? 'size-[83px]' : 'max-h-[94px] w-[54px] self-stretch'"
      loading="lazy"
    />
  </component>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDescription from '~icons/material-symbols/description-outline-rounded'
import IconMic from '~icons/material-symbols/mic-outline-rounded'
import IconImage from '~icons/material-symbols/image-outline-rounded'
import IconSticker from '~icons/material-symbols/sticker-outline-rounded'
import IconVideocam from '~icons/material-symbols/videocam-outline-rounded'
import { personColor } from '@shared-ui/utils/avatar'
import { useConversationStore } from '@main/stores/conversation'
import { useUserStore } from '@main/stores/user'
import { formatWhatsAppText } from './whatsappFormat.js'
import { businessName, nonInlineAttachments, PARTICIPANT_AGENT } from './messageActions.js'
import { isPicture, isVideo } from './attachment/attachmentKinds.js'

const props = defineProps({
  quote: { type: Object, required: true },
  // Clicking the quote opens the quoted message in the chat.
  interactive: { type: Boolean, default: true },
  // Above the composer, two lines as in WhatsApp.
  compact: { type: Boolean, default: false },
  // Without it, the compact card of a picture or video keeps its 83px height, as in WhatsApp's composer.
  thumbnail: { type: Boolean, default: true }
})
const emit = defineEmits(['open'])

const { t } = useI18n()
const conversationStore = useConversationStore()
const userStore = useUserStore()

const isBusiness = computed(() => props.quote.from === PARTICIPANT_AGENT)

const name = computed(() => {
  if (isBusiness.value) {
    return businessName(
      { userID: userStore.userID, authorID: props.quote.user_id, author: props.quote.author },
      { you: t('globals.terms.you'), business: t('conversation.reactions.business') }
    )
  }
  if (props.quote.from) return conversationStore.currentContactName?.trim() || props.quote.author || ''
  return ''
})

// WhatsApp's colours: blue for your own words, and for anyone else the one of their photo's placeholder.
const color = computed(() => personColor(name.value, isBusiness.value && name.value === t('globals.terms.you')))

const MEDIA_ICONS = { image: IconImage, video: IconVideocam, audio: IconMic, sticker: IconSticker, document: IconDescription }
const isGone = computed(() => props.quote.missing || props.quote.deleted)
const mediaIcon = computed(() => (isGone.value ? null : MEDIA_ICONS[props.quote.media] || null))

const label = computed(() => {
  const { missing, deleted, text, media, file_name: fileName } = props.quote
  if (missing) return t('conversation.reply.missing')
  if (deleted) return t('conversation.message.deleted')
  if (text) return text
  if (media === 'document') return fileName || t('conversation.media.document')
  return t(media ? `conversation.media.${media}` : 'conversation.whatsapp.unsupportedPreview')
})

// The text keeps WhatsApp's *bold* and _italic_, escaped before the marks are applied.
const body = computed(() => (props.quote.text && !isGone.value ? formatWhatsAppText(label.value) : escapeHTML(label.value)))

const escapeHTML = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const isVisual = computed(() => ['image', 'video', 'sticker'].includes(props.quote.media))

// A picture or video shows a small square of itself on the right, while it is in the loaded chat.
const thumbnailURL = computed(() => {
  if (!props.thumbnail || !isVisual.value || !props.quote.uuid) return ''
  const original = conversationStore.conversationMessages?.find((m) => m.uuid === props.quote.uuid)
  const file = nonInlineAttachments(original).find((a) => isPicture(a) || isVideo(a))
  if (!file) return ''
  return isPicture(file) ? file.url : file.thumb_url || ''
})

const ariaLabel = computed(() => [name.value, label.value].filter(Boolean).join(': '))
</script>
