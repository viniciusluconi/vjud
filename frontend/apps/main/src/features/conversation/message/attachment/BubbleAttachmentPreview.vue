<template>
  <div class="flex flex-col gap-1">
    <MediaGrid
      v-if="groups.media.length > 0"
      :items="groups.media"
      :sticker="sticker"
      :shade="shadeMedia"
      @open="openMedia"
      @resize="emit('resize')"
    />
    <AudioAttachment
      v-for="attachment in groups.audio"
      :key="attachmentKey(attachment)"
      :attachment="attachment"
      :outgoing="outgoing"
      :avatar-url="avatarUrl"
      :avatar-name="avatarName"
      :message="message"
      @resize="emit('resize')"
    />
    <DocumentAttachment
      v-for="attachment in groups.documents"
      :key="attachmentKey(attachment)"
      :attachment="attachment"
      @open="openDocument"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import AudioAttachment from './AudioAttachment.vue'
import DocumentAttachment from './DocumentAttachment.vue'
import MediaGrid from './MediaGrid.vue'
import { attachmentKey, groupAttachments } from './attachmentKinds'
import { useConversationStore } from '@main/stores/conversation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { mediaEntry } from '@main/features/conversation/media/mediaGallery'
import { useMediaGallery } from '@main/features/conversation/media/useMediaGallery'

const props = defineProps({
  attachments: { type: Array, required: true },
  outgoing: { type: Boolean, default: false },
  // A sticker is drawn without a bubble.
  sticker: { type: Boolean, default: false },
  // The bubble draws its time over the media, so the media darkens its bottom.
  shadeMedia: { type: Boolean, default: false },
  // Whose photo a voice message shows.
  avatarUrl: { type: String, default: '' },
  avatarName: { type: String, default: '' },
  // The message the files came in and who sent it, for the document viewer's header and actions.
  message: { type: Object, default: null },
  senderName: { type: String, default: '' }
})
const emit = defineEmits(['resize'])

const groups = computed(() => groupAttachments(props.attachments))

const conversationStore = useConversationStore()
const documentViewer = useDocumentViewerStore()
const gallery = useMediaGallery()

const openDocument = (attachment) => {
  documentViewer.open({
    attachment,
    message: props.message,
    conversationUUID: conversationStore.current?.uuid || '',
    senderName: props.senderName,
    avatarUrl: props.avatarUrl,
    avatarName: props.avatarName
  })
}

// A photo or video opens in the media viewer among the conversation's others; one the gallery
// leaves out (a private note's, a sticker) pages through its own message's media.
const openMedia = (attachment) => {
  const own = groups.value.media.map((item) =>
    mediaEntry({
      attachment: item,
      message: props.message,
      senderName: props.senderName,
      avatarUrl: props.avatarUrl,
      avatarName: props.avatarName
    })
  )
  gallery.openAttachment(attachment, own)
}
</script>
