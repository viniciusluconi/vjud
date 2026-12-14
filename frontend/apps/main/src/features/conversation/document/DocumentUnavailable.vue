<template>
  <!-- WhatsApp's card for a file it cannot draw: a page outline, "Preview unavailable", size and type. -->
  <div
    class="flex flex-col items-center rounded-[10px] px-[100px] py-[50px] text-center text-muted-foreground/70"
    :class="raised ? 'bg-card' : 'bg-muted'"
  >
    <svg viewBox="0 0 88 110" class="h-[110px] w-[88px]" fill="none" aria-hidden="true">
      <path
        d="M6 1h56l25 25v77a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6Z"
        fill="currentColor"
        fill-opacity="0.12"
        stroke="currentColor"
        stroke-width="2"
      />
      <path d="M62 1v19a6 6 0 0 0 6 6h19" stroke="currentColor" stroke-width="2" />
      <path d="M16 26h34M16 34h26" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
      <rect x="16" y="46" width="56" height="36" rx="3" fill="currentColor" fill-opacity="0.35" />
      <path d="m20 78 14-16 10 11 8-7 16 12Z" fill="currentColor" fill-opacity="0.6" />
      <circle cx="58" cy="56" r="4" fill="currentColor" fill-opacity="0.6" />
      <path d="M16 92h56M16 99h40" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </svg>
    <p class="mt-[30px] text-2xl leading-6">{{ t('conversation.document.previewUnavailable') }}</p>
    <p v-if="meta" class="mt-2.5 text-sm leading-[14px]">{{ meta }}</p>
    <slot />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { unavailableMeta } from '@main/features/conversation/message/attachment/documentKinds'

const props = defineProps({
  // An attachment, an upload or a picked file.
  file: { type: Object, required: true },
  // On a grey surface the card takes the card colour instead.
  raised: { type: Boolean, default: false }
})

const { t, locale } = useI18n()
const meta = computed(() => unavailableMeta(props.file, locale.value))
</script>
