<template>
  <!-- WhatsApp's menu on a message of Meta AI: the quick reactions over it, then what can be done with it. -->
  <ContextMenu @update:open="(value) => emit('update:open', value)">
    <ContextMenuTrigger as-child :disabled="disabled">
      <slot />
    </ContextMenuTrigger>
    <ContextMenuContent
      class="min-w-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none"
      :collision-padding="12"
      @close-auto-focus="onClosed"
    >
      <div class="mb-2 w-max">
        <MessageReactionBar
          :current="message.reaction"
          :menu-item="ContextMenuItemPrimitive"
          @select="(emoji) => emit('react', emoji)"
          @more="picked = 'moreReactions'"
        />
      </div>
      <div
        class="flex w-max min-w-[183px] flex-col rounded-2xl border border-black/10 bg-popover p-1 text-popover-foreground shadow-[0_12px_16px_-4px_rgba(10,10,10,0.1),0_4px_6px_-2px_rgba(10,10,10,0.05)] dark:border-white/10"
      >
        <ContextMenuItem class="cursor-pointer" @select="picked = 'reply'">
          <IconReply aria-hidden="true" />
          {{ t('conversation.message.reply') }}
        </ContextMenuItem>
        <ContextMenuItem v-if="message.content" class="cursor-pointer" @select="emit('copy')">
          <IconContentCopy aria-hidden="true" />
          {{ t('globals.terms.copy') }}
        </ContextMenuItem>
        <ContextMenuItem class="cursor-pointer" @select="picked = 'moreReactions'">
          <IconAddReaction aria-hidden="true" />
          {{ t('conversation.message.react') }}
        </ContextMenuItem>
        <ContextMenuItem class="cursor-pointer" @select="emit('mark', { starred: !message.starred })">
          <component :is="message.starred ? IconStarFilled : IconStar" aria-hidden="true" />
          {{ t(message.starred ? 'juno.unstar' : 'juno.star') }}
        </ContextMenuItem>
        <template v-if="!isMine(message)">
          <ContextMenuItem
            v-for="opinion in OPINIONS"
            :key="opinion.value"
            class="cursor-pointer"
            :aria-checked="message.feedback === opinion.value"
            @select="emit('mark', { feedback: message.feedback === opinion.value ? '' : opinion.value })"
          >
            <component :is="message.feedback === opinion.value ? opinion.chosenIcon : opinion.icon" aria-hidden="true" />
            {{ t(opinion.label) }}
          </ContextMenuItem>
        </template>
        <ContextMenuItem class="cursor-pointer" @select="emit('select')">
          <IconCheckBox aria-hidden="true" />
          {{ t('globals.terms.select') }}
        </ContextMenuItem>
        <ContextMenuSeparator class="mx-2 my-1" />
        <ContextMenuItem class="cursor-pointer text-destructive focus:text-destructive" @select="emit('delete')">
          <IconDelete aria-hidden="true" />
          {{ t('globals.messages.delete') }}
        </ContextMenuItem>
      </div>
    </ContextMenuContent>
  </ContextMenu>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ContextMenuItem as ContextMenuItemPrimitive } from 'reka-ui'
import IconAddReaction from '~icons/material-symbols/add-reaction-outline'
import IconCheckBox from '~icons/material-symbols/check-box-outline'
import IconContentCopy from '~icons/material-symbols/content-copy-outline'
import IconDelete from '~icons/material-symbols/delete-outline'
import IconReply from '~icons/material-symbols/reply-outline'
import IconStar from '~icons/material-symbols/star-outline'
import IconStarFilled from '~icons/material-symbols/star'
import IconThumbDown from '~icons/material-symbols/thumb-down-outline'
import IconThumbDownFilled from '~icons/material-symbols/thumb-down'
import IconThumbUp from '~icons/material-symbols/thumb-up-outline'
import IconThumbUpFilled from '~icons/material-symbols/thumb-up'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import MessageReactionBar from '@main/features/conversation/message/MessageReactionBar.vue'
import { isMine } from './junoMessages'

const OPINIONS = [
  { value: 'good', label: 'juno.goodAnswer', icon: IconThumbUp, chosenIcon: IconThumbUpFilled },
  { value: 'bad', label: 'juno.badAnswer', icon: IconThumbDown, chosenIcon: IconThumbDownFilled }
]

defineProps({
  message: { type: Object, required: true },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:open', 'reply', 'copy', 'react', 'moreReactions', 'mark', 'select', 'delete'])
const { t } = useI18n()

// These take the focus elsewhere, so they start once the menu has closed and given it back.
const picked = ref('')
const onClosed = (event) => {
  if (!picked.value) return
  event.preventDefault()
  emit(picked.value)
  picked.value = ''
}
</script>
