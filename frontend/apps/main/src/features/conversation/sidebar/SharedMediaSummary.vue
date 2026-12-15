<template>
  <!-- WhatsApp's "Media, links and docs": the row opens the full list, and the newest files show
       underneath as a strip of tiles. -->
  <section ref="sectionEl" class="px-2 py-2">
    <button type="button" :class="PANEL_ROW_CLASS" @click="emit('open')">
      <IconPhotoLibrary :class="PANEL_ICON_CLASS" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{{ t('conversation.sidebar.sharedMedia') }}</span>
      <span class="shrink-0 text-sm tabular-nums text-muted-foreground">
        <IconProgressActivity v-if="loadingFirst" class="size-4 animate-spin" aria-hidden="true" />
        <template v-else>{{ sharedMedia.total }}</template>
      </span>
      <IconChevronRight class="-mr-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
    <div
      v-if="preview.length > 0"
      class="grid gap-2 px-4 pb-2 pt-1"
      :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }"
    >
      <SharedMediaThumb
        v-for="file in preview"
        :key="file.attachment.uuid"
        :file="file"
        @open="openSharedFile"
      />
    </div>
  </section>
</template>

<script setup>
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import IconPhotoLibrary from '~icons/material-symbols/photo-library-outline-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import { useSharedMediaStore } from '@main/stores/sharedMedia'
import SharedMediaThumb from './SharedMediaThumb.vue'
import { isListedFile } from './sharedMedia'
import { PANEL_ICON_CLASS, PANEL_ROW_CLASS } from './panelStyles'

const emit = defineEmits(['open'])
const { t } = useI18n()
const sharedMedia = useSharedMediaStore()
const openSharedFile = inject('openSharedFile')

const loadingFirst = computed(() => sharedMedia.loading && sharedMedia.files.length === 0 && sharedMedia.links.length === 0)

// As many tiles as fit at about WhatsApp's size, never fewer than three.
const TILE_MIN = 80
const TILE_GAP = 8
const sectionEl = ref(null)
const { width } = useElementSize(sectionEl)
const columns = computed(() => {
  // The section's content box, less the strip's 16px on each side.
  const inner = Math.max(width.value - 32, 0)
  return Math.min(6, Math.max(3, Math.floor((inner + TILE_GAP) / (TILE_MIN + TILE_GAP))))
})
const preview = computed(() => sharedMedia.files.filter(isListedFile).slice(0, columns.value))
</script>
