<template>
  <ContextMenu @update:open="(value) => emit('update:open', value)">
    <ContextMenuTrigger as-child :disabled="!enabled">
      <slot />
    </ContextMenuTrigger>
    <!-- As in WhatsApp Web, the quick reactions float above the menu, each on its own surface. -->
    <ContextMenuContent
      class="min-w-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
      :collision-padding="12"
    >
      <div v-if="capabilities.react" class="mb-2 w-max">
        <MessageReactionBar
          :current="currentReaction"
          :menu-item="ContextMenuItemPrimitive"
          @select="(emoji) => emit('react', emoji)"
          @more="emit('moreReactions')"
        />
      </div>
      <div
        :class="[MENU_SURFACE, 'flex w-max min-w-[183px] flex-col p-1']"
      >
        <ContextMenuItem
          v-if="showWhatsAppActions"
          :disabled="!capabilities.reply"
          @select="emit('reply')"
        >
          <IconReply aria-hidden="true" />
          {{ t('conversation.message.reply') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="capabilities.copy" @select="emit('copy')">
          <IconContentCopy aria-hidden="true" />
          {{ t('globals.terms.copy') }}
        </ContextMenuItem>
        <ContextMenuItem
          v-if="showWhatsAppActions"
          :disabled="!capabilities.react"
          @select="emit('moreReactions')"
        >
          <IconMood aria-hidden="true" />
          {{ t('conversation.message.react') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="capabilities.download" @select="emit('download')">
          <IconDownload aria-hidden="true" />
          {{ t('conversation.document.downloadAction') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="capabilities.forward" @select="emit('forward')">
          <IconForward aria-hidden="true" />
          {{ t('conversation.message.forward') }}
        </ContextMenuItem>
        <template v-if="canDeleteNote">
          <ContextMenuSeparator />
          <ContextMenuItem @select="emit('deleteNote')">
            <IconDelete aria-hidden="true" />
            {{ t('conversation.deletePrivateNote') }}
          </ContextMenuItem>
        </template>
        <p
          v-if="capabilities.blockedReason"
          class="mx-2 mt-1 max-w-[230px] border-t px-1 pb-1.5 pt-2 text-xs leading-4 text-muted-foreground"
        >
          {{ blockedHint }}
        </p>
      </div>
    </ContextMenuContent>
  </ContextMenu>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconForward from '~icons/material-symbols/forward-outline-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import { ContextMenuItem as ContextMenuItemPrimitive } from 'reka-ui'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import MessageReactionBar from './MessageReactionBar.vue'
import { MENU_SURFACE } from '@shared-ui/lib/surfaces'

const props = defineProps({
  capabilities: { type: Object, required: true },
  currentReaction: { type: String, default: '' },
  canDeleteNote: { type: Boolean, default: false }
})
const emit = defineEmits([
  'update:open',
  'reply',
  'react',
  'moreReactions',
  'forward',
  'copy',
  'download',
  'deleteNote'
])

const { t } = useI18n()

// Reply and react show on every WhatsApp message, greyed out with the reason when WhatsApp would refuse them.
const showWhatsAppActions = computed(() => props.capabilities.reply || !!props.capabilities.blockedReason)

const enabled = computed(
  () =>
    props.capabilities.menu ||
    props.capabilities.copy ||
    props.capabilities.download ||
    props.capabilities.forward ||
    props.canDeleteNote
)

const blockedHint = computed(() => {
  switch (props.capabilities.blockedReason) {
    case 'notLinked':
      return t('conversation.message.notLinked')
    case 'notLinkedYet':
      return t('conversation.message.notLinkedYet')
    case 'windowClosed':
      return t('conversation.forward.windowClosed')
    default:
      return ''
  }
})
</script>
