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
        class="flex w-max min-w-[183px] max-w-[260px] flex-col rounded-2xl border border-black/10 bg-popover p-1 text-popover-foreground shadow-[0_12px_16px_-4px_rgba(10,10,10,0.1),0_4px_6px_-2px_rgba(10,10,10,0.05)] dark:border-white/10"
      >
        <ContextMenuItem
          v-if="showWhatsAppActions"
          :class="ITEM_CLASS"
          :disabled="!capabilities.reply"
          @select="emit('reply')"
        >
          <IconReply aria-hidden="true" />
          {{ t('conversation.message.reply') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="capabilities.copy" :class="ITEM_CLASS" @select="emit('copy')">
          <IconContentCopy aria-hidden="true" />
          {{ t('globals.terms.copy') }}
        </ContextMenuItem>
        <ContextMenuItem
          v-if="showWhatsAppActions"
          :class="ITEM_CLASS"
          :disabled="!capabilities.react"
          @select="emit('moreReactions')"
        >
          <IconAddReaction aria-hidden="true" />
          {{ t('conversation.message.react') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="capabilities.forward" :class="ITEM_CLASS" @select="emit('forward')">
          <IconForward aria-hidden="true" />
          {{ t('conversation.message.forward') }}
        </ContextMenuItem>
        <template v-if="canDeleteNote">
          <ContextMenuSeparator class="mx-2 my-1" />
          <ContextMenuItem
            :class="[ITEM_CLASS, 'text-destructive focus:text-destructive']"
            @select="emit('deleteNote')"
          >
            <IconDelete aria-hidden="true" />
            {{ t('conversation.deletePrivateNote') }}
          </ContextMenuItem>
        </template>
        <p
          v-if="capabilities.blockedReason"
          class="border-t border-border px-2.5 pb-1.5 pt-2 text-xs leading-4 text-muted-foreground"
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
import IconAddReaction from '~icons/material-symbols/add-reaction-outline'
import IconContentCopy from '~icons/material-symbols/content-copy-outline'
import IconDelete from '~icons/material-symbols/delete-outline'
import IconForward from '~icons/material-symbols/forward-outline'
import IconReply from '~icons/material-symbols/reply-outline'
import { ContextMenuItem as ContextMenuItemPrimitive } from 'reka-ui'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import MessageReactionBar from './MessageReactionBar.vue'

// WhatsApp's message menu: 36px rows with 12px corners inside a 16px-cornered panel, 18px icons.
const ITEM_CLASS = 'cursor-pointer'

const props = defineProps({
  capabilities: { type: Object, required: true },
  currentReaction: { type: String, default: '' },
  canDeleteNote: { type: Boolean, default: false }
})
const emit = defineEmits(['update:open', 'reply', 'react', 'moreReactions', 'forward', 'copy', 'deleteNote'])

const { t } = useI18n()

// Reply and react show on every WhatsApp message, greyed out with the reason when WhatsApp would refuse them.
const showWhatsAppActions = computed(() => props.capabilities.reply || !!props.capabilities.blockedReason)

const enabled = computed(
  () => props.capabilities.menu || props.capabilities.copy || props.capabilities.forward || props.canDeleteNote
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
