<template>
  <ImageLightbox
    v-model="sharedMedia.pictureViewer.open"
    :images="sharedMedia.pictureViewer.images"
    :start-index="sharedMedia.pictureViewer.index"
  />
  <VideoLightbox v-model="sharedMedia.videoViewer.open" :url="sharedMedia.videoViewer.url" />
</template>

<script setup>
// The photo and video viewers for files opened from the contact panel.
import ImageLightbox from '@main/components/ImageLightbox.vue'
import VideoLightbox from '@main/features/conversation/message/attachment/VideoLightbox.vue'
import { useSharedMediaStore } from '@main/stores/sharedMedia'

const sharedMedia = useSharedMediaStore()
</script>
