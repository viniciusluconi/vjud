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
      :key="attachment.uuid"
      :attachment="attachment"
      :outgoing="outgoing"
      :avatar-url="avatarUrl"
      :avatar-initials="avatarInitials"
    />
    <DocumentAttachment
      v-for="attachment in groups.documents"
      :key="attachment.uuid"
      :attachment="attachment"
      @open="openDocument"
    />

    <ImageLightbox v-model="pictureViewerOpen" :images="pictures" :start-index="pictureIndex" />
    <VideoLightbox v-model="videoViewerOpen" :url="videoUrl" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import ImageLightbox from '@/components/ImageLightbox.vue'
import AudioAttachment from './AudioAttachment.vue'
import DocumentAttachment from './DocumentAttachment.vue'
import MediaGrid from './MediaGrid.vue'
import VideoLightbox from './VideoLightbox.vue'
import { groupAttachments, isPicture } from './attachmentKinds'
import { useConversationStore } from '@main/stores/conversation'
import { useDocumentViewerStore } from '@main/stores/documentViewer'

const props = defineProps({
  attachments: { type: Array, required: true },
  outgoing: { type: Boolean, default: false },
  // A sticker is drawn without a bubble.
  sticker: { type: Boolean, default: false },
  // The bubble draws its time over the media, so the media darkens its bottom.
  shadeMedia: { type: Boolean, default: false },
  // Whose photo a voice message shows.
  avatarUrl: { type: String, default: '' },
  avatarInitials: { type: String, default: '' },
  // The message the files came in and who sent it, for the document viewer's header and actions.
  message: { type: Object, default: null },
  senderName: { type: String, default: '' }
})
const emit = defineEmits(['resize'])

const groups = computed(() => groupAttachments(props.attachments))
const pictures = computed(() => groups.value.media.filter(isPicture))

const pictureViewerOpen = ref(false)
const pictureIndex = ref(0)
const videoViewerOpen = ref(false)
const videoUrl = ref('')

const conversationStore = useConversationStore()
const documentViewer = useDocumentViewerStore()

const openDocument = (attachment) => {
  documentViewer.open({
    attachment,
    message: props.message,
    conversationUUID: conversationStore.current?.uuid || '',
    senderName: props.senderName,
    avatarUrl: props.avatarUrl,
    avatarInitials: props.avatarInitials
  })
}

const openMedia = (attachment) => {
  if (!isPicture(attachment)) {
    videoUrl.value = attachment.url
    videoViewerOpen.value = true
    return
  }
  pictureIndex.value = Math.max(
    pictures.value.findIndex((picture) => picture.uuid === attachment.uuid),
    0
  )
  pictureViewerOpen.value = true
}
</script>
