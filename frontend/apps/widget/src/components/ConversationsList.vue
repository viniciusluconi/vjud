<template>
  <div>
    <div v-if="chatStore.isLoadingConversations" class="py-8">
      <Spinner size="md" :absolute="false" :text="$t('globals.terms.loading')" />
    </div>

    <div
      v-else-if="!chatStore.hasConversations"
      class="flex flex-col items-center justify-center py-12 px-4"
    >
      <IconSpeakerNotesOff class="w-10 h-10 text-muted-foreground mb-4" />
      <h4 class="text-sm text-muted-foreground mb-2">{{ $t('globals.messages.noMessagesYet') }}</h4>
    </div>

    <!-- The hovered row hides its own divider and the one of the row above it. -->
    <div v-else class="px-2.5">
      <button
        v-for="conversation in chatStore.getConversations"
        :key="conversation.uuid"
        type="button"
        class="group flex w-full items-center gap-3 rounded-lg px-3 text-left transition-colors can-hover:hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring can-hover:[&:has(+button:hover)>div]:border-transparent"
        @click="openConversation(conversation.uuid)"
      >
        <Avatar class="size-10 flex-shrink-0">
          <AvatarImage :src="avatarUrl(conversation)" />
          <AvatarFallback :text="avatarText(conversation)">{{
            avatarFallback(conversation)
          }}</AvatarFallback>
        </Avatar>
        <div
          class="flex min-w-0 flex-1 flex-col border-b border-border py-4 group-last:border-b-0 can-hover:group-hover:border-transparent"
        >
          <div class="flex items-center justify-between gap-2">
            <span
              class="min-w-0 truncate text-sm leading-[21px] text-foreground"
              :class="{ 'font-semibold': conversation.unread_message_count > 0 }"
              >{{ partnerName(conversation) }}</span
            >
            <span class="flex-shrink-0 text-sm leading-[21px] text-muted-foreground">{{
              getRelativeTime(new Date(conversation.last_message.created_at))
            }}</span>
          </div>
          <div class="flex items-center gap-2">
            <p
              class="min-w-0 flex-1 truncate text-sm leading-[21px]"
              :class="
                conversation.unread_message_count > 0
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground'
              "
            >
              <template v-if="isUserMessage(conversation.last_message?.author)"
                >{{ senderLabel(conversation) }}: </template
              >{{ lastMessagePreview(conversation.last_message, t) }}
            </p>
            <UnreadCountBadge :count="conversation.unread_message_count" class="flex-shrink-0" />
          </div>
        </div>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import IconSpeakerNotesOff from '~icons/material-symbols/speaker-notes-off-outline-rounded'
import { useI18n } from 'vue-i18n'
import { useChatStore } from '@widget/store/chat.js'
import { useWidgetStore } from '@widget/store/widget.js'
import { getRelativeTime } from '@shared-ui/utils/datetime.js'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { Spinner } from '@shared-ui/components/ui/spinner'
import UnreadCountBadge from './UnreadCountBadge.vue'
import { lastMessagePreview } from '@widget/utils/messagePreview.js'
import { useConversationAvatar } from '@widget/composables/useConversationAvatar.js'

const chatStore = useChatStore()
const widgetStore = useWidgetStore()
const { t } = useI18n()
const { senderLabel, partnerName, avatarUrl, avatarFallback, avatarText, isUserMessage } = useConversationAvatar()

async function openConversation(conversationUUID) {
  widgetStore.navigateToChat()
  const success = await chatStore.loadConversation(conversationUUID)
  if (!success) {
    widgetStore.navigateToMessages()
  }
}

onMounted(() => {
  chatStore.fetchConversations()
})
</script>
