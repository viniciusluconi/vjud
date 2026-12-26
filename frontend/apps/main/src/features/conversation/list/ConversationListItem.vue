<template>
  <ContextMenu>
    <ContextMenuTrigger asChild>
      <!-- A WhatsApp Web row: 72px, rounded, grey under the pointer, a chevron for its menu. -->
      <router-link
        :to="conversationRoute"
        :aria-current="isCurrent ? 'page' : undefined"
        class="group relative flex h-[72px] cursor-pointer items-center gap-[15px] rounded-lg pl-[13px] pr-[15px] transition-colors duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        :class="rowClass"
      >
        <div class="relative size-12 flex-shrink-0">
          <Avatar
            class="size-12 rounded-full"
            :class="{ 'opacity-0': showCheckbox }"
            :aria-hidden="showCheckbox"
          >
            <AvatarImage :src="conversation.contact.avatar_url || ''" class="object-cover" />
            <AvatarFallback :name="contactFullName" />
          </Avatar>
          <!-- Checkboxes show once a conversation is selected, from the row's menu. -->
          <div
            v-if="showCheckbox"
            class="absolute inset-0 flex items-center justify-center"
            @click.prevent.stop="handleCheckboxClick"
          >
            <Checkbox
              :checked="isItemSelected"
              :aria-label="t('conversation.bulkActions.selectConversation')"
              class="size-5"
            />
          </div>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-2">
            <h3
              class="min-w-0 truncate text-base font-normal leading-[21px] text-foreground"
              :title="contactFullName"
            >
              <HighlightedText :text="contactFullName" :term="term" />
            </h3>
            <span
              v-if="shown.last_message_at"
              class="shrink-0 whitespace-nowrap text-xs leading-4 tabular-nums"
              :class="isUnread ? 'font-semibold text-brand' : 'text-muted-foreground'"
              :title="formatFullTimestamp(shown.last_message_at)"
            >
              {{ lastMessageTime }}
            </span>
          </div>

          <p
            v-if="showSubject && conversation.subject"
            class="truncate text-xs text-muted-foreground"
          >
            {{ conversation.subject }}
          </p>

          <div class="mt-0.5 flex h-5 items-center gap-1">
            <div class="flex min-w-0 flex-1 items-center text-sm leading-5 text-muted-foreground">
              <span v-if="isTyping" class="truncate text-brand">{{ $t('globals.terms.typing') }}</span>
              <span v-else-if="hasDraftForConversation && !isCurrent" class="truncate">
                <span class="text-brand">{{ $t('globals.terms.draft') }}:</span>
                {{ draftPreview }}
              </span>
              <!-- How far the message got and the kind of its file go before its text. -->
              <template v-else>
                <MessageSigns :signs="lastMessage.signs" />
                <span
                  v-if="conversation.inbox_channel === 'whatsapp'"
                  class="truncate [&_strong]:font-semibold"
                  v-html="formatWhatsAppPreview(lastMessage.text)"
                />
                <span v-else class="truncate">{{ lastMessage.text.slice(0, 200) }}</span>
              </template>
            </div>
            <!-- WhatsApp Business's labels: each tag's own icon and color; the names show on hover
                 and are read out. -->
            <Tooltip v-if="tagNames.length">
              <TooltipTrigger as-child>
                <span
                  class="flex h-5 shrink-0 items-center gap-0.5 text-xs text-muted-foreground"
                  role="img"
                  :aria-label="tagsLabel"
                  data-testid="conversation-tags"
                >
                  <TagIcon
                    v-for="name in tagNames.slice(0, SHOWN_TAGS)"
                    :key="name"
                    v-bind="tagStore.lookOfName(name)"
                    class="size-4"
                  />
                  <span v-if="tagNames.length > SHOWN_TAGS">+{{ tagNames.length - SHOWN_TAGS }}</span>
                </span>
              </TooltipTrigger>
              <TooltipContent class="max-w-64">{{ tagNames.join(', ') }}</TooltipContent>
            </Tooltip>
            <Tooltip v-if="conversation.assigned_user_id || conversation.assigned_team_id">
              <TooltipTrigger as-child>
                <span
                  class="flex size-5 shrink-0 items-center justify-center text-muted-foreground"
                  role="img"
                  :aria-label="ownerLabel"
                >
                  <!-- The assistant looks the same as its pinned conversation with the AI. -->
                  <AIThreadAvatar
                    v-if="assignedAgent?.type === 'ai_assistant'"
                    :url="assignedAgent.avatar_url || ''"
                    :name="ownerLabel"
                    size="xs"
                  />
                  <Avatar
                    v-else-if="assignedAgent || (!conversation.assigned_user_id && assignedTeam)"
                    :shape="assignedAgent ? 'circle' : 'square'"
                    class="size-5"
                  >
                    <AvatarImage
                      v-if="assignedAgent"
                      :src="assignedAgent.avatar_url || ''"
                      class="object-cover"
                    />
                    <AvatarFallback :name="ownerLabel" :group="!assignedAgent" />
                  </Avatar>
                  <component
                    :is="ownerIcon"
                    v-else
                    class="size-3"
                    aria-hidden="true"
                  />
                </span>
              </TooltipTrigger>
              <TooltipContent>{{ ownerLabel }}</TooltipContent>
            </Tooltip>
            <IconNotificationsOff
              v-if="conversationStore.isMuted(conversation.uuid)"
              class="size-5 shrink-0 text-muted-foreground"
              role="img"
              :aria-label="t('conversation.muted')"
            />
            <!-- WhatsApp's pin sits at the end of the row, beside the unread count. -->
            <IconKeep
              v-if="conversation.pinned"
              class="size-5 shrink-0 text-muted-foreground"
              role="img"
              :aria-label="t('conversation.pinned')"
            />
            <span
              v-if="isUnread"
              class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground"
            >
              {{ conversation.unread_message_count > 99 ? '99+' : conversation.unread_message_count }}
            </span>
            <!-- As in WhatsApp, the chevron slides in under the pointer and opens the row's menu.
                 Nothing clips it: the slot widens while the chevron fades in. Closed, it takes back the row's
                 gap, so the unread count ends where the time does. -->
            <div
              class="-ml-1 flex shrink-0 justify-end transition-[width,opacity] duration-75"
              :class="
                menuOpen
                  ? 'w-7 opacity-100'
                  : 'pointer-events-none w-0 opacity-0 can-hover:group-hover:pointer-events-auto can-hover:group-hover:w-7 can-hover:group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:w-7 group-focus-within:opacity-100'
              "
              @click.prevent.stop
            >
              <DropdownMenu v-model:open="menuOpen">
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    class="flex size-6 shrink-0 items-center justify-end text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    :aria-label="t('globals.messages.moreActions')"
                  >
                    <IconExpandMore class="size-6" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" class="min-w-56">
                  <ConversationRowMenu
                    kind="dropdown"
                    :conversation="conversation"
                    :selectable="selectable"
                    @block="askToBlock"
                    @delete="confirmingDelete = true"
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </router-link>
    </ContextMenuTrigger>
    <ContextMenuContent class="min-w-56">
      <!-- Long press is the only way to reach the menu on touch. -->
      <ConversationRowMenu
        :conversation="conversation"
        :selectable="selectable"
        @block="askToBlock"
        @delete="confirmingDelete = true"
      />
    </ContextMenuContent>
  </ContextMenu>

  <AlertDialog v-model:open="confirmingBlock">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ blocking ? t('contact.blockContact') : t('contact.unblockContact') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ blocking ? t('contact.blockConfirm') : t('contact.unblockConfirm') }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction :variant="blocking ? 'destructive' : 'default'" @click="handleBlock">
          {{ blocking ? t('globals.messages.block') : t('globals.messages.unblock') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>

  <!-- WhatsApp asks before a chat is deleted; here it goes for every agent. -->
  <AlertDialog :open="confirmingDelete" @update:open="(open) => (confirmingDelete = open)">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('conversation.deleteChatTitle') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ t('conversation.deleteChatDescription', { name: contactFullName }) }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel :disabled="deleting">{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" :disabled="deleting" @click.prevent="handleDelete">
          {{ t('conversation.deleteChat') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { formatFullTimestamp } from '@shared-ui/utils/datetime.js'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconHowToReg from '~icons/material-symbols/how-to-reg-outline-rounded'
import IconKeep from '~icons/material-symbols/keep-outline-rounded'
import IconNotificationsOff from '~icons/material-symbols/notifications-off-outline-rounded'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger
} from '@shared-ui/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { listTime } from '@main/features/aiThread/aiThread.js'
import { formatWhatsAppPreview } from '@main/features/conversation/message/whatsappFormat.js'
import HighlightedText from '@main/features/search/HighlightedText.vue'
import ConversationRowMenu from './ConversationRowMenu.vue'
import TagIcon from '@main/components/tag/TagIcon.vue'
import MessageSigns from './MessageSigns.vue'
import { lastLine } from './lastLine'
import AIThreadAvatar from '@main/features/aiThread/AIThreadAvatar.vue'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import { useConversationStore } from '@main/stores/conversation'
import { useUsersStore } from '@main/stores/users'
import { useTeamStore } from '@main/stores/team'
import { useTagStore } from '@main/stores/tag'
import { useAppSettingsStore } from '@main/stores/appSettings'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useI18n } from 'vue-i18n'

let timer = null
const now = ref(new Date())
const conversationStore = useConversationStore()
const usersStore = useUsersStore()
const teamStore = useTeamStore()
const tagStore = useTagStore()
const appSettingsStore = useAppSettingsStore()
const { canBulkAct } = useBulkActionPermissions()
const { t, locale } = useI18n()

const props = defineProps({
  conversation: Object,
  openUuid: { type: String, default: '' },
  contactFullName: String,
  // Off while the list is filtered by a search: bulk actions would reach hidden rows too.
  selectable: { type: Boolean, default: true },
  // What was searched, marked in the name.
  term: { type: String, default: '' }
})

const canSelect = computed(() => canBulkAct.value && props.selectable)

const emitter = useEmitter()
const confirmingDelete = ref(false)
const deleting = ref(false)

const confirmingBlock = ref(false)
// What was asked, which the question still shows while it fades out after the contact changed.
const blocking = ref(true)
const askToBlock = () => {
  blocking.value = props.conversation.contact.enabled
  confirmingBlock.value = true
}
const handleBlock = async () => {
  try {
    await conversationStore.setContactBlocked(props.conversation.contact.id, blocking.value)
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t(blocking.value ? 'contact.blockedSuccessfully' : 'contact.unblockedSuccessfully')
    })
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  }
}

