<template>
  <!-- WhatsApp's menu of a shared file: select it, then what its message takes. -->
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <slot />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" :side-offset="4" class="min-w-[219px] p-2.5">
      <DropdownMenuItem :class="ITEM_CLASS" @select="emit('select')">
        <IconCheckBox aria-hidden="true" />
        {{ t('globals.terms.select') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator class="mx-2 my-1.5" />
      <DropdownMenuItem :class="ITEM_CLASS" @select="emit('goToMessage')">
        <IconReplyAll aria-hidden="true" />
        {{ t('conversation.document.goToMessage') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="capabilities.reply" :class="ITEM_CLASS" @select="emit('reply')">
        <IconReply aria-hidden="true" />
        {{ t('conversation.message.reply') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="!item.url" :class="ITEM_CLASS" @select="emit('download')">
        <IconDownload aria-hidden="true" />
        {{ t('conversation.document.downloadAction') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="copyable" :class="ITEM_CLASS" @select="emit('copy')">
        <IconContentCopy aria-hidden="true" />
        {{ t('globals.terms.copy') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="capabilities.forward" :class="ITEM_CLASS" @select="emit('forward')">
        <IconForward aria-hidden="true" />
        {{ t('conversation.message.forward') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheckBox from '~icons/material-symbols/check-box-outline'
import IconContentCopy from '~icons/material-symbols/content-copy-outline'
import IconDownload from '~icons/material-symbols/download-outline'
import IconForward from '~icons/material-symbols/forward-outline'
import IconReply from '~icons/material-symbols/reply-outline'
import IconReplyAll from '~icons/material-symbols/reply-all-outline'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { isPicture } from '@main/features/conversation/message/attachment/attachmentKinds'
import { canCopyPictures } from './hubItems'

const ITEM_CLASS = 'h-10 gap-2.5 rounded-lg px-2 text-[15px] leading-6 text-muted-foreground [&>svg]:!size-6'

const props = defineProps({
  item: { type: Object, required: true },
  capabilities: { type: Object, required: true }
})
const emit = defineEmits(['select', 'goToMessage', 'reply', 'download', 'copy', 'forward'])
const { t } = useI18n()

const copyable = computed(() => !!props.item.url || (isPicture(props.item.attachment) && canCopyPictures()))
</script>
