<template>
  <!-- WhatsApp Web's chat menu, in its order: pin, unread and labels, then the app's own actions,
       and the removal below a separator. The row's right click and its chevron share it. -->
  <component :is="parts.Item" v-if="canPin" @select="togglePin">
    <component :is="conversation.pinned ? IconKeepOff : IconKeep" aria-hidden="true" />
    {{ conversation.pinned ? t('conversation.unpin') : t('conversation.pin') }}
  </component>
  <component :is="parts.Item" v-if="!isUnread" @select="conversationStore.markAsUnread(conversation.uuid)">
    <IconMarkChatUnread aria-hidden="true" />
    {{ t('globals.messages.markAsUnread') }}
  </component>

  <component :is="parts.Sub" v-if="canUpdateTags">
    <component :is="parts.SubTrigger">
      <IconSell aria-hidden="true" />
      {{ t('conversation.labelChat') }}
    </component>
    <component :is="parts.SubContent" class="min-w-56">
      <div class="max-h-72 overflow-y-auto">
        <component
          :is="parts.Item"
          v-for="name in tagStore.tagNames"
          :key="name"
          :aria-checked="hasTag(name)"
          role="menuitemcheckbox"
          @select.prevent="toggleTag(name)"
        >
          <IconSellFilled class="text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ name }}</span>
          <IconCheck v-if="hasTag(name)" class="ml-auto !size-4 text-primary" aria-hidden="true" />
        </component>
        <p v-if="!tagStore.tagNames.length" class="px-2.5 py-2 text-sm text-muted-foreground">
          {{ t('conversation.noLabels') }}
        </p>
      </div>
    </component>
  </component>

  <component :is="parts.Sub" v-if="canAssignAgent">
    <component :is="parts.SubTrigger">
      <IconPersonAdd aria-hidden="true" />
      {{ t('actions.assignAgent') }}
    </component>
    <component :is="parts.SubContent" class="min-w-56">
      <div class="max-h-72 overflow-y-auto">
        <component
          :is="parts.Item"
          v-if="conversation.assigned_user_id"
          @select="assign('user', null)"
        >
          <IconPersonRemove aria-hidden="true" />
          {{ t('globals.terms.unassigned') }}
        </component>
        <component
          :is="parts.Item"
          v-for="agent in agents"
          :key="agent.id"
          :aria-checked="isAssignedAgent(agent)"
          role="menuitemradio"
          @select="assign('user', agent.id)"
        >
          <Avatar class="size-6 shrink-0">
            <AvatarImage :src="agent.avatar_url || ''" />
            <AvatarFallback :name="agentName(agent)" />
          </Avatar>
          <span class="min-w-0 flex-1 truncate">{{ agentName(agent) }}</span>
          <IconCheck v-if="isAssignedAgent(agent)" class="ml-auto !size-4 text-primary" aria-hidden="true" />
        </component>
      </div>
    </component>
  </component>

  <component :is="parts.Sub" v-if="canAssignTeam">
    <component :is="parts.SubTrigger">
      <IconGroup aria-hidden="true" />
      {{ t('actions.assignTeam') }}
    </component>
    <component :is="parts.SubContent" class="min-w-56">
      <div class="max-h-72 overflow-y-auto">
        <component
          :is="parts.Item"
          v-if="conversation.assigned_team_id"
          @select="assign('team', null)"
        >
          <IconPersonRemove aria-hidden="true" />
          {{ t('globals.terms.unassigned') }}
        </component>
        <component
          :is="parts.Item"
          v-for="team in teamStore.teams"
          :key="team.id"
          :aria-checked="isAssignedTeam(team)"
          role="menuitemradio"
          @select="assign('team', team.id)"
        >
          <Avatar class="size-6 shrink-0">
            <AvatarFallback :name="team.name" group />
          </Avatar>
          <span class="min-w-0 flex-1 truncate">{{ team.name }}</span>
          <IconCheck v-if="isAssignedTeam(team)" class="ml-auto !size-4 text-primary" aria-hidden="true" />
        </component>
      </div>
    </component>
  </component>

  <component :is="parts.Item" v-if="canSelect" @select="conversationStore.toggleSelect(conversation.uuid, false)">
    <IconCheckBox aria-hidden="true" />
    {{ t('conversation.bulkActions.selectConversation') }}
  </component>

  <template v-if="canDelete">
    <component :is="parts.Separator" class="mx-2" />
    <component :is="parts.Item" class="text-destructive focus:text-destructive" @select="emit('delete')">
      <IconDelete aria-hidden="true" />
      {{ t('conversation.deleteChat') }}
    </component>
  </template>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-outline-rounded'
