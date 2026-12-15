<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Header, laid out as WhatsApp's chat list: title, then new conversation and menu. -->
    <div class="flex h-14 shrink-0 items-center gap-1 pl-4 pr-2 max-lg:pl-1">
      <SidebarTrigger v-if="isMobile" class="cursor-pointer" />
      <h1 class="min-w-0 flex-1 truncate text-xl font-bold text-foreground" :title="title">
        {{ title }}
      </h1>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :class="HEADER_BUTTON_CLASS"
            :aria-label="t('conversation.newConversation')"
            @click="openNewConversation"
          >
            <IconAddComment aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('conversation.newConversation') }}</TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :class="HEADER_BUTTON_CLASS"
            :aria-label="t('globals.messages.moreActions')"
          >
            <IconMoreVert aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-56">
          <DropdownMenuItem @click="router.push(searchRoute)">
            <IconSearch aria-hidden="true" />
            {{ t('search.advancedSearch') }}
          </DropdownMenuItem>
          <DropdownMenuItem @click="shortcutsDialog.show">
            <IconKeyboard aria-hidden="true" />
            {{ t('navigation.keyboardShortcuts') }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>

    <!-- Search: filters the conversations already loaded, as you type. -->
    <div class="shrink-0 px-3 pb-2">
      <SearchInput
        v-model="searchTerm"
        :placeholder="t('conversation.search')"
        :clear-label="t('globals.messages.clearSearch')"
        input-class="h-10 rounded-full border-transparent bg-[var(--chat-hover)] shadow-none focus-visible:ring-2 max-lg:h-11"
        @keydown.esc="searchTerm = ''"
      />
    </div>

    <!-- Bulk Action Toolbar (when items selected). Selection is off while searching. -->
    <ConversationBulkActionToolbar v-if="hasSelection && canBulkAct && !isSearching" />

    <!-- Content -->
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
      <!-- The AI assistants' conversations with the team stay pinned first. -->
      <AIThreadRows v-if="!isSearching" />

      <!-- The full search also finds conversations that are not loaded in the list. -->
      <router-link
        v-if="canSearchEverywhere"
        :to="searchRoute"
        class="flex h-[72px] items-center gap-[15px] rounded-lg pl-[13px] pr-4 text-sm text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]"
      >
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary"
          aria-hidden="true"
        >
          <IconSearch class="size-5" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate font-medium">{{ t('conversation.searchEverywhere') }}</span>
          <span class="block truncate text-muted-foreground">“{{ trimmedSearchTerm }}”</span>
        </span>
      </router-link>

      <EmptyList
        v-if="showEmpty"
        key="empty"
        class="px-4 py-8"
        :title="t('conversation.noConversationsFound')"
        :icon="IconInbox"
      />

      <EmptyList
        v-if="showNoMatches"
        key="no-matches"
        class="px-4 py-8"
        :title="t('globals.messages.noResultsFor', { query: trimmedSearchTerm })"
        message=""
        :icon="IconSearchOff"
      />

      <EmptyList
        v-if="hasErrored"
        key="error"
        class="px-4 py-8"
        :title="t('conversation.couldNotFetch')"
        :message="conversationStore.conversations.errorMessage"
        :icon="IconFeedback"
      />

      <div v-if="!hasErrored && !conversationStore.conversations.loading">
        <ConversationListItem
          v-for="conversation in visibleConversations"
          :key="conversation.uuid"
          :conversation="conversation"
          :currentConversation="onAIThread ? null : conversationStore.current"
          :contactFullName="conversationStore.getContactFullName(conversation.uuid)"
          :selectable="!isSearching"
        />
      </div>

      <div v-if="conversationStore.conversations.loading">
        <ConversationListItemSkeleton v-for="i in 12" :key="i" :index="i - 1" />
      </div>

      <!-- Load More -->
      <div
        v-if="
          !isSearching &&
          !hasErrored &&
          (conversationStore.conversations.hasMore || hasConversations)
        "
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
          class="text-muted-foreground max-md:h-11"
        >
          <IconProgressActivity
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
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAddComment from '~icons/material-symbols/add-comment-outline-rounded'
import IconFeedback from '~icons/material-symbols/feedback-outline-rounded'
import IconInbox from '~icons/material-symbols/inbox-outline-rounded'
import IconKeyboard from '~icons/material-symbols/keyboard-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconSearchOff from '~icons/material-symbols/search-off-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { SidebarTrigger } from '@shared-ui/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { useIsMobile } from '@shared-ui/composables'
import { useConversationStore } from '@/stores/conversation'
import { useTeamStore } from '@/stores/team'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useEmitter } from '@/composables/useEmitter'
import { useKeyboardShortcutsDialog } from '@/composables/useKeyboardShortcutsDialog'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import EmptyList from '@/features/conversation/list/ConversationEmptyList.vue'
import ConversationBulkActionToolbar from '@/features/conversation/list/ConversationBulkActionToolbar.vue'
import ConversationListItem from '@/features/conversation/list/ConversationListItem.vue'
import ConversationListItemSkeleton from '@/features/conversation/list/ConversationListItemSkeleton.vue'
import { conversationMatchesSearch } from '@/features/conversation/list/conversationSearch'
import AIThreadRows from '@/features/aiThread/AIThreadRows.vue'

