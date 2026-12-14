<template>
  <!-- WhatsApp's voice message: the sender's photo with a microphone, play, and the recording's waveform. -->
  <div
    ref="rootEl"
    class="grid w-[300px] max-w-full items-center gap-x-2.5 gap-y-1 pt-1"
    :class="outgoing ? 'grid-cols-[2rem_minmax(0,1fr)_2.75rem]' : 'grid-cols-[2.75rem_2rem_minmax(0,1fr)]'"
  >
    <div
      class="row-start-1 flex size-11 items-center justify-center"
      :class="outgoing ? 'col-start-3' : 'col-start-1'"
      data-status-ignore
    >
      <!-- Once playback has started, the photo gives way to the speed, as in WhatsApp. -->
      <button
        v-if="started"
        type="button"
        class="h-6 min-w-10 rounded-full bg-muted-foreground px-2 text-xs font-semibold tabular-nums text-card"
        :aria-label="t('conversation.audio.playbackSpeed')"
        @click="cycleRate"
      >
        {{ rateLabel }}
      </button>
      <span v-else-if="voice" class="relative">
        <Avatar class="size-11 rounded-full">
          <AvatarImage :src="avatarUrl || ''" class="object-cover" />
          <AvatarFallback class="text-sm">{{ avatarInitials }}</AvatarFallback>
        </Avatar>
        <Mic
          class="absolute bottom-0 size-4 text-primary"
          :class="outgoing ? '-left-1' : '-right-1'"
          :stroke-width="2.5"
          aria-hidden="true"
        />
      </span>
      <span
        v-else
        class="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Headphones class="size-5" aria-hidden="true" />
      </span>
    </div>

    <button
      type="button"
      class="row-start-1 flex size-8 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
      :class="outgoing ? 'col-start-1' : 'col-start-2'"
      :aria-label="playing ? t('conversation.audio.pause') : t('conversation.audio.play')"
      data-status-ignore
      @click="toggle"
    >
      <Loader2 v-if="buffering" class="size-5 animate-spin" />
      <Pause v-else-if="playing" class="size-6 fill-current" />
      <Play v-else class="size-6 fill-current" />
    </button>

    <div
      ref="waveEl"
      role="slider"
      tabindex="0"
      class="relative row-start-1 flex h-8 cursor-pointer touch-none items-center justify-between rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :class="outgoing ? 'col-start-2' : 'col-start-3'"
      :aria-label="t('conversation.audio.position')"
      aria-valuemin="0"
      :aria-valuemax="Math.round(duration)"
      :aria-valuenow="Math.round(currentTime)"
      :aria-valuetext="timeLabel"
      data-status-ignore
      @pointerdown="onPointerDown"
      @keydown="onKeydown"
    >
      <span
        v-for="(height, index) in barHeights"
        :key="index"
        class="w-[3px] shrink-0 rounded-full"
        :class="index < playedBars ? 'bg-foreground/60' : 'bg-foreground/25'"
        :style="{ height: `${height}px` }"
      />
      <span
        class="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
        :style="{ left: `${progress * 100}%` }"
      />
    </div>

    <!-- Last text in the player, so the bubble's time and ticks sit on this line. -->
    <span
      class="row-start-2 text-[11px] leading-4 tabular-nums text-muted-foreground"
      :class="outgoing ? 'col-start-2' : 'col-start-3'"
    >
      {{ timeLabel }}
    </span>

    <audio
      ref="audioEl"
      :src="attachment.url"
      :preload="preload"
      class="hidden"
      @loadedmetadata="onMetadata"
      @play="onPlay"
      @playing="buffering = false"
      @waiting="buffering = playing"
      @pause="onPause"
      @ended="onEnded"
      @error="onPause"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Headphones, Loader2, Mic, Pause, Play } from 'lucide-vue-next'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { formatDuration, isVoiceMessage } from './attachmentKinds'
import { BAR_COUNT, loadWaveform } from './waveform'

const props = defineProps({
  attachment: { type: Object, required: true },
  outgoing: { type: Boolean, default: false },
  avatarUrl: { type: String, default: '' },
  avatarInitials: { type: String, default: '' }
})

const { t } = useI18n()

const RATES = [1, 1.5, 2]
const SEEK_STEP_SECONDS = 5
const MIN_BAR_PX = 4
const MAX_BAR_PX = 26
// Bars of an audio whose waveform could not be read: a flat line, as WhatsApp shows while loading.
const FLAT = Array(BAR_COUNT).fill(0.08)

const rootEl = ref(null)
const waveEl = ref(null)
const audioEl = ref(null)
const peaks = ref(null)
const duration = ref(0)
const currentTime = ref(0)
const playing = ref(false)
const buffering = ref(false)
const preload = ref('none')

