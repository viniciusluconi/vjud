<template>
  <!-- A file the contact sent that is not saved here, in the shape of a document's card. -->
  <div
    class="chat-quote flex w-[330px] max-w-full items-center gap-2.5 rounded-[6px] px-[19px] py-[13px]"
    data-testid="missing-media"
  >
    <component :is="missing.reason === 'pending' ? IconDownloading : IconFileOff" class="size-7 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="line-clamp-2 break-words text-[14.2px] leading-[19px]">{{ title }}</span>
      <span class="py-[3px] text-[12px] leading-[16px] text-muted-foreground">
        {{ t(`conversation.whatsapp.missingMedia.${missing.reason}`) }}
      </span>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDownloading from '~icons/material-symbols/downloading-rounded'
import IconFileOff from '~icons/material-symbols/file-save-off-outline-rounded'
import { formatFileSize } from './attachmentKinds'

const props = defineProps({
  // The message's wa_media_missing: { type, filename, size, reason }.
  missing: { type: Object, required: true }
})

const { t, locale } = useI18n()

const title = computed(() =>
  [props.missing.filename || t(`conversation.media.${props.missing.type}`), formatFileSize(props.missing.size, locale.value)]
    .filter(Boolean)
    .join(' • ')
)
</script>