const HEADER_BUTTON_CLASS =
  'shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground max-lg:size-11'
// The full search page needs at least this many characters.
const MIN_FULL_SEARCH_LENGTH = 3

const conversationStore = useConversationStore()
const teamStore = useTeamStore()
const router = useRouter()
const route = useRoute()
// With an AI assistant's conversation open, no conversation row is the current one.
const onAIThread = computed(() => route.name === 'inbox-ai-conversation')
const emitter = useEmitter()
const isMobile = useIsMobile()
const shortcutsDialog = useKeyboardShortcutsDialog()
const { canBulkAct } = useBulkActionPermissions()
const { t } = useI18n()

watch(
  () => conversationStore.conversationsList
    .filter((conversation) => !conversation.assigned_user_id)
    .map((conversation) => conversation.assigned_team_id),
  teamStore.ensureTeamIDs,
  { immediate: true }
)

const title = computed(() => t('globals.terms.conversation', 2))

const searchTerm = ref('')
const trimmedSearchTerm = computed(() => searchTerm.value.trim())
const isSearching = computed(() => trimmedSearchTerm.value.length > 0)
const visibleConversations = computed(() => {
  const list = conversationStore.conversationsList
  if (!isSearching.value) return list
  return list.filter((conversation) => conversationMatchesSearch(conversation, trimmedSearchTerm.value))
})
const canSearchEverywhere = computed(
  () => trimmedSearchTerm.value.length >= MIN_FULL_SEARCH_LENGTH && !hasErrored.value
)
const searchRoute = computed(() => ({
  name: 'search',
  query: isSearching.value ? { q: trimmedSearchTerm.value } : {}
}))

// Bulk actions apply to every selected conversation, hidden ones included: start searching with none.
watch(isSearching, (searching) => {
  if (searching) conversationStore.clearSelection()
})

const openNewConversation = () => emitter.emit(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, {})

const hasSelection = computed(() => conversationStore.selectedCount > 0)

const hasConversations = computed(() => conversationStore.conversationsList.length !== 0)
const hasErrored = computed(() => !!conversationStore.conversations.errorMessage)
const showEmpty = computed(
  () =>
    !isSearching.value &&
    !hasConversations.value &&
    !hasErrored.value &&
    !conversationStore.conversations.loading &&
    conversationStore.conversations.initialized
)
const showNoMatches = computed(
  () =>
    isSearching.value &&
    visibleConversations.value.length === 0 &&
    !hasErrored.value &&
    !conversationStore.conversations.loading
)
</script>
