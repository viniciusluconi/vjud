<template>
  <!-- WhatsApp Web's recorder, at the right of the bar: discard, the time and waveform, pause, send. -->
  <div class="flex min-h-10 min-w-0 flex-1 items-center justify-end gap-1">
    <span class="sr-only" role="status">
      {{ isRecording ? t('conversation.voice.recording') : '' }}
    </span>
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="shrink-0"
          :aria-label="t('conversation.voice.discard')"
          :disabled="sending"
          @click="close"
        >
          <IconDelete />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{{ t('conversation.voice.discard') }}</TooltipContent>
    </Tooltip>

    <!-- Recording: a red dot and the time, then the live waveform filling from the right. -->
    <template v-if="!isPaused">
      <span class="flex shrink-0 items-center gap-2 pl-1 pr-2">
        <span
          class="size-2.5 rounded-full bg-destructive"
          :class="{ 'animate-pulse': isRecording }"
          aria-hidden="true"
        />
        <span class="min-w-9 text-base tabular-nums leading-5">{{ elapsedLabel }}</span>
      </span>
      <div
        class="flex h-7 w-[196px] min-w-0 shrink items-center justify-end gap-0.5 overflow-hidden"
        aria-hidden="true"
      >
        <span
          v-for="(level, index) in liveLevels"
          :key="levels.length - liveLevels.length + index"
          class="w-0.5 shrink-0 rounded-full bg-muted-foreground"
          :style="{ height: barHeight(level) }"
        />
      </div>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0 text-[hsl(var(--destructive))]"
            :aria-label="t('conversation.voice.pause')"
            :disabled="!isRecording"
            @click="pause"
          >
            <IconPauseCircle />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('conversation.voice.pause') }}</TooltipContent>
      </Tooltip>
    </template>

    <!-- Paused: listen back on a slider over the waveform, or carry on recording. -->
    <template v-else>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="shrink-0"
        :aria-label="playing ? t('conversation.audio.pause') : t('conversation.voice.play')"
        :disabled="sending"
        @click="togglePlayback"
      >
        <IconPauseFilled v-if="playing" />
        <IconPlayArrowFilled v-else />
      </Button>
      <div
        ref="sliderEl"
        role="slider"
        tabindex="0"
        class="relative flex h-7 w-[138px] min-w-0 shrink cursor-pointer touch-none items-center justify-between rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('conversation.voice.position')"
        aria-valuemin="0"
        :aria-valuemax="Math.round(durationSeconds)"
        :aria-valuenow="Math.round(position)"
        :aria-valuetext="timeLabel"
        @pointerdown="onPointerDown"
        @keydown="onKeydown"
      >
        <span
          v-for="(level, index) in pausedBars"
          :key="index"
          class="w-0.5 shrink-0 rounded-full"
          :class="index < playedBars ? 'bg-foreground/60' : 'bg-foreground/25'"
          :style="{ height: barHeight(level) }"
        />
        <span
          class="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--chat-audio-dot)]"
          :style="{ left: `${progress * 100}%` }"
        />
      </div>
      <span class="min-w-9 shrink-0 px-1 text-base tabular-nums leading-5">{{ timeLabel }}</span>
      <Tooltip v-if="!finished">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0 text-[hsl(var(--destructive))]"
            :aria-label="t('conversation.voice.resume')"
            :disabled="sending"
            @click="resume"
          >
            <IconMic />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('conversation.voice.resume') }}</TooltipContent>
      </Tooltip>
    </template>

    <Button
      type="button"
      variant="send"
      size="icon"
      class="shrink-0"
      :aria-label="t('conversation.voice.send')"
      :disabled="!canSend"
      :isLoading="sending"
      @click="send"
    >
      <IconSendFilled />
    </Button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconMic from '~icons/material-symbols/mic-outline-rounded'
import IconPauseCircle from '~icons/material-symbols/pause-circle-outline-rounded'
import IconPauseFilled from '~icons/material-symbols/pause-rounded'
import IconPlayArrowFilled from '~icons/material-symbols/play-arrow-rounded'
import IconSendFilled from '~icons/material-symbols/send-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useConversationStore } from '@main/stores/conversation'
import { formatDuration } from '@main/features/conversation/message/attachment/attachmentKinds'
import { barsFor, extensionFor, latestLevels, voiceFileName } from './levels'
import { toOggOpus } from './oggOpus'
import { useVoiceRecorder } from './useVoiceRecorder'

// The live waveform's 196px hold 49 bars of 2px with 2px between; the paused slider's 138px hold 35.
const LIVE_BARS = 49
const PAUSED_BARS = 35
const BAR_MAX_PX = 28
const BAR_MIN_PX = 2
const SEEK_STEP_SECONDS = 1

const props = defineProps({
  // Takes a promise of the recorded file, null when nothing was recorded, so it knows where to send it from the moment
  // of the click. Resolves to false when it could not, and the recording stays.
  send: { type: Function, required: true }
})
const emit = defineEmits(['close'])

const { t } = useI18n()
const emitter = useEmitter()
const conversationStore = useConversationStore()
const recorder = useVoiceRecorder()
const { levels } = recorder

const sending = ref(false)
// The file made when sending failed, kept to send again: it can be heard but not added to.
const finished = shallowRef(null)

const isRecording = computed(() => recorder.state.value === 'recording')
const isPaused = computed(() => recorder.state.value === 'paused')
const canSend = computed(() => !sending.value && (isRecording.value || isPaused.value))

