<template>
  <div class="relative flex h-full min-h-0 flex-col overflow-hidden">
    <!-- Header, laid out as WhatsApp's chat list: title, then menu and new conversation. -->
    <div class="flex h-16 shrink-0 items-center gap-2 px-5 max-lg:pl-1 max-lg:pr-3">
      <SidebarTrigger v-if="isMobile" class="cursor-pointer" />
      <h1 class="min-w-0 flex-1 truncate text-xl font-bold text-foreground" :title="title">
        {{ title }}
      </h1>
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
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            type="button"
            size="icon"
            class="shrink-0 shadow-none max-lg:size-11"
            :aria-label="t('conversation.newConversation')"
            @click="openNewConversation"
          >
            <IconAdd aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ t('conversation.newConversation') }}</TooltipContent>
      </Tooltip>
    </div>

    <!-- Search: filters the conversations already loaded, as you type. -->
    <div class="shrink-0 px-5 pb-2.5 pt-0.5">
      <SearchInput
        v-model="searchTerm"
        :placeholder="t('conversation.search')"
        :clear-label="t('globals.messages.clearSearch')"
        input-class="h-10 rounded-full pl-12 max-lg:h-11"
        icon-class="left-4"
        @keydown.esc="searchTerm = ''"
      />
    </div>

    <!-- WhatsApp's filter chips, one per inbox: the list shows only that inbox's conversations. -->
    <div
      v-if="inboxChips.length > 1"
      role="group"
      :aria-label="t('globals.terms.inbox', 2)"
      class="-mt-0.5 flex shrink-0 gap-2 overflow-x-auto px-5 pb-1.5 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        :class="[CHIP_CLASS, !selectedInboxID ? CHIP_ACTIVE_CLASS : CHIP_IDLE_CLASS]"
        :aria-pressed="!selectedInboxID"
        @click="conversationStore.setListInbox(null)"
      >
        {{ t('globals.messages.all') }}
      </button>
      <button
        v-for="inbox in inboxChips"
        :key="inbox.id"
        type="button"
        :class="[CHIP_CLASS, selectedInboxID === inbox.id ? CHIP_ACTIVE_CLASS : CHIP_IDLE_CLASS]"
        :aria-pressed="selectedInboxID === inbox.id"
        @click="conversationStore.setListInbox(selectedInboxID === inbox.id ? null : inbox)"
      >
        <component
          :is="chipIcon(inbox.channel).icon"
          :class="['size-4 shrink-0', chipIcon(inbox.channel).class]"
          aria-hidden="true"
        />
        {{ inbox.name }}
      </button>
    </div>

    <PushNotificationsBanner v-if="!isSearching" />

    <!-- Bulk Action Toolbar (when items selected). Selection is off while searching. -->
    <ConversationBulkActionToolbar v-if="hasSelection && canBulkAct && !isSearching" />

    <!-- Content -->
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 pt-[7px]">
      <!-- The AI assistants' conversations with the team stay pinned first. -->
      <AIThreadRows v-if="!isSearching" />

      <!-- The full search also finds conversations that are not loaded in the list. -->
      <router-link
        v-if="canSearchEverywhere"
        :to="searchRoute"
        class="flex h-[72px] items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] text-sm text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring can-hover:hover:bg-[var(--chat-hover)]"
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

      <!-- 4px between the rounded cards, as in WhatsApp. -->
      <div v-if="!hasErrored && !conversationStore.conversations.loading" class="flex flex-col gap-1">
        <template v-for="conversation in rows" :key="conversation.uuid">
          <JunoListItem v-if="conversation === junoRow" :message="junoStore.last" />
          <ConversationListItem
            v-else
            :conversation="conversation"
            :currentConversation="noneOpen ? null : conversationStore.current"
            :contactFullName="conversationStore.getContactFullName(conversation.uuid)"
            :selectable="!isSearching"
          />
        </template>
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

      <div v-if="conversationStore.conversations.loading" class="flex flex-col gap-1">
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

    <NewChatPanel />
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/add-outline'
import IconFeedback from '~icons/material-symbols/feedback-outline'
import IconInbox from '~icons/material-symbols/inbox-outline'
import IconMail from '~icons/material-symbols/mail-outline'
import IconWebsite from '~icons/material-symbols/language'
import IconKeyboard from '~icons/material-symbols/keyboard-outline'
import IconMoreVert from '~icons/material-symbols/more-vert-outline'
import IconProgressActivity from '~icons/material-symbols/progress-activity-outline'
import IconSearch from '~icons/material-symbols/search-outline'
import IconSearchOff from '~icons/material-symbols/search-off-outline'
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
import { useInboxStore } from '@/stores/inbox'
import { useJunoStore } from '@/stores/juno'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useEmitter } from '@/composables/useEmitter'
import { useKeyboardShortcutsDialog } from '@/composables/useKeyboardShortcutsDialog'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import EmptyList from '@/features/conversation/list/ConversationEmptyList.vue'
import ConversationBulkActionToolbar from '@/features/conversation/list/ConversationBulkActionToolbar.vue'
import ConversationListItem from '@/features/conversation/list/ConversationListItem.vue'
import ConversationListItemSkeleton from '@/features/conversation/list/ConversationListItemSkeleton.vue'
import PushNotificationsBanner from '@/features/conversation/list/PushNotificationsBanner.vue'
import { conversationMatchesSearch } from '@/features/conversation/list/conversationSearch'
import NewChatPanel from '@/features/conversation/newChat/NewChatPanel.vue'
import TypedNumberResults from '@/features/conversation/newChat/TypedNumberResults.vue'
import { useTypedNumberChat } from '@/features/conversation/newChat/useTypedNumberChat.js'
import AIThreadRows from '@/features/aiThread/AIThreadRows.vue'
import JunoListItem from '@/features/juno/JunoListItem.vue'
import { previewText, withJunoRow } from '@/features/juno/junoMessages'

