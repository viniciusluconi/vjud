<template>
  <!-- A square tile of the contact panel's media: a picture's thumbnail, a video's first frame with
       its length, or a document's icon and name. -->
  <button
    type="button"
    class="relative block aspect-square w-full overflow-hidden rounded-lg bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    :title="file.attachment.name"
    :aria-label="label"
    @click="emit('open', file)"
  >
    <span
      v-if="!picture && !video"
      class="flex size-full flex-col items-center justify-center gap-1.5 p-2 text-center"
    >
      <DocumentIcon :file="file.attachment" class="h-[30px] w-[26px] shrink-0" />
      <span class="line-clamp-2 max-w-full break-words text-[11px] leading-[14px] text-muted-foreground">
        {{ file.attachment.name }}
      </span>
    </span>
    <span v-else-if="failed" class="flex size-full items-center justify-center text-muted-foreground">
      <IconHideImage class="size-6" aria-hidden="true" />
    </span>
    <img
      v-else-if="picture"
      :src="pictureSrc"
      alt=""
      class="size-full object-cover"
      loading="lazy"
      decoding="async"
      draggable="false"
      @error="onPictureError"
    />
    <template v-else>
      <!-- The first frame stands in for a poster; the video plays in the viewer. -->
      <video
        :src="`${file.attachment.url}#t=0.1`"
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
        class="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/50 to-transparent"
      />
      <span
        class="chat-media-meta absolute bottom-1 left-1.5 flex items-center gap-1 text-[11px] leading-4 text-white"
      >
        <IconVideocam class="size-3.5" aria-hidden="true" />
        {{ duration }}
      </span>
    </template>
  </button>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconHideImage from '~icons/material-symbols/hide-image-outline-rounded'
import IconVideocam from '~icons/material-symbols/videocam-outline-rounded'
import DocumentIcon from '@main/features/conversation/message/attachment/DocumentIcon.vue'
import {
  formatDuration,
  isPicture,
  isVideo
} from '@main/features/conversation/message/attachment/attachmentKinds'

const props = defineProps({
  // A shared file: the attachment and the message it came in.
  file: { type: Object, required: true }
})
const emit = defineEmits(['open'])
const { t } = useI18n()

const picture = computed(() => isPicture(props.file.attachment))
const video = computed(() => isVideo(props.file.attachment))
const label = computed(() =>
  video.value ? t('conversation.media.playVideo') : props.file.attachment.name
)

// The small thumbnail first; the picture itself when there is none.
const useOriginal = ref(false)
const failed = ref(false)
const duration = ref('')
const pictureSrc = computed(() =>
  useOriginal.value ? props.file.attachment.url : props.file.attachment.thumbnail_url || props.file.attachment.url
)

watch(
  () => props.file.attachment.uuid,
  () => {
    useOriginal.value = false
    failed.value = false
    duration.value = ''
  }
)

const onPictureError = () => {
  if (!useOriginal.value && props.file.attachment.thumbnail_url) useOriginal.value = true
  else failed.value = true
}

const onVideoMetadata = (event) => {
  duration.value = formatDuration(event.target.duration)
}
</script>
