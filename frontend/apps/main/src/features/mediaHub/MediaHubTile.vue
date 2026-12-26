<template>
  <!-- A photo or video of the "Media" grid: the picture, who sent it and, over it, its menu. -->
  <div class="group/tile relative aspect-square overflow-hidden bg-foreground/[0.04]">
    <button
      type="button"
      class="block size-full outline-none after:pointer-events-none after:absolute after:inset-0 after:transition-colors focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring can-hover:group-hover/tile:after:bg-foreground/10"
      :role="selecting ? 'checkbox' : undefined"
      :aria-checked="selecting ? selected : undefined"
      :aria-label="label"
      @click="emit(selecting ? 'toggle' : 'open')"
    >
      <span v-if="failed" class="flex size-full items-center justify-center text-muted-foreground">
        <IconHideImage class="size-8" aria-hidden="true" />
      </span>
      <video
        v-else-if="video"
        :src="`${item.attachment.url}#t=0.1`"
        class="pointer-events-none size-full object-cover"
        preload="metadata"
        muted
        playsinline
        disablepictureinpicture
        tabindex="-1"
        @loadedmetadata="(event) => (duration = formatDuration(event.target.duration))"
        @error="failed = true"
      />
      <img
        v-else
        :src="useOriginal ? item.attachment.url : item.attachment.thumbnail_url || item.attachment.url"
        alt=""
        class="size-full object-cover"
        loading="lazy"
        decoding="async"
        draggable="false"
        @error="onPictureError"
      />
      <span
        class="pointer-events-none absolute inset-x-0 bottom-0 flex h-[30%] flex-col justify-end bg-gradient-to-t from-[rgb(11_20_26/0.75)] to-transparent px-2 pb-1 text-left text-sm leading-5 text-white"
      >
        <span v-if="video && duration" class="flex items-center gap-1 text-[13px] font-semibold text-white/90">
          <IconVideocamFilled class="size-5" aria-hidden="true" />
          {{ duration }}
        </span>
        <span class="truncate font-semibold">{{ senderName }}</span>
      </span>
    </button>
    <template v-if="selecting">
      <span
        class="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgb(11_20_26/0.5),transparent_20%)]"
        aria-hidden="true"
      />
      <span
        class="pointer-events-none absolute left-2 top-2 flex size-[18px] items-center justify-center rounded-[4px] border-2 border-white"
        :class="{ 'bg-white text-[rgb(11_20_26)]': selected }"
        aria-hidden="true"
      >
        <IconCheck v-if="selected" class="size-3.5" />
      </span>
    </template>
    <slot v-else />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconHideImage from '~icons/material-symbols/hide-image-outline-rounded'
import IconVideocamFilled from '~icons/material-symbols/videocam-rounded'
import { formatDuration, isVideo } from '@main/features/conversation/message/attachment/attachmentKinds'

const props = defineProps({
  item: { type: Object, required: true },
  senderName: { type: String, default: '' },
  selecting: { type: Boolean, default: false },
  selected: { type: Boolean, default: false }
})
const emit = defineEmits(['open', 'toggle'])
const { t } = useI18n()

const video = computed(() => isVideo(props.item.attachment))
const duration = ref('')
const failed = ref(false)
// The small thumbnail first; the picture itself when there is none.
const useOriginal = ref(false)

const label = computed(() =>
  [t(video.value ? 'conversation.media.video' : 'conversation.media.image'), props.senderName].filter(Boolean).join(', ')
)

const onPictureError = () => {
  if (!useOriginal.value && props.item.attachment.thumbnail_url) useOriginal.value = true
  else failed.value = true
}
</script>