const HEADER_BUTTON_CLASS =
  'shrink-0 text-foreground hover:bg-[var(--chat-hover)] hover:text-foreground max-lg:size-11'
// The full search page needs at least this many characters.
const MIN_FULL_SEARCH_LENGTH = 3

const CHIP_CLASS =
  'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:h-9'
const CHIP_IDLE_CLASS =
  'border-input text-muted-foreground can-hover:hover:bg-[var(--chat-hover)]'
const CHIP_ACTIVE_CLASS = 'border-primary/30 bg-accent text-primary'

// Each chip shows where its inbox's conversations come from: the website's chat, WhatsApp or e-mail.
const CHIP_ICONS = {
  livechat: { icon: IconWebsite, class: '' },
  whatsapp: { icon: WhatsAppIcon, class: 'text-[#25D366]' },
  email: { icon: IconMail, class: '' }
}
const chipIcon = (channel) => CHIP_ICONS[channel] || CHIP_ICONS.email

const conversationStore = useConversationStore()
const inboxStore = useInboxStore()
const teamStore = useTeamStore()
const junoStore = useJunoStore()
const router = useRouter()
const route = useRoute()
// With Juno's or an AI assistant's conversation, or a chat not started yet, open, no customer's row is the current one.
const noneOpen = computed(() =>
  ['inbox-ai-conversation', 'inbox-juno-conversation', 'inbox-new-conversation'].includes(route.name)
)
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
inboxStore.fetchInboxes()
// A remembered chip can point at an inbox since deleted or renamed: drop it or refresh its name.
watch(
  () => inboxStore.inboxes,
  (inboxes) => {
    const selected = conversationStore.conversations.inbox
    if (!selected || !inboxes.length) return
    const inbox = inboxes.find((item) => item.id === selected.id)
    if (!inbox) conversationStore.setListInbox(null)
    else if (inbox.name !== selected.name || inbox.channel !== selected.channel) {
      conversationStore.setListInbox(inbox, false)
    }
  },
  { immediate: true }
)

const searchTerm = ref('')
const trimmedSearchTerm = computed(() => searchTerm.value.trim())
const isSearching = computed(() => trimmedSearchTerm.value.length > 0)
const visibleConversations = computed(() => {
  const list = conversationStore.conversationsList
  if (!isSearching.value) return list
  return list.filter((conversation) => conversationMatchesSearch(conversation, trimmedSearchTerm.value))
})

// The conversation with Juno is a row from its first message until it is deleted. It belongs to no inbox.
junoStore.ensureLoaded()
const junoRow = computed(() => {
  if (!junoStore.last || selectedInboxID.value) return null
  const row = {
    uuid: 'juno',
    contact: { first_name: t('juno.name') },
    last_message: previewText(junoStore.last, t),
    last_message_at: junoStore.last.created_at
  }
  return conversationMatchesSearch(row, trimmedSearchTerm.value) ? row : null
})
const rows = computed(() =>
  junoRow.value ? withJunoRow(visibleConversations.value, junoRow.value) : visibleConversations.value
)
const canSearchEverywhere = computed(
  () => trimmedSearchTerm.value.length >= MIN_FULL_SEARCH_LENGTH && !hasErrored.value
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

const hasConversations = computed(() => conversationStore.conversationsList.length !== 0)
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
    !typedNumber.loading &&
    !typedNumber.hasResults &&
    !hasErrored.value &&
    !conversationStore.conversations.loading
)
</script>
