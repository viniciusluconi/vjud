<template>
  <!-- The files sent to Juno: the pictures and videos, then the documents, newest first. -->
  <Spinner v-if="loading" class="pt-16" />
  <p v-else-if="failed || !files.length" class="px-8 pt-16 text-center text-sm leading-5 text-muted-foreground">
    {{ t(failed ? 'globals.messages.somethingWentWrong' : 'juno.noFiles') }}
  </p>
  <template v-else>
    <div v-if="media.length" class="grid grid-cols-3 gap-1 px-2.5 pt-1">
      <SharedMediaThumb v-for="(file, index) in media" :key="file.uuid" :file="{ attachment: file }" @open="openMedia(index)" />
    </div>
    <h3 v-if="media.length && docs.length" :class="PANEL_HEADING_CLASS">{{ t('conversation.sidebar.docsTab') }}</h3>
    <ul v-if="docs.length" class="space-y-2 px-5 py-1">
      <li v-for="file in docs" :key="file.uuid">
        <AudioAttachment v-if="isAudio(file)" :attachment="file" outgoing />
        <DocumentAttachment v-else :attachment="file" class="!w-full" @open="documentViewer.open(entry(file))" />
      </li>
    </ul>
  </template>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Spinner } from '@shared-ui/components/ui/spinner'
import api from '@main/api'
import { mediaEntry } from '@main/features/conversation/media/mediaGallery'
import AudioAttachment from '@main/features/conversation/message/attachment/AudioAttachment.vue'
import DocumentAttachment from '@main/features/conversation/message/attachment/DocumentAttachment.vue'
import { isAudio, isPicture, isVideo } from '@main/features/conversation/message/attachment/attachmentKinds'
import { PANEL_HEADING_CLASS } from '@main/features/conversation/sidebar/panelStyles'
import SharedMediaThumb from '@main/features/conversation/sidebar/SharedMediaThumb.vue'
import { useDocumentViewerStore } from '@main/stores/documentViewer'
import { useMediaViewerStore } from '@main/stores/mediaViewer'

const { t } = useI18n()
const mediaViewer = useMediaViewerStore()
const documentViewer = useDocumentViewerStore()

const files = ref([])
const loading = ref(true)
const failed = ref(false)
const media = computed(() => files.value.filter((file) => isPicture(file) || isVideo(file)))
const docs = computed(() => files.value.filter((file) => !isPicture(file) && !isVideo(file)))

onMounted(async () => {
  try {
    files.value = (await api.getJunoFiles()).data.data || []
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})

const entry = (file) =>
  mediaEntry({
    attachment: file,
    message: { uuid: file.message_uuid, created_at: file.created_at, type: 'outgoing', content: '', attachments: [file] },
    senderName: t('globals.terms.you')
  })
// The viewer goes from the oldest to the newest.
const openMedia = (index) =>
  mediaViewer.open(media.value.map(entry).reverse(), media.value.length - 1 - index)
</script>
