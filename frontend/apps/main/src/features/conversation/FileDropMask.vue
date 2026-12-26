<template>
  <!-- WhatsApp Web's drop mask: the conversation fades behind a dashed box that asks for the files. -->
  <div class="absolute inset-0 z-40 bg-background/60" data-testid="file-drop-mask">
    <div
      class="pointer-events-none m-[30px] box-border flex h-[calc(100%-60px)] items-center justify-center rounded-[30px] border-2 border-dashed border-chat-accent bg-[var(--chat-bubble-in)] px-6 text-center text-[22px] leading-7 text-muted-foreground"
    >
      {{ t('conversation.media.dropFiles') }}
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>
