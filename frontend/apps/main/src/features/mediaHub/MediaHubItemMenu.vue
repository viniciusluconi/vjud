<template>
  <!-- WhatsApp's menu of a shared file: select it, then what its message takes. -->
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <slot />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" :side-offset="4" class="min-w-[183px]">
      <DropdownMenuItem @select="emit('select')">
        <IconCheckBox aria-hidden="true" />
        {{ t('globals.terms.select') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="emit('goToMessage')">
        <IconReplyAll aria-hidden="true" />
        {{ t('conversation.document.goToMessage') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="capabilities.reply" @select="emit('reply')">
        <IconReply aria-hidden="true" />
        {{ t('conversation.message.reply') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="!item.url" @select="emit('download')">
        <IconDownload aria-hidden="true" />
        {{ t('conversation.document.downloadAction') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="copyable" @select="emit('copy')">
        <IconContentCopy aria-hidden="true" />
        {{ t('globals.terms.copy') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="capabilities.forward" @select="emit('forward')">
        <IconForward aria-hidden="true" />
        {{ t('conversation.message.forward') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheckBox from '~icons/material-symbols/check-box-outline-rounded'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconForward from '~icons/material-symbols/forward-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconReplyAll from '~icons/material-symbols/reply-all-outline-rounded'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { isPicture } from '@main/features/conversation/message/attachment/attachmentKinds'
import { canCopyPictures } from './hubItems'

const props = defineProps({
  item: { type: Object, required: true },
  capabilities: { type: Object, required: true }
})
const emit = defineEmits(['select', 'goToMessage', 'reply', 'download', 'copy', 'forward'])
const { t } = useI18n()

const copyable = computed(() => !!props.item.url || (isPicture(props.item.attachment) && canCopyPictures()))
</script>
