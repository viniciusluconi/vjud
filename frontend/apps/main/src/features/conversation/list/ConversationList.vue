<template>
  <div class="relative flex h-full min-h-0 flex-col overflow-hidden">
    <!-- Header, laid out as WhatsApp's chat list: title, then menu and new conversation. -->
    <div class="flex h-16 shrink-0 items-center gap-2 px-5 max-lg:pl-1 max-lg:pr-3">
      <SidebarTrigger v-if="isMobile" class="cursor-pointer" />
      <h1 class="min-w-0 flex-1 truncate text-[22px] font-bold leading-7 text-brand" :title="title">
        {{ title }}
      </h1>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0 max-lg:size-11"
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
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            size="icon"
            class="shrink-0 max-lg:size-11"
            :aria-label="t('conversation.newConversation')"
            @click="openNewConversation"
          >
            <IconAdd aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('conversation.newConversation') }}</TooltipContent>
      </Tooltip>
    </div>

    <!-- Search: filters the conversations already loaded as you type, then brings the server's results. -->
    <div class="shrink-0 px-5 pb-2.5 pt-0.5">
      <SearchInput
        v-model="searchTerm"
        :placeholder="t('conversation.search')"
        :clear-label="t('globals.messages.clearSearch')"
        :loading="searching"
        @keydown.esc="searchTerm = ''"
        @keydown.enter="openFirstResult"
      />
    </div>

    <!-- WhatsApp's filter chips, one at a time: everything, what is unread, one inbox's conversations, or the list
         picked in the menu that ends the row. -->
    <div role="group" :aria-label="t('globals.terms.filter', 2)" class="flex shrink-0 gap-2 px-5 pb-1.5">
      <div class="flex min-w-0 gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" :class="CHIP_CLASS" :aria-pressed="showsAll" @click="showAll">
          {{ t('conversation.filter.all') }}
        </button>
        <button
          type="button"
          :class="CHIP_CLASS"
          :aria-pressed="unreadOnly"
          @click="unreadOnly ? showAll() : conversationStore.showUnreadOnly()"
        >
          {{ t('conversation.filter.unread') }}
          <span v-if="unreadCount" class="text-xs font-normal tabular-nums">{{ unreadCount }}</span>
        </button>
        <button
          type="button"
          :class="CHIP_CLASS"
          :aria-pressed="favoritesOnly"
          @click="favoritesOnly ? showAll() : conversationStore.showFavorites()"
        >
          {{ t('conversation.filter.favorites') }}
        </button>
        <button v-if="shownList" type="button" :class="CHIP_CLASS" aria-pressed="true" @click="showAll">
          <component :is="shownList.icon" class="!size-4" aria-hidden="true" />
          <span class="max-w-48 truncate">{{ shownList.name }}</span>
        </button>
        <button
          v-for="inbox in inboxChips.length > 1 ? inboxChips : []"
          :key="inbox.id"
          type="button"
          :class="CHIP_CLASS"
          :aria-pressed="selectedInboxID === inbox.id"
          @click="selectedInboxID === inbox.id ? showAll() : conversationStore.setListInbox(inbox)"
        >
          <component
            :is="CHANNEL_ICONS[inbox.channel]"
            :class="['!size-4', CHIP_ICON_CLASSES[inbox.channel]]"
            aria-hidden="true"
          />
          {{ inbox.name }}
        </button>
      </div>
      <ConversationListMenu />
    </div>

    <PushNotificationsBanner v-if="!isSearching" />

    <!-- Bulk Action Toolbar (when items selected). Selection is off while searching. -->
    <ConversationBulkActionToolbar v-if="hasSelection && canBulkAct && !isSearching" />

    <!-- Content -->
    <div
      ref="listEl"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 pt-[7px]"
      @scroll.passive="loadNearEnd"
    >
      <!-- WhatsApp's way into the archived chats, over all of them. -->
      <button
        v-if="!isSearching && showsAll && conversationStore.archivedCount"
        type="button"
        class="mb-1 flex h-12 w-full items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] text-left text-base text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]"
        data-testid="archived-conversations"
        @click="conversationStore.showList({ type: CONVERSATION_LIST_TYPE.ARCHIVED })"
      >
        <span class="flex w-12 shrink-0 justify-center text-muted-foreground">
          <IconArchive class="size-5" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1 truncate">{{ t('conversation.archived') }}</span>
        <span class="text-xs tabular-nums text-muted-foreground">{{ conversationStore.archivedCount }}</span>
      </button>

      <!-- The AI assistants' conversations with the team stay pinned first. They are in no inbox or other list. -->
      <AIThreadRows v-if="!isSearching && (showsAll || unreadOnly)" :unread-only="unreadOnly" />

      <EmptyList
        v-if="showEmpty"
        key="empty"
        class="px-4 py-8"
        :title="t(emptyTitle)"
        :icon="unreadOnly ? IconMarkChatRead : IconInbox"
      >
        <Button v-if="!showsAll" type="button" variant="link" class="mt-2" @click="showAll">
          {{ t('conversation.seeAll') }}
        </Button>
      </EmptyList>

      <EmptyList
        v-if="showNoMatches"
        key="no-matches"
        class="px-4 py-8"
        :title="t('globals.messages.noResultsFor', { query: trimmedSearchTerm })"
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

      <ListSectionTitle v-if="isSearching && (rows.length || foundElsewhere.length)">
        {{ t('globals.terms.conversation', 2) }}
      </ListSectionTitle>

      <!-- 4px between the rounded cards, as in WhatsApp. -->
      <div v-if="!hasErrored && !conversationStore.conversations.loading" class="flex flex-col gap-1">
        <template v-for="conversation in rows" :key="conversation.uuid">
          <JunoListItem v-if="conversation === junoRow" :message="junoStore.last" />
          <ConversationListItem
            v-else
            :conversation="conversation"
            :open-uuid="route.params.uuid"
            :contactFullName="conversationStore.getContactFullName(conversation.uuid)"
            :selectable="!isSearching"
            :term="trimmedSearchTerm"
          />
        </template>
        <ListSearchRow
          v-for="conversation in foundElsewhere"
          :key="conversation.uuid"
          :item="conversation"
          :term="foundConversations.searchedTerm"
          :now="now"
        />
      </div>

      <!-- A whole number typed in the search: write to it without going through "new conversation". -->
      <TypedNumberResults
        v-if="typedNumber.hasResults"
        :contacts="typedNumber.contacts"
        :new-number="typedNumber.newNumber"
        :inbox-name="typedNumber.inboxes.length > 1 ? typedNumber.inbox?.name : ''"
        :busy="typedNumber.busy"
        @pick-contact="(contact) => openTyped(typedNumber.pickContact(contact))"
        @pick-number="openTyped(typedNumber.pickNumber())"
      />

      <!-- Over a list that is only part of the conversations, the search stays in it; the full one looks in all of them. -->
      <router-link
        v-if="canSearchEverywhere"
        :to="searchRoute"
        class="flex h-[72px] items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] text-sm text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]"
      >
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          <IconSearch class="size-6" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-base leading-[21px]">{{ t('conversation.searchEverywhere') }}</span>
          <span class="mt-0.5 block truncate text-sm leading-5 text-muted-foreground">“{{ trimmedSearchTerm }}”</span>
        </span>
      </router-link>

      <template v-if="foundMessages.results.length">
        <ListSectionTitle>{{ t('globals.terms.message', 2) }}</ListSectionTitle>
        <div class="flex flex-col gap-1">
          <ListSearchRow
            v-for="message in foundMessages.results"
            :key="message.uuid"
            :item="message"
            is-message
            :term="foundMessages.searchedTerm"
            :now="now"
          />
        </div>
        <div v-if="foundMessages.hasMore" ref="moreMessages" class="flex h-14 items-center justify-center">
          <Spinner v-if="foundMessages.loadingMore" size="sm" variant="muted" :absolute="false" />
        </div>
      </template>

      <div
        v-if="searchFailed"
        class="flex flex-col items-center gap-3 px-6 py-8 text-center text-sm text-muted-foreground"
        role="alert"
      >
        <p>{{ t('globals.messages.somethingWentWrong') }}</p>
        <Button type="button" variant="outline" size="sm" @click="searchServer">
          {{ t('globals.terms.tryAgain') }}
        </Button>
      </div>

      <div v-if="conversationStore.conversations.loading" class="flex flex-col gap-1">
        <ConversationListItemSkeleton v-for="i in 12" :key="i" :index="i - 1" />
      </div>

      <!-- Older conversations come as the list is scrolled; the button is for when that fails. -->
      <div
        v-if="!isSearching && !hasErrored && conversationStore.conversations.hasMore"
        class="flex h-14 items-center justify-center"
      >
        <Spinner v-if="conversationStore.conversations.fetching" size="sm" variant="muted" :absolute="false" />
        <Button
          v-else
          type="button"
          variant="ghost"
          size="sm"
          class="max-md:h-11"
          @click="conversationStore.fetchNextConversations"
        >
          {{ t('globals.terms.loadMore') }}
        </Button>
      </div>
    </div>

    <NewChatPanel />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useIntersectionObserver, useNow } from '@vueuse/core'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconArchive from '~icons/material-symbols/archive-outline-rounded'
