<template>
  <!-- A sticker sits on the wallpaper, without a bubble around it. -->
  <button
    v-if="sticker"
    type="button"
    class="block size-[190px] max-w-full"
    :aria-label="items[0].name"
    @click="emit('open', items[0])"
  >
    <img
      :src="items[0].url"
      :alt="items[0].name"
      class="size-full object-contain"
      loading="lazy"
      decoding="async"
      draggable="false"
    />
  </button>

  <!-- One picture or video takes the shape of the original, within WhatsApp's bounds. -->
  <div v-else-if="items.length === 1" class="max-w-full" :style="singleBox">
    <MediaTile
      :item="items[0]"
      :shade="shade"
      @open="emit('open', $event)"
      @ratio="setRatio(items[0], $event)"
    />
  </div>

  <!-- Several are an album: square tiles, the fourth showing how many more there are. -->
  <div v-else class="grid w-[330px] max-w-full grid-cols-2 gap-[3px]">
    <div
      v-for="(item, index) in tiles"
      :key="attachmentKey(item)"
      :class="items.length === 3 && index === 2 ? 'col-span-2 aspect-[2/1]' : 'aspect-square'"
    >
      <MediaTile
        :item="item"
        :shade="shade && index === tiles.length - 1"
        :extra="index === ALBUM_TILES - 1 ? items.length - ALBUM_TILES : 0"
        @open="emit('open', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import MediaTile from './MediaTile.vue'
import { attachmentKey } from './attachmentKinds'

// WhatsApp Web's largest picture in a bubble.
const MAX_WIDTH = 330
const MAX_HEIGHT = 338
// Very wide or very tall pictures are cropped to these.
const MIN_HEIGHT = 100
const MIN_WIDTH = 170
const ALBUM_TILES = 4

// Shapes already seen, so a message drawn again keeps its size from the start.
const ratioCache = new Map()

const props = defineProps({
  items: { type: Array, required: true },
  sticker: { type: Boolean, default: false },
  shade: { type: Boolean, default: false }
})
const emit = defineEmits(['open', 'resize'])

const ratio = ref(ratioCache.get(attachmentKey(props.items[0])) || 0)

watch(
  () => attachmentKey(props.items[0]),
  (key) => {
    ratio.value = ratioCache.get(key) || 0
  }
)

const setRatio = (item, value) => {
  ratioCache.set(attachmentKey(item), value)
  ratio.value = value
}

const singleBox = computed(() => {
  const r = ratio.value
  let width = MAX_WIDTH
  // Until the picture loads, a 4:3 frame holds its place.
  let height = Math.round(MAX_WIDTH * 0.75)
  if (r >= MAX_WIDTH / MAX_HEIGHT) {
    height = Math.max(Math.round(MAX_WIDTH / r), MIN_HEIGHT)
  } else if (r > 0) {
    width = Math.max(Math.round(MAX_HEIGHT * r), MIN_WIDTH)
    height = MAX_HEIGHT
  }
  return { width: `${width}px`, aspectRatio: `${width} / ${height}` }
})

// The caption wraps to the picture's width, so the bubble lays its text out again.
watch(singleBox, () => emit('resize'))

const tiles = computed(() => props.items.slice(0, ALBUM_TILES))
</script>
