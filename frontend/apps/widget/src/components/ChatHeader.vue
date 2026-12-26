<template>
  <div
    class="relative flex h-16 shrink-0 items-center gap-1.5 border-b border-border bg-background px-[13px]"
  >
    <div class="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        class="ld-icon-button size-[38px] text-muted-foreground hover:text-foreground"
        :aria-label="$t('globals.messages.goBack')"
        @click="$emit('goBack')"
      >
        <IconArrowBack aria-hidden="true" />
      </button>
      <ChatTitle />
    </div>
    <div class="ml-auto flex shrink-0 items-center">
      <DropdownMenu v-if="!widgetStore.isMobileFullScreen || canDownloadTranscript">
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="ld-icon-button size-[38px] text-muted-foreground hover:text-foreground"
            :aria-label="$t('globals.terms.more')"
          >
            <IconMoreHoriz aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            v-if="!widgetStore.isMobileFullScreen"
            @select="widgetStore.toggleExpand"
          >
            <IconCloseFullscreen v-if="widgetStore.isExpanded" class="mr-2 h-4 w-4" aria-hidden="true" />
            <IconOpenInFull v-else class="mr-2 h-4 w-4" aria-hidden="true" />
            {{ widgetStore.isExpanded ? $t('globals.terms.collapse') : $t('globals.terms.expand') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="canDownloadTranscript"
            :disabled="downloading"
            @select="downloadTranscript"
          >
            <IconDownload class="mr-2 h-4 w-4" aria-hidden="true" />
            {{ $t('conversation.downloadTranscript') }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CloseWidgetButton />
    </div>
  </div>
</template>

<script setup>
import IconArrowBack from '~icons/material-symbols/chevron-left-rounded'
import IconCloseFullscreen from '~icons/material-symbols/close-fullscreen-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconMoreHoriz from '~icons/material-symbols/more-horiz-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@shared-ui/components/ui/dropdown-menu'
import { useChatStore } from '@widget/store/chat.js'
import api from '@widget/api/index.js'
import { downloadBlobResponse, parseBlobError } from '@shared-ui/utils/file'
import { handleHTTPError } from '@shared-ui/utils/http'
import ChatTitle from './ChatTitle.vue'
import CloseWidgetButton from './CloseWidgetButton.vue'
import { useWidgetStore } from '@widget/store/widget.js'

const { t } = useI18n()
const widgetStore = useWidgetStore()
const chatStore = useChatStore()
const downloading = ref(false)
const canDownloadTranscript = computed(
  () => widgetStore.config.features?.transcript && !!chatStore.currentConversation?.uuid
)

const emit = defineEmits(['goBack', 'error'])
const downloadTranscript = async () => {
  if (downloading.value) return
  downloading.value = true
  try {
    const conversation = chatStore.currentConversation
    downloadBlobResponse(
      await api.downloadTranscript(conversation.uuid),
      `${t('conversation.transcriptFilename', { reference: conversation.reference_number || conversation.uuid })}.txt`
    )
  } catch (error) {
    emit('error', handleHTTPError(await parseBlobError(error)).message)
  } finally {
    downloading.value = false
  }
}
</script>