import IconFeedback from '~icons/material-symbols/feedback-outline-rounded'
import IconInbox from '~icons/material-symbols/inbox-outline-rounded'
import IconMarkChatRead from '~icons/material-symbols/mark-chat-read-outline-rounded'
import IconKeyboard from '~icons/material-symbols/keyboard-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconSearchOff from '~icons/material-symbols/search-off-outline-rounded'
import { Button, buttonVariants } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { SidebarTrigger } from '@shared-ui/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { cn } from '@shared-ui/lib/utils'
import { useIsMobile } from '@shared-ui/composables'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { useConversationStore } from '@/stores/conversation'
import { useTeamStore } from '@/stores/team'
import { useInboxStore } from '@/stores/inbox'
import { useJunoStore } from '@/stores/juno'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useConversationLists } from '@/composables/useConversationLists'
import { useEmitter } from '@/composables/useEmitter'
import { useKeyboardShortcutsDialog } from '@/composables/useKeyboardShortcutsDialog'
import { CHANNEL_ICONS } from '@/constants/channelIcons'
import { CONVERSATION_LIST_TYPE } from '@/constants/conversation'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import EmptyList from '@/features/conversation/list/ConversationEmptyList.vue'
import ConversationBulkActionToolbar from '@/features/conversation/list/ConversationBulkActionToolbar.vue'
import ConversationListItem from '@/features/conversation/list/ConversationListItem.vue'
import ConversationListMenu from '@/features/conversation/list/ConversationListMenu.vue'
import ConversationListItemSkeleton from '@/features/conversation/list/ConversationListItemSkeleton.vue'
import PushNotificationsBanner from '@/features/conversation/list/PushNotificationsBanner.vue'
import ListSearchRow from '@/features/conversation/list/ListSearchRow.vue'
import ListSectionTitle from '@/features/conversation/list/ListSectionTitle.vue'
import { conversationMatchesSearch } from '@/features/conversation/list/conversationSearch'
import NewChatPanel from '@/features/conversation/newChat/NewChatPanel.vue'
import TypedNumberResults from '@/features/conversation/newChat/TypedNumberResults.vue'
import { useTypedNumberChat } from '@/features/conversation/newChat/useTypedNumberChat.js'
import AIThreadRows from '@/features/aiThread/AIThreadRows.vue'
import JunoListItem from '@/features/juno/JunoListItem.vue'
import { withJunoRow } from '@/features/juno/junoMessages'
import { emptyFilters, toFiltersJSON } from '@/features/search/searchFilters'
import { usePagedSearch } from '@/features/search/usePagedSearch'
import api from '@/api'