const durationSeconds = computed(() => recorder.elapsed.value / 1000)
const elapsedLabel = computed(() => formatDuration(durationSeconds.value))
const liveLevels = computed(() => latestLevels(levels.value, LIVE_BARS))
const pausedBars = computed(() => barsFor(levels.value, PAUSED_BARS))
const barHeight = (level) => `${Math.max(BAR_MIN_PX, Math.round(level * BAR_MAX_PX))}px`

const toast = (description) => emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description })

onMounted(async () => {
  try {
    await recorder.start()
  } catch (error) {
    const refused = error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
    toast(t(refused ? 'conversation.voice.micDenied' : 'conversation.voice.micUnavailable'))
    emit('close')
  }
})

// Listening back while paused: what is recorded so far, as the contact will get it.
const playing = ref(false)
const position = ref(0)
let player = null
let playerUrl = ''

const dropPlayer = () => {
  if (player) {
    player.pause()
    player.removeAttribute('src')
  }
  player = null
  if (playerUrl) URL.revokeObjectURL(playerUrl)
  playerUrl = ''
  playing.value = false
  position.value = 0
}

const loadPlayer = async () => {
  if (player) return player
  const recorded = finished.value || (await recorder.snapshot())
  const audio = (await toOggOpus(recorded).catch(() => null)) || recorded
  playerUrl = URL.createObjectURL(audio)
  const element = new Audio(playerUrl)
  element.addEventListener('timeupdate', () => {
    position.value = Math.min(element.currentTime, durationSeconds.value)
  })
  element.addEventListener('play', () => (playing.value = true))
  element.addEventListener('pause', () => (playing.value = false))
  element.addEventListener('ended', () => {
    playing.value = false
    position.value = 0
  })
  player = element
  return element
}

const togglePlayback = async () => {
  const element = await loadPlayer()
  if (element.paused) element.play().catch(() => (playing.value = false))
  else element.pause()
}

const progress = computed(() => (durationSeconds.value > 0 ? position.value / durationSeconds.value : 0))
const playedBars = computed(() => Math.round(progress.value * PAUSED_BARS))
const timeLabel = computed(() =>
  formatDuration(playing.value || position.value > 0 ? position.value : durationSeconds.value)
)

const seekTo = async (seconds) => {
  const element = await loadPlayer()
  const target = Math.min(Math.max(seconds, 0), durationSeconds.value)
  element.currentTime = target
  position.value = target
}

const sliderEl = ref(null)
const seekToPointer = (clientX) => {
  const rect = sliderEl.value?.getBoundingClientRect()
  if (!rect?.width) return
  seekTo(((clientX - rect.left) / rect.width) * durationSeconds.value)
}
const onPointerMove = (event) => seekToPointer(event.clientX)
const onPointerUp = () => {
  sliderEl.value?.removeEventListener('pointermove', onPointerMove)
  sliderEl.value?.removeEventListener('pointerup', onPointerUp)
  sliderEl.value?.removeEventListener('pointercancel', onPointerUp)
}
const onPointerDown = (event) => {
  if (event.button !== 0) return
  sliderEl.value.setPointerCapture?.(event.pointerId)
  sliderEl.value.addEventListener('pointermove', onPointerMove)
  sliderEl.value.addEventListener('pointerup', onPointerUp)
  sliderEl.value.addEventListener('pointercancel', onPointerUp)
  seekToPointer(event.clientX)
}
const onKeydown = (event) => {
  const actions = {
    ArrowRight: () => seekTo(position.value + SEEK_STEP_SECONDS),
    ArrowUp: () => seekTo(position.value + SEEK_STEP_SECONDS),
    ArrowLeft: () => seekTo(position.value - SEEK_STEP_SECONDS),
    ArrowDown: () => seekTo(position.value - SEEK_STEP_SECONDS),
    Home: () => seekTo(0),
    End: () => seekTo(durationSeconds.value),
    ' ': togglePlayback,
    Enter: togglePlayback
  }
  const action = actions[event.key]
  if (!action) return
  event.preventDefault()
  action()
}

const pause = () => recorder.pause()

const resume = () => {
  dropPlayer()
  recorder.resume()
}

let closed = false
const close = () => {
  closed = true
  dropPlayer()
  finished.value = null
  recorder.reset()
  emit('close')
}

// The recording as the file the contact gets: Ogg Opus, so WhatsApp shows it as a voice message.
const toFile = async (blob) => {
  const now = new Date()
  const ogg = await toOggOpus(blob).catch(() => null)
  if (ogg) return new File([ogg], voiceFileName(now, 'ogg'), { type: 'audio/ogg' })
  const type = (blob.type || '').split(';')[0] || 'application/octet-stream'
  return new File([blob], voiceFileName(now, extensionFor(blob.type)), { type })
}

const makeFile = async () => {
  const result = await recorder.finish()
  return result?.blob.size ? toFile(result.blob) : null
}

const send = async () => {
  if (!canSend.value) return
  sending.value = true
  dropPlayer()
  const recording = finished.value ? Promise.resolve(finished.value) : makeFile()
  try {
    const sent = await props.send(recording)
    if (closed) return
    finished.value = await recording
    if (sent !== false || !finished.value) close()
  } finally {
    sending.value = false
  }
}

// A recording belongs to the conversation it was started in.
watch(() => conversationStore.current?.uuid, close)

onBeforeUnmount(() => {
  closed = true
  dropPlayer()
  recorder.reset()
})
</script>
