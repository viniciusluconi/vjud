<template>
  <button
    type="button"
    class="relative block size-full overflow-hidden rounded-[6px] bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    :aria-label="video ? t('conversation.media.playVideo') : item.name"
    data-status-ignore
    @click="emit('open', item)"
  >
    <span
      v-if="failed"
      class="flex size-full flex-col items-center justify-center gap-1 p-2 text-muted-foreground"
    >
      <IconHideImage class="size-6" />
      <span class="max-w-full truncate text-xs">{{ item.name }}</span>
    </span>
    <img
      v-else-if="!video"
      :src="item.url"
      :alt="item.name"
      class="size-full object-cover"
      loading="lazy"
      decoding="async"
      draggable="false"
      @load="onPictureLoad"
      @error="failed = true"
    />
    <!-- The first frame stands in for a poster; the video plays in the viewer. -->
    <video
      v-else
      :src="`${item.url}#t=0.1`"
      class="pointer-events-none size-full object-cover"
      preload="metadata"
      muted
      playsinline
      disablepictureinpicture
      tabindex="-1"
      @loadedmetadata="onVideoMetadata"
      @error="failed = true"
    />

    <span
      v-if="shade || playable"
      class="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/50 to-transparent"
    />
    <span
      v-if="playable || item.uploading"
      class="absolute left-1/2 top-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white"
    >
      <SpinnerRing v-if="item.uploading" class="size-8" />
      <IconPlayArrowFilled v-else class="size-5 translate-x-px" />
    </span>
    <span
      v-if="playable && duration"
      class="chat-media-meta absolute bottom-1.5 left-2 flex items-center gap-1 text-[11px] leading-4 text-white"
    >
      <IconVideocam class="size-3.5" />
      {{ duration }}
    </span>
    <span
      v-if="extra > 0"
      class="absolute inset-0 flex items-center justify-center bg-black/50 text-3xl font-light text-white"
    >
      +{{ extra }}
    </span>
  </button>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconHideImage from '~icons/material-symbols/hide-image-outline-rounded'
import IconPlayArrowFilled from '~icons/material-symbols/play-arrow-rounded'
import IconVideocam from '~icons/material-symbols/videocam-outline-rounded'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
import { formatDuration, isVideo } from './attachmentKinds'

const props = defineProps({
  item: { type: Object, required: true },
  // Darken the bottom so the time drawn over it stays legible.
  shade: { type: Boolean, default: false },
  // More items than the album shows, drawn over its last tile.
  extra: { type: Number, default: 0 }
})
const emit = defineEmits(['open', 'ratio'])
const { t } = useI18n()

const failed = ref(false)
const duration = ref('')
const video = computed(() => isVideo(props.item))
const playable = computed(() => video.value && !failed.value)

watch(
  () => props.item.url,
  () => {
    failed.value = false
    duration.value = ''
  }
)

const onPictureLoad = (event) => {
  const { naturalWidth, naturalHeight } = event.target
  if (naturalWidth && naturalHeight) emit('ratio', naturalWidth / naturalHeight)
}

const onVideoMetadata = (event) => {
  const { videoWidth, videoHeight, duration: seconds } = event.target
  if (Number.isFinite(seconds) && seconds > 0) duration.value = formatDuration(seconds)
  if (videoWidth && videoHeight) emit('ratio', videoWidth / videoHeight)
}
</script>