// The server needs at least this many characters.
const MIN_SEARCH_LENGTH = 3
const FOUND_PER_PAGE = 20
const LOAD_MORE_DISTANCE = 400

const CHIP_CLASS = cn(buttonVariants({ variant: 'chip', size: 'sm' }), 'shrink-0 gap-1.5 px-3 max-lg:h-9')

const CHIP_ICON_CLASSES = { whatsapp: 'text-brand' }

const conversationStore = useConversationStore()
const inboxStore = useInboxStore()
const teamStore = useTeamStore()
const junoStore = useJunoStore()
const router = useRouter()
const route = useRoute()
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

// Enabled inboxes get a chip; a disabled one keeps its chip only while it is the selected one.
const selectedInboxID = computed(() => Number(conversationStore.conversations.inbox?.id || 0))
const inboxChips = computed(() =>
  inboxStore.inboxes
    .filter((inbox) => inbox.enabled !== false || inbox.id === selectedInboxID.value)
    .map((inbox) => ({ id: inbox.id, name: inbox.name, channel: inbox.channel }))
    .sort((a, b) => a.id - b.id)
)
const unreadOnly = computed(() => conversationStore.conversations.unreadOnly)
const { shown: shownList } = useConversationLists()
const favoritesOnly = computed(() => conversationStore.conversations.listType === CONVERSATION_LIST_TYPE.FAVORITES)
const showsAll = computed(
  () => !selectedInboxID.value && !unreadOnly.value && !favoritesOnly.value && !shownList.value
)
const emptyTitle = computed(() => {
  if (unreadOnly.value) return 'conversation.noUnread'
  if (favoritesOnly.value) return 'conversation.noFavorites'
  if (shownList.value?.type === CONVERSATION_LIST_TYPE.ARCHIVED) return 'conversation.noArchived'
  return 'conversation.noConversationsFound'
})
const showAll = () => conversationStore.setListInbox(null)
const unreadCount = computed(() => {
  const count = conversationStore.sidebarCounts.unread
  return count > 99 ? '99+' : count
})
inboxStore.fetchInboxes()
// A remembered chip can point at an inbox since deleted or renamed: drop it or refresh its name.
watch(
  () => inboxStore.inboxes,
  (inboxes) => {
    const selected = conversationStore.conversations.inbox
    if (!selected || !inboxes.length) return
    const inbox = inboxes.find((item) => item.id === selected.id)
    if (!inbox) showAll()
    else if (inbox.name !== selected.name || inbox.channel !== selected.channel) {
      conversationStore.setListInbox(inbox, false)
    }
  },
  { immediate: true }
)

