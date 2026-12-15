<template>
  <div class="flex items-center p-2 border-b border-border bg-background gap-3 relative">
    <div class="flex items-center gap-2 justify-start">
      <Button
        type="button"
        @click="$emit('goBack')"
        variant="ghost"
        size="icon-sm"
        :aria-label="$t('globals.messages.goBack')"
      >
        <IconArrowBack />
      </Button>
      <ChatTitle />
    </div>
    <div class="flex items-center gap-2 ml-auto">
      <DropdownMenu v-if="!widgetStore.isMobileFullScreen || canDownloadTranscript">
        <DropdownMenuTrigger as-child>
          <Button type="button" variant="ghost" size="icon-sm" :aria-label="$t('globals.terms.more')">
            <IconMoreHoriz />
          </Button>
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
import { Button } from '@shared-ui/components/ui/button'
import IconArrowBack from '~icons/material-symbols/arrow-back-outline-rounded'
import IconCloseFullscreen from '~icons/material-symbols/close-fullscreen-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconMoreHoriz from '~icons/material-symbols/more-horiz-outline-rounded'
import IconOpenInFull from '~icons/material-symbols/open-in-full-outline-rounded'
import { computed, ref } from 'vue'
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
      `transcript-${conversation.reference_number || conversation.uuid}.txt`
    )
  } catch (error) {
    emit('error', handleHTTPError(await parseBlobError(error)).message)
  } finally {
    downloading.value = false
  }
}
</script>