const voice = computed(() => isVoiceMessage(props.attachment))
const started = computed(() => playing.value || currentTime.value > 0)
const progress = computed(() =>
  duration.value > 0 ? Math.min(currentTime.value / duration.value, 1) : 0
)
const playedBars = computed(() => Math.round(progress.value * BAR_COUNT))
const barHeights = computed(() =>
  (peaks.value || FLAT).map((level) => Math.round(MIN_BAR_PX + level * (MAX_BAR_PX - MIN_BAR_PX)))
)
// The length until it plays, then how far it has played.
const timeLabel = computed(() => formatDuration(started.value ? currentTime.value : duration.value))
const rateLabel = computed(() => `${String(sharedRate.value).replace('.', ',')}×`)

const onMetadata = () => {
  const seconds = audioEl.value?.duration
  if (!duration.value && Number.isFinite(seconds)) duration.value = seconds
}

// Follow the playhead every frame: timeupdate alone moves the dot in visible jumps.
let frame = 0
const follow = () => {
  currentTime.value = audioEl.value?.currentTime || 0
  if (playing.value) frame = requestAnimationFrame(follow)
}

const onPlay = () => {
  const el = audioEl.value
  if (activeAudio && activeAudio !== el) activeAudio.pause()
  activeAudio = el
  el.playbackRate = sharedRate.value
  playing.value = true
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(follow)
}

const onPause = () => {
  playing.value = false
  buffering.value = false
  cancelAnimationFrame(frame)
  currentTime.value = audioEl.value?.currentTime || 0
}

// As in WhatsApp, a voice message that finished goes back to its start.
const onEnded = () => {
  onPause()
  if (audioEl.value) audioEl.value.currentTime = 0
  currentTime.value = 0
}

const toggle = () => {
  const el = audioEl.value
  if (!el) return
  if (!el.paused) {
    el.pause()
    return
  }
  buffering.value = true
  el.play().catch(() => {
    buffering.value = false
  })
}

const cycleRate = () => {
  const next = RATES[(RATES.indexOf(sharedRate.value) + 1) % RATES.length]
  sharedRate.value = next
  if (audioEl.value) audioEl.value.playbackRate = next
}

const knownDuration = () => duration.value || audioEl.value?.duration

const seekTo = (seconds) => {
  const total = knownDuration()
  const el = audioEl.value
  if (!el || !Number.isFinite(total) || total <= 0) return
  const target = Math.min(Math.max(seconds, 0), total)
  el.currentTime = target
  currentTime.value = target
}

const seekToPointer = (clientX) => {
  const rect = waveEl.value?.getBoundingClientRect()
  const total = knownDuration()
  if (!rect?.width || !Number.isFinite(total)) return
  seekTo(((clientX - rect.left) / rect.width) * total)
}

const onPointerMove = (event) => seekToPointer(event.clientX)
const onPointerUp = (event) => {
  waveEl.value?.releasePointerCapture?.(event.pointerId)
  waveEl.value?.removeEventListener('pointermove', onPointerMove)
  waveEl.value?.removeEventListener('pointerup', onPointerUp)
  waveEl.value?.removeEventListener('pointercancel', onPointerUp)
}

const onPointerDown = (event) => {
  if (event.button !== 0) return
  waveEl.value.setPointerCapture?.(event.pointerId)
  waveEl.value.addEventListener('pointermove', onPointerMove)
  waveEl.value.addEventListener('pointerup', onPointerUp)
  waveEl.value.addEventListener('pointercancel', onPointerUp)
  seekToPointer(event.clientX)
}

const onKeydown = (event) => {
  const actions = {
    ArrowRight: () => seekTo(currentTime.value + SEEK_STEP_SECONDS),
    ArrowUp: () => seekTo(currentTime.value + SEEK_STEP_SECONDS),
    ArrowLeft: () => seekTo(currentTime.value - SEEK_STEP_SECONDS),
    ArrowDown: () => seekTo(currentTime.value - SEEK_STEP_SECONDS),
    Home: () => seekTo(0),
    End: () => seekTo(knownDuration() || 0),
    ' ': toggle,
    Enter: toggle
  }
  const action = actions[event.key]
  if (!action) return
  event.preventDefault()
  action()
}

// The waveform is read only once the player is near the screen.
let observer = null
const readWaveform = () => {
  loadWaveform(props.attachment.url)
    .then((wave) => {
      peaks.value = wave.peaks
      if (Number.isFinite(wave.duration) && wave.duration > 0) duration.value = wave.duration
    })
    .catch(() => {
      // Without a waveform, the player still needs the length from the file's header.
      preload.value = 'metadata'
    })
}

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') {
    readWaveform()
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer?.disconnect()
      observer = null
      readWaveform()
    },
    { rootMargin: '300px 0px' }
  )
  observer.observe(rootEl.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  if (activeAudio === audioEl.value) activeAudio = null
})
</script>

<script>
import { ref as sharedRef } from 'vue'

// One voice message plays at a time, and the chosen speed carries over to the next, as in WhatsApp.
let activeAudio = null
const sharedRate = sharedRef(1)
</script>
