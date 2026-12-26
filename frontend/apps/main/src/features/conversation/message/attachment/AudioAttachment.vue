<template>
  <!-- WhatsApp's voice message: the photo of who sent it with a small microphone, play, and the waveform over the
       length. On a sent one the photo comes first; on a received one, last. -->
  <div
    ref="rootEl"
    class="grid w-[312px] max-w-full grid-rows-[2.5rem_0.9375rem] items-center"
    :class="outgoing ? 'grid-cols-[55px_34px_minmax(0,1fr)] gap-x-3' : 'grid-cols-[34px_minmax(0,1fr)_55px] gap-x-3'"
  >
    <div
      class="relative row-span-2 row-start-1 flex size-[55px] items-center justify-center"
      :class="outgoing ? 'col-start-1' : 'col-start-3'"
      data-status-ignore
    >
      <Avatar v-if="voice" class="size-[55px] rounded-full">
        <AvatarImage :src="avatarUrl || ''" class="object-cover" />
        <AvatarFallback :name="avatarName" />
      </Avatar>
      <span
        v-else
        class="flex size-[55px] items-center justify-center rounded-full bg-[#FA6533] text-white"
      >
        <IconHeadphones class="size-7" aria-hidden="true" />
      </span>
      <!-- Once playback has started, the speed covers the photo, as in WhatsApp. -->
      <button
        v-if="started"
        type="button"
        class="absolute left-1/2 top-1/2 flex h-[19px] w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-[13px] font-medium tabular-nums text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('conversation.audio.playbackSpeed')"
        @click="cycleRate"
      >
        {{ rateLabel }}
      </button>
      <!-- The microphone turns blue once heard: here for a received recording, by the contact for a sent one. -->
      <span
        v-if="voice"
        class="absolute -bottom-0.5 flex size-5 items-center justify-center rounded-full"
        :class="[
          outgoing ? 'chat-bubble-out right-px' : 'chat-bubble-in left-[3px]',
          micColor
        ]"
        aria-hidden="true"
      >
        <IconMic class="size-4" />
      </span>
    </div>

    <button
      type="button"
      class="relative top-1 row-start-1 flex size-[34px] items-center justify-center rounded-full text-foreground outline-none transition-transform duration-150 ease-press motion-safe:active:scale-[0.92] focus-visible:ring-2 focus-visible:ring-ring"
      :class="outgoing ? 'col-start-2' : 'col-start-1'"
      :aria-label="playing ? t('conversation.audio.pause') : t('conversation.audio.play')"
      data-status-ignore
      @click="toggle"
    >
      <SpinnerRing v-if="buffering || (attachment.uploading && !playing)" class="size-5 text-muted-foreground" />
      <IconPauseFilled v-else-if="playing" class="size-6" />
      <IconPlayArrowFilled v-else class="size-6" />
    </button>

    <div
      ref="waveEl"
      role="slider"
      tabindex="0"
      class="relative top-1 row-start-1 flex h-6 cursor-pointer touch-none items-center justify-between rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :class="outgoing ? 'col-start-3' : 'col-start-2 mr-[7px]'"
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
        :class="index < playedBars ? 'bg-foreground/60' : 'bg-foreground/20'"
        :style="{ height: `${height}px` }"
      />
      <span
        class="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--chat-audio-dot)]"
        :style="{ left: `${progress * 100}%` }"
      />
    </div>

    <!-- Last text in the player, so the bubble's time and ticks sit on this line, before the photo. -->
    <span
      class="row-start-2 self-end text-[11px] leading-[15px] tabular-nums text-muted-foreground"
      :class="outgoing ? 'col-start-3' : 'col-start-2'"
      :data-status-inset="outgoing ? undefined : PHOTO_INSET_PX"
    >
      {{ timeLabel }}
    </span>

    <!-- As in WhatsApp, the recording's words read under it, and the bubble's time follows them. -->
    <div
      v-if="transcriptState"
      class="col-span-3 row-start-3 pt-1 text-sm leading-5"
      role="group"
      :aria-label="t('conversation.audio.transcript')"
    >
      <p v-if="transcriptState === 'pending'" class="flex items-center gap-1.5 text-muted-foreground">
        <SpinnerRing class="size-3.5" />
        {{ t('conversation.audio.transcribing') }}
      </p>
      <template v-else-if="transcriptState === 'done'">
        <p
          ref="transcriptEl"
          class="whitespace-pre-wrap break-words text-foreground"
          :class="{ 'line-clamp-4': !expanded }"
        >{{ transcript }}</p>
        <button
          v-if="clamped"
          type="button"
          class="text-link hover:underline"
          :aria-expanded="expanded"
          @click="toggleTranscript"
        >
          {{ expanded ? t('conversation.audio.readLess') : t('conversation.audio.readMore') }}
        </button>
      </template>
      <p v-else-if="transcriptState === 'empty'" class="italic text-muted-foreground">
        {{ t('conversation.audio.transcriptEmpty') }}
      </p>
      <p v-else-if="transcriptState === 'unsupported'" class="text-muted-foreground">
        {{ t('conversation.audio.transcriptUnsupported') }}
      </p>
      <p v-else-if="transcriptState === 'failed'" class="text-muted-foreground">
        {{ t('conversation.audio.transcriptFailed') }}
        <button type="button" class="text-link hover:underline" @click="transcribe">
          {{ t('conversation.audio.transcriptRetry') }}
        </button>
      </p>
      <button
        v-else-if="transcriptState === 'available'"
        type="button"
        class="text-link hover:underline"
        @click="transcribe"
      >
        {{ t('conversation.audio.transcribe') }}
      </button>
    </div>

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
      @emptied="onPause"
      @ended="onEnded"
      @error="onPause"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconHeadphones from '~icons/material-symbols/headphones-rounded'
