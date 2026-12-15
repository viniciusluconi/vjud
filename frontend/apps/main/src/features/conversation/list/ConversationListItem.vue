<template>
  <ContextMenu>
    <ContextMenuTrigger asChild>
      <!-- A WhatsApp Web row: 72px, rounded, grey under the pointer, a chevron for its menu. -->
      <router-link
        :to="conversationRoute"
        :aria-current="isCurrent ? 'page' : undefined"
        class="group relative flex h-[72px] cursor-pointer items-center gap-[15px] rounded-lg pl-[13px] pr-4 transition-colors duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
              class="min-w-0 truncate text-base font-normal leading-[22px] text-foreground"
              :title="contactFullName"
            >
              {{ contactFullName }}
            </h3>
            <span
              v-if="conversation.last_message_at"
              class="shrink-0 whitespace-nowrap text-xs tabular-nums"
              :class="isUnread ? 'font-medium text-success' : 'text-muted-foreground'"
              :title="formatFullTimestamp(conversation.last_message_at)"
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

          <div class="flex items-center gap-1">
            <p class="min-w-0 flex-1 truncate text-sm leading-5 text-muted-foreground">
              <template v-if="isTyping">
                <span class="text-success">{{ $t('globals.terms.typing') }}</span>
              </template>
              <template v-else-if="hasDraftForConversation && !isCurrent">
                <span class="text-success">{{ $t('globals.terms.draft') }}:</span>
                {{ draftPreview }}
              </template>
              <template v-else>
                <IconReply
                  v-if="conversation.last_message_sender === 'agent'"
                  class="mr-0.5 inline-block size-3.5 align-[-2px]"
                  aria-hidden="true"
                />{{ trimmedLastMessage }}
              </template>
            </p>
            <!-- WhatsApp Business's labels: a tag on the row, stacked when there are more; the
                 names show on hover and are read out. -->
            <Tooltip v-if="tagNames.length">
              <TooltipTrigger as-child>
                <span
                  class="flex h-5 shrink-0 items-center text-primary"
                  role="img"
                  :aria-label="tagsLabel"
                  data-testid="conversation-tags"
                >
                  <IconSellFilled
                    v-if="tagNames.length > 1"
                    class="size-4 opacity-50"
                    aria-hidden="true"
                  />
                  <IconSellFilled
                    class="size-4"
                    :class="{ '-ml-2.5': tagNames.length > 1 }"
                    aria-hidden="true"
                  />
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
            <!-- WhatsApp's pin sits at the end of the row, beside the unread count. -->
            <IconKeepFilled
              v-if="conversation.pinned"
              class="size-4 shrink-0 rotate-45 text-muted-foreground"
              role="img"
              :aria-label="t('conversation.pinned')"
            />
            <span
              v-if="isUnread"
              class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-success px-1.5 text-xs font-semibold text-white"
            >
              {{ conversation.unread_message_count > 99 ? '99+' : conversation.unread_message_count }}
            </span>
            <!-- As in WhatsApp, the chevron slides in under the pointer and opens the row's menu.
                 Nothing clips it: the slot widens while the chevron fades in. -->
            <div
              v-if="hasRowMenu"
              class="flex shrink-0 justify-end transition-[width,opacity] duration-150"
              :class="
                menuOpen
                  ? 'w-6 opacity-100'
                  : 'pointer-events-none w-0 opacity-0 can-hover:group-hover:pointer-events-auto can-hover:group-hover:w-6 can-hover:group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:w-6 group-focus-within:opacity-100'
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
                    <IconExpandMore class="size-5" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" class="min-w-56">
                  <ConversationRowMenu
                    kind="dropdown"
                    :conversation="conversation"
                    :selectable="selectable"
                    @delete="confirmingDelete = true"
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </router-link>
    </ContextMenuTrigger>
    <ContextMenuContent v-if="hasRowMenu" class="min-w-56">
      <!-- Long press is the only way to reach the menu on touch. -->
      <ConversationRowMenu
        :conversation="conversation"
        :selectable="selectable"
        @delete="confirmingDelete = true"
      />
    </ContextMenuContent>
  </ContextMenu>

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
import { useRoute } from 'vue-router'
import { getRelativeTime, formatFullTimestamp } from '@shared-ui/utils/datetime.js'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconHowToReg from '~icons/material-symbols/how-to-reg-outline-rounded'
import IconKeepFilled from '~icons/material-symbols/keep-rounded'
import IconMail from '~icons/material-symbols/mail-outline-rounded'
import IconReply from '~icons/material-symbols/reply-outline-rounded'
import IconSellFilled from '~icons/material-symbols/sell-rounded'
import { CHANNEL_ICONS } from '@main/constants/channelIcons.js'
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
import ConversationRowMenu from './ConversationRowMenu.vue'
import AIThreadAvatar from '@main/features/aiThread/AIThreadAvatar.vue'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import { useConversationStore } from '@main/stores/conversation'
import { useUsersStore } from '@main/stores/users'
import { useTeamStore } from '@main/stores/team'
import { useAppSettingsStore } from '@main/stores/appSettings'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { useI18n } from 'vue-i18n'

let timer = null
const now = ref(new Date())
const route = useRoute()
const conversationStore = useConversationStore()
const usersStore = useUsersStore()
const teamStore = useTeamStore()
const appSettingsStore = useAppSettingsStore()
const { canBulkAct } = useBulkActionPermissions()
const { t, locale } = useI18n()

