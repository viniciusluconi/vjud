<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Header -->
    <div class="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3">
      <SidebarTrigger class="cursor-pointer" />
      <h1 class="ui-heading min-w-0 truncate" :title="title">{{ title }}</h1>
    </div>

    <!-- Bulk Action Toolbar (when items selected). The list itself has no filters or sorting. -->
    <ConversationBulkActionToolbar v-if="hasSelection && canBulkAct" />

    <!-- Content -->
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <EmptyList
        v-if="showEmpty"
        key="empty"
        class="px-4 py-8"
        :title="t('conversation.noConversationsFound')"
        :icon="Inbox"
      />

      <EmptyList
        v-if="hasErrored"
        key="error"
        class="px-4 py-8"
        :title="t('conversation.couldNotFetch')"
        :message="conversationStore.conversations.errorMessage"
        :icon="MessageCircleWarning"
      />

      <div
        v-if="!hasErrored && !conversationStore.conversations.loading"
        class="divide-y divide-border"
        :class="{ 'border-b border-border': hasConversations }"
      >
        <ConversationListItem
          v-for="conversation in conversationStore.conversationsList"
          :key="conversation.uuid"
          :conversation="conversation"
          :currentConversation="conversationStore.current"
          :contactFullName="conversationStore.getContactFullName(conversation.uuid)"
          class="transition-colors duration-200"
        />
      </div>

      <div v-if="conversationStore.conversations.loading">
        <ConversationListItemSkeleton v-for="i in 12" :key="i" :index="i - 1" />
      </div>

      <!-- Load More -->
      <div
        v-if="!hasErrored && (conversationStore.conversations.hasMore || hasConversations)"
        class="flex justify-center items-center p-5"
      >
        <Button
          v-if="conversationStore.conversations.hasMore"
          type="button"
          variant="ghost"
          size="sm"
          @click="conversationStore.fetchNextConversations"
          :disabled="conversationStore.conversations.fetching"
          :aria-busy="conversationStore.conversations.fetching || undefined"
          class="text-muted-foreground max-md:h-11 [&_svg]:size-3.5"
        >
          <Loader2
            v-if="conversationStore.conversations.fetching"
            class="animate-spin"
            aria-hidden="true"
          />
          {{
            conversationStore.conversations.fetching
              ? t('globals.terms.loading')
              : t('globals.terms.loadMore')
          }}
        </Button>
        <p
          class="text-sm text-muted-foreground"
          v-else-if="conversationStore.conversationsList.length > 10"
        >
          {{ $t('conversation.allLoaded') }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Inbox, MessageCircleWarning, Loader2 } from 'lucide-vue-next'
import { Button } from '@shared-ui/components/ui/button'
import { SidebarTrigger } from '@shared-ui/components/ui/sidebar'
import { useConversationStore } from '@/stores/conversation'
import { useTeamStore } from '@/stores/team'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import EmptyList from '@/features/conversation/list/ConversationEmptyList.vue'
import ConversationBulkActionToolbar from '@/features/conversation/list/ConversationBulkActionToolbar.vue'
import ConversationListItem from '@/features/conversation/list/ConversationListItem.vue'
import ConversationListItemSkeleton from '@/features/conversation/list/ConversationListItemSkeleton.vue'

const conversationStore = useConversationStore()
const teamStore = useTeamStore()
const { canBulkAct } = useBulkActionPermissions()
const { t } = useI18n()

watch(
  () => conversationStore.conversationsList
    .filter((conversation) => !conversation.assigned_user_id)
    .map((conversation) => conversation.assigned_team_id),
  teamStore.ensureTeamIDs,
  { immediate: true }
)

const hasSelection = computed(() => conversationStore.selectedCount > 0)

const title = computed(() => t('globals.terms.conversation', 2))

const hasConversations = computed(() => conversationStore.conversationsList.length !== 0)
const hasErrored = computed(() => !!conversationStore.conversations.errorMessage)
const showEmpty = computed(
  () =>
    !hasConversations.value &&
    !hasErrored.value &&
    !conversationStore.conversations.loading &&
    conversationStore.conversations.initialized
)
</script>
