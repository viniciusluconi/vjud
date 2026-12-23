<template>
  <button
    type="button"
    class="ld-card block w-full px-5 py-4 text-left transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    @click="continueConversation"
  >
    <div class="mb-3 text-sm font-semibold leading-5 text-foreground">
      {{ $t('globals.messages.continueConversation') }}
    </div>
    <div class="flex items-center gap-3">
      <Avatar class="size-10 shrink-0">
        <AvatarImage :src="avatarUrl(conversation)" />
        <AvatarFallback :text="avatarText(conversation)">{{
          avatarFallback(conversation)
        }}</AvatarFallback>
      </Avatar>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <p class="min-w-0 flex-1 truncate text-sm leading-[21px] text-foreground">
            {{ lastMessagePreview(conversation.last_message, t) }}
          </p>
          <UnreadCountBadge :count="conversation.unread_message_count" class="shrink-0" />
        </div>
        <p class="truncate text-sm leading-[21px] text-muted-foreground">
          {{ authorDisplayName }} ·
          {{ getRelativeTime(new Date(conversation.last_message.created_at)) }}
        </p>
      </div>
      <IconChevronRight class="size-5 shrink-0 text-primary" aria-hidden="true" />
    </div>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import IconChevronRight from '~icons/material-symbols/chevron-right-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import UnreadCountBadge from '@widget/components/UnreadCountBadge.vue'
import { getRelativeTime } from '@shared-ui/utils/datetime.js'
import { useChatStore } from '@widget/store/chat.js'
import { useWidgetStore } from '@widget/store/widget.js'
import { lastMessagePreview } from '@widget/utils/messagePreview.js'
import { useConversationAvatar } from '@widget/composables/useConversationAvatar.js'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  conversation: {
    type: Object,
    required: true
  }
})

const chatStore = useChatStore()
const widgetStore = useWidgetStore()
const { t } = useI18n()
const { avatarUrl, avatarFallback, avatarText, isUserMessage } = useConversationAvatar()

const authorDisplayName = computed(() => {
  const author = props.conversation.last_message.author
  if (!author) return t('globals.terms.someone')
  if (isUserMessage(author)) return t('globals.terms.you')
  return author.first_name || t('globals.terms.someone')
})

const continueConversation = async () => {
  widgetStore.navigateToChat()
  await chatStore.loadConversation(props.conversation.uuid)
}
</script>