const handleDelete = async () => {
  deleting.value = true
  try {
    await conversationStore.deleteConversation(props.conversation.uuid)
    confirmingDelete.value = false
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    deleting.value = false
  }
}

const conversationRoute = computed(() => ({
  name: 'inbox-conversation',
  params: { type: 'all', uuid: props.conversation.uuid },
  query: props.conversation.mentioned_message_uuid
    ? { scrollTo: props.conversation.mentioned_message_uuid }
    : {}
}))

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 60000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

// The row with a message on its way already in it.
const shown = computed(() => conversationStore.withSending(props.conversation))
const lastMessage = computed(() => lastLine(shown.value, t))

const lastMessageTime = computed(() =>
  listTime(shown.value.last_message_at, { now: now.value, locale: locale.value, t })
)
const assignedAgent = computed(() => usersStore.users.find((agent) =>
  String(agent.id) === String(props.conversation.assigned_user_id)))
const assignedTeam = computed(() => teamStore.teams.find((team) =>
  String(team.id) === String(props.conversation.assigned_team_id)))
const ownerLabel = computed(() => {
  if (assignedAgent.value) {
    return [assignedAgent.value.first_name, assignedAgent.value.last_name].filter(Boolean).join(' ')
  }
  if (props.conversation.assigned_user_id) return t('globals.terms.assignee')
  if (props.conversation.assigned_team_id) return assignedTeam.value?.name || t('globals.terms.team', 1)
  return t('globals.terms.unassigned')
})
const ownerIcon = computed(() => props.conversation.assigned_user_id
  ? IconHowToReg
  : IconGroup)