import IconMic from '~icons/material-symbols/mic-rounded'
import IconPauseFilled from '~icons/material-symbols/pause-rounded'
import IconPlayArrowFilled from '~icons/material-symbols/play-arrow-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'
import api from '@main/api'
import { useEmitter } from '@main/composables/useEmitter'
import { useTranscription } from '@main/composables/useTranscription'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useConversationStore } from '@main/stores/conversation'
import { formatDuration, isVoiceMessage } from './attachmentKinds'
import { transcriptState as stateOf, transcriptText } from './transcript'
import { BAR_COUNT, loadWaveform } from './waveform'

const props = defineProps({
  attachment: { type: Object, required: true },
  outgoing: { type: Boolean, default: false },
  avatarUrl: { type: String, default: '' },
  avatarName: { type: String, default: '' },
  // The message the recording came in; its meta holds the transcript.
  message: { type: Object, default: null }
})
// The transcript took more or less room, so the bubble has to place its time again.
const emit = defineEmits(['resize'])

const { t } = useI18n()

const RATES = [1, 1.5, 2]
const SEEK_STEP_SECONDS = 5
const MIN_BAR_PX = 3
const MAX_BAR_PX = 22
// How far from the player's right edge the photo of a received recording begins.
const PHOTO_INSET_PX = 74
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
const heard = ref(heardAudios.has(props.attachment.uuid))
const micColor = computed(() => {
  const played = props.outgoing ? meta.value.provider_status === 'read' : heard.value
  if (played) return 'text-[var(--chat-audio-played)]'
  return props.outgoing ? 'text-muted-foreground' : 'text-brand'
})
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
  heard.value = true
  heardAudios.add(props.attachment.uuid)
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

// Transcript: the server writes it to the message's meta and pushes it over the socket.
const conversationStore = useConversationStore()
const emitter = useEmitter()
const { enabled: transcriptionEnabled } = useTranscription()
const transcriptEl = ref(null)
const requesting = ref(false)
const expanded = ref(false)
const clamped = ref(false)

const meta = computed(() => props.message?.meta || {})
const transcript = computed(() => transcriptText(props.message))
const conversationUUID = computed(
  () => props.message?.conversation_uuid || conversationStore.current?.uuid || ''
)
const transcriptState = computed(() =>
  stateOf({
    message: props.message,
    requesting: requesting.value,
    enabled: transcriptionEnabled.value,
    conversationUUID: conversationUUID.value
  })
)

// "Ler mais" shows only when the clamp actually hides lines, so it is measured while clamped.
const measureTranscript = () => {
  const el = transcriptEl.value
  clamped.value = !!el && el.scrollHeight > el.clientHeight + 1
}
watch(
  () => [transcriptState.value, transcript.value],
  () => {
    expanded.value = false
    nextTick(measureTranscript)
  },
  { immediate: true }
)
watch([transcriptState, transcript, clamped, expanded], () => emit('resize'), { flush: 'post' })

// Back to the first lines, the message must not end up out of sight above.
const toggleTranscript = async () => {
  expanded.value = !expanded.value
  if (expanded.value) return
  await nextTick()
  rootEl.value?.scrollIntoView({ block: 'nearest' })
}

const transcribe = async () => {
  if (requesting.value || !props.message?.uuid) return
  requesting.value = true
  try {
    const resp = await api.transcribeMessage(conversationUUID.value, props.message.uuid)
    const patch = resp.data?.data
    // The socket brings the same meta; this covers a socket that is behind.
    if (patch) {
      conversationStore.mergeMessageUpdate({
        conversation_uuid: conversationUUID.value,
        uuid: props.message.uuid,
        meta: { ...meta.value, ...patch }
      })
    }
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    requesting.value = false
  }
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
// The recordings played since the page opened: their microphone stays blue when they are drawn again.
const heardAudios = new Set()
</script>