const searchTerm = ref('')
const trimmedSearchTerm = computed(() => searchTerm.value.trim())
const isSearching = computed(() => trimmedSearchTerm.value.length > 0)

// As in WhatsApp, the search brings conversations that are not loaded, and messages. In one inbox, only its own; the
// other lists have no such filter on the server.
const now = useNow({ interval: 60000 })
const searchesServer = computed(() => showsAll.value || selectedInboxID.value > 0)
const serverTerm = computed(() => (searchesServer.value ? trimmedSearchTerm.value : ''))
const askServer = (search) => (page) =>
  search({
    ...page,
    page_size: FOUND_PER_PAGE,
    filters: toFiltersJSON({ ...emptyFilters(), inbox: selectedInboxID.value || '' }) || undefined
  })
const searchOptions = { minLength: MIN_SEARCH_LENGTH }
const foundConversations = reactive(usePagedSearch(serverTerm, askServer(api.searchConversations), searchOptions))
const foundMessages = reactive(usePagedSearch(serverTerm, askServer(api.searchMessages), searchOptions))
const searching = computed(() => foundConversations.loading || foundMessages.loading)
const searchFailed = computed(() => foundConversations.failed || foundMessages.failed)
const searchServer = () => {
  foundConversations.search()
  foundMessages.search()
}
watch(selectedInboxID, searchServer)
const moreMessages = ref(null)
useIntersectionObserver(moreMessages, ([entry]) => entry?.isIntersecting && foundMessages.loadMore())