import IconCheckBox from '~icons/material-symbols/check-box-outline-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconKeep from '~icons/material-symbols/keep-outline-rounded'
import IconKeepOff from '~icons/material-symbols/keep-off-outline-rounded'
import IconMarkChatUnread from '~icons/material-symbols/mark-chat-unread-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconPersonRemove from '~icons/material-symbols/person-remove-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import IconSellFilled from '~icons/material-symbols/sell-rounded'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@shared-ui/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import { useConversationStore } from '@main/stores/conversation'
import { useUsersStore } from '@main/stores/users'
import { useTeamStore } from '@main/stores/team'
import { useTagStore } from '@main/stores/tag'
import { useUserStore } from '@main/stores/user'
import { useBulkActionPermissions } from '@/composables/useBulkActionPermissions'
import { permissions as perms } from '@/constants/permissions'
import { TAG_ACTION } from '@/constants/conversation'

const props = defineProps({
  conversation: { type: Object, required: true },
  // 'context' for the right click menu, 'dropdown' for the row's chevron.
  kind: { type: String, default: 'context' },
  selectable: { type: Boolean, default: true }
})
const emit = defineEmits(['delete'])

const { t } = useI18n()
const conversationStore = useConversationStore()
const usersStore = useUsersStore()
const teamStore = useTeamStore()
const tagStore = useTagStore()
const userStore = useUserStore()
const { canAssignAgent, canAssignTeam, canUpdateTags, canBulkAct } = useBulkActionPermissions()

const parts = computed(() =>
  props.kind === 'dropdown'
    ? {
        Item: DropdownMenuItem,
        Separator: DropdownMenuSeparator,
        Sub: DropdownMenuSub,
        SubTrigger: DropdownMenuSubTrigger,
        SubContent: DropdownMenuSubContent
      }
    : {
        Item: ContextMenuItem,
        Separator: ContextMenuSeparator,
        Sub: ContextMenuSub,
        SubTrigger: ContextMenuSubTrigger,
        SubContent: ContextMenuSubContent
      }
)

const canPin = computed(() => userStore.can(perms.CONVERSATIONS_READ))
const canDelete = computed(() => userStore.can(perms.CONVERSATIONS_DELETE))
const canSelect = computed(
  () => canBulkAct.value && props.selectable && conversationStore.selectedCount === 0
)
const isUnread = computed(() => props.conversation.unread_message_count > 0)

const agents = computed(() => usersStore.users.filter((agent) => agent.enabled !== false))
const agentName = (agent) => [agent.first_name, agent.last_name].filter(Boolean).join(' ')
const isAssignedAgent = (agent) =>
  String(agent.id) === String(props.conversation.assigned_user_id)
const isAssignedTeam = (team) => String(team.id) === String(props.conversation.assigned_team_id)

const hasTag = (name) => (props.conversation.tags || []).includes(name)

const togglePin = () => conversationStore.setPinned(props.conversation.uuid, !props.conversation.pinned)

const toggleTag = (name) => {
  const action = hasTag(name) ? TAG_ACTION.REMOVE : TAG_ACTION.ADD
  conversationStore.updateConversationTags(props.conversation.uuid, action, [name]).catch(() => {})
}

const assign = (type, id) =>
  conversationStore.assignConversation(props.conversation.uuid, type, id === null ? null : Number(id))

onMounted(() => {
  if (canUpdateTags.value) tagStore.fetchTags()
  if (canAssignAgent.value) usersStore.fetchUsers()
  if (canAssignTeam.value) teamStore.fetchTeams()
})
</script>