const props = defineProps({
  conversation: Object,
  currentConversation: Object,
  contactFullName: String,
  // Off while the list is filtered by a search: bulk actions would reach hidden rows too.
  selectable: { type: Boolean, default: true }
})

const canSelect = computed(() => canBulkAct.value && props.selectable)

const emitter = useEmitter()
const confirmingDelete = ref(false)
const deleting = ref(false)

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

const channelIcon = computed(() => CHANNEL_ICONS[props.conversation.inbox_channel] || IconMail)

const conversationRoute = computed(() => {
  const baseRoute = route.params.teamID
    ? 'team-inbox-conversation'
    : route.params.viewID
      ? 'view-inbox-conversation'
      : 'inbox-conversation'
  return {
    name: baseRoute,
    params: {
      uuid: props.conversation.uuid,
      ...(baseRoute === 'team-inbox-conversation' && { teamID: route.params.teamID }),
      ...(baseRoute === 'view-inbox-conversation' && { viewID: route.params.viewID })
    },
    query: props.conversation.mentioned_message_uuid
      ? { scrollTo: props.conversation.mentioned_message_uuid }
      : {}
  }
})

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 60000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

const trimmedLastMessage = computed(() => {
  const message = props.conversation.last_message || ''
  return message.length > 120 ? message.slice(0, 120) + '...' : message
})

const conversationStatus = computed(() => conversationStore.statuses.find((status) => status.name === props.conversation.status))
const isAwaitingResponse = computed(() => !!props.conversation.waiting_since && conversationStatus.value?.category === 'open')
// WhatsApp-style time: clock time today, "Yesterday", the weekday within a week, else the date.
const lastMessageTime = computed(() => {
  const at = props.conversation.last_message_at
  if (!at) return ''
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now.value) - startOfDay(date)) / 86400000)
  if (days <= 0) return date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return t('globals.terms.yesterday')
  if (days < 7) {
    const weekday = date.toLocaleDateString(locale.value, { weekday: 'long' })
    return weekday.charAt(0).toUpperCase() + weekday.slice(1)
  }
  return date.toLocaleDateString(locale.value, { day: '2-digit', month: '2-digit', year: 'numeric' })
})
const relativeWaitingTime = computed(() => props.conversation.waiting_since
  ? getRelativeTime(props.conversation.waiting_since, now.value) : '')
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

const pendingSlaDeadlines = computed(() => {
  const c = props.conversation
  if (conversationStatus.value?.category === 'resolved') return []
  return [
    { label: 'FRD', title: 'admin.sla.firstResponseTime', dueAt: c.first_response_deadline_at, actualAt: c.first_reply_at },
    { label: 'RD', title: 'admin.sla.resolutionTime', dueAt: c.resolution_deadline_at, actualAt: c.resolved_at },
    { label: 'NRD', title: 'admin.sla.nextResponseTime', dueAt: c.next_response_deadline_at, actualAt: c.next_response_met_at }
  ].filter((deadline) => deadline.dueAt && !deadline.actualAt)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
})
const nearestSlaDeadline = computed(() => pendingSlaDeadlines.value[0])

const hasDraftForConversation = computed(() => {
  return conversationStore.conversationHasDraft(props.conversation.uuid)
})

const isTyping = computed(() => conversationStore.typingByUUID[props.conversation.uuid] === true)

const draftPreview = computed(() => {
  const draft = conversationStore.conversationDraftPreview(props.conversation.uuid)
  if (!draft?.content && !draft?.meta?.attachments?.length) return ''
  const text = (draft.content || '').replace(/<[^>]*>/g, '').trim()
  if (text) return text.length > 120 ? text.slice(0, 120) + '...' : text
  if (draft.meta?.attachments?.length) return conversationStore.getMediaPreview(draft.meta.attachments)
  if (/<img\b/i.test(draft.content || '')) return t('globals.terms.image', 1)
  return ''
})

const showSubject = computed(
  () => appSettingsStore.settings['app.show_conversation_subject'] !== false
)

const isUnread = computed(() => props.conversation.unread_message_count > 0)

const tagNames = computed(() =>
  Array.isArray(props.conversation.tags) ? props.conversation.tags.filter(Boolean) : []
)
const tagsLabel = computed(
  () => `${t('globals.terms.tag', tagNames.value.length)}: ${tagNames.value.join(', ')}`
)

const isCurrent = computed(() => props.conversation.uuid === props.currentConversation?.uuid)

const isItemSelected = computed(() => {
  return conversationStore.isSelected(props.conversation.uuid)
})

const showCheckbox = computed(() => {
  if (!canSelect.value) return false
  return isItemSelected.value || conversationStore.selectedCount > 0
})

const menuOpen = ref(false)

// Pinning is always there, so every row has its menu.
const hasRowMenu = true

const rowClass = computed(() => {
  if (isCurrent.value) return 'bg-[var(--chat-selected)]'
  if (isItemSelected.value) return 'bg-primary/5 can-hover:hover:bg-primary/10'
  if (menuOpen.value) return 'bg-[var(--chat-hover)]'
  return 'can-hover:hover:bg-[var(--chat-hover)]'
})

const handleCheckboxClick = (event) => {
  conversationStore.toggleSelect(props.conversation.uuid, event.shiftKey)
}

</script>