const visibleConversations = computed(() => {
  const list = conversationStore.conversationsList
  if (!isSearching.value) return list
  const found = new Set(foundConversations.results.map(({ uuid }) => uuid))
  return list.filter(
    (conversation) => found.has(conversation.uuid) || conversationMatchesSearch(conversation, trimmedSearchTerm.value)
  )
})
const foundElsewhere = computed(() => {
  const loaded = new Set(conversationStore.conversationsList.map(({ uuid }) => uuid))
  return foundConversations.results.filter(({ uuid }) => !loaded.has(uuid))
})

// Enter opens the first result, whatever it is. While the server looks, what shows may be of the text typed before.
const listEl = ref(null)
const openFirstResult = () => {
  if (isSearching.value && !searching.value) listEl.value?.querySelector('a[href], button')?.click()
}

const loadNearEnd = () => {
  const list = listEl.value
  if (!list || isSearching.value || conversationStore.conversations.fetchFailed) return
  if (list.scrollHeight - list.scrollTop - list.clientHeight < LOAD_MORE_DISTANCE) {
    conversationStore.fetchNextConversations()
  }
}
// A page may not fill a tall screen.
onMounted(loadNearEnd)
watch(() => conversationStore.conversationsList.length, loadNearEnd, { flush: 'post' })

// The conversation with Juno is a row from its first message until it is deleted. It is in no inbox or other list.
junoStore.ensureLoaded()
const junoRow = computed(() => {
  if (!junoStore.last || !(unreadOnly.value ? junoStore.unread.size : showsAll.value)) return null
  const row = {
    uuid: 'juno',
    contact: { first_name: t('juno.name') },
    last_message_at: junoStore.last.created_at
  }
  return conversationMatchesSearch(row, trimmedSearchTerm.value) ? row : null
})
const rows = computed(() =>
  junoRow.value ? withJunoRow(visibleConversations.value, junoRow.value) : visibleConversations.value
)
const canSearchEverywhere = computed(
  () => trimmedSearchTerm.value.length >= MIN_SEARCH_LENGTH && !searchesServer.value && !hasErrored.value
)
const searchRoute = computed(() => ({
  name: 'search',
  query: isSearching.value ? { q: trimmedSearchTerm.value } : {}
}))

const typedNumber = reactive(useTypedNumberChat(trimmedSearchTerm))
// The search ends once the chat opens, as the list has to show it.
const openTyped = async (opening) => {
  if (await opening) searchTerm.value = ''
}

// Bulk actions apply to every selected conversation, hidden ones included: start searching with none.
watch(isSearching, (searching) => {
  if (searching) conversationStore.clearSelection()
})

const openNewConversation = () => emitter.emit(EMITTER_EVENTS.OPEN_CREATE_CONVERSATION, {})

const hasSelection = computed(() => conversationStore.selectedCount > 0)

const hasErrored = computed(() => !!conversationStore.conversations.errorMessage)
const showEmpty = computed(
  () =>
    !isSearching.value &&
    !rows.value.length &&
    !hasErrored.value &&
    !conversationStore.conversations.loading &&
    conversationStore.conversations.initialized
)
const showNoMatches = computed(
  () =>
    isSearching.value &&
    rows.value.length === 0 &&
    foundElsewhere.value.length === 0 &&
    foundMessages.results.length === 0 &&
    !searching.value &&
    !searchFailed.value &&
    !typedNumber.loading &&
    !typedNumber.hasResults &&
    !hasErrored.value &&
    !conversationStore.conversations.loading
)
</script>