const hasDraftForConversation = computed(() => {
  return conversationStore.conversationHasDraft(props.conversation.uuid)
})

const isTyping = computed(() => conversationStore.typingByUUID[props.conversation.uuid] === true)

const draftPreview = computed(() => {
  const draft = conversationStore.conversationDraftPreview(props.conversation.uuid)
  if (!draft) return ''
  return conversationStore
    .messagePreview({ content: draft.content, attachments: draft.meta?.attachments })
    .slice(0, 200)
})

const showSubject = computed(
  () => appSettingsStore.settings['app.show_conversation_subject'] !== false
)

const isUnread = computed(() => props.conversation.unread_message_count > 0)

// More than these would take the room of the message.
const SHOWN_TAGS = 3
const tagNames = computed(() =>
  Array.isArray(props.conversation.tags) ? props.conversation.tags.filter(Boolean) : []
)
const tagsLabel = computed(
  () => `${t('globals.terms.tag', tagNames.value.length)}: ${tagNames.value.join(', ')}`
)

const isCurrent = computed(() => props.conversation.uuid === props.openUuid)

const isItemSelected = computed(() => {
  return conversationStore.isSelected(props.conversation.uuid)
})

const showCheckbox = computed(() => {
  if (!canSelect.value) return false
  return isItemSelected.value || conversationStore.selectedCount > 0
})

const menuOpen = ref(false)

const rowClass = computed(() => {
  if (isCurrent.value) return 'bg-[var(--chat-selected)]'
  if (isItemSelected.value) return 'bg-[var(--chat-selected)]'
  if (menuOpen.value) return 'bg-[var(--chat-hover)]'
  return 'can-hover:hover:bg-[var(--chat-hover)]'
})

const handleCheckboxClick = (event) => {
  conversationStore.toggleSelect(props.conversation.uuid, event.shiftKey)
}

</script>
