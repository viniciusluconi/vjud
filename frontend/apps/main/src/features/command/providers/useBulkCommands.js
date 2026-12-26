import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconPersonAdd from '~icons/material-symbols/person-add-outline-rounded'
import IconSell from '~icons/material-symbols/sell-outline-rounded'
import { useConversationStore } from '@main/stores/conversation'
import { useUsersStore } from '@main/stores/users'
import { useTeamStore } from '@main/stores/team'
import { tagIcon } from '@main/components/tag/tagIcon'
import { useTagStore } from '@main/stores/tag'
import { useBulkActions } from '@main/composables/useBulkActions'
import { permissions as perms } from '@main/constants/permissions'
import { SECTIONS } from '../sections'

export function useBulkCommands() {
  const { t } = useI18n()
  const conversationStore = useConversationStore()
  const usersStore = useUsersStore()
  const teamStore = useTeamStore()
  const tagStore = useTagStore()
  const { bulkAssign, bulkAddTag } = useBulkActions()

  const section = SECTIONS.BULK

  return computed(() => {
    if (conversationStore.selectedCount === 0) return []
    return [
      {
        id: 'bulk.assign-agent',
        label: t('actions.assignAgent'),
        keywords: [t('globals.terms.agent')],
        section,
        icon: IconPersonAdd,
        permission: perms.CONVERSATIONS_UPDATE_USER_ASSIGNEE,
        group: true,
        placeholder: t('command.searchAgents'),
        search: async (term) => [
          {
            id: 'bulk.assign-agent.none',
            label: t('globals.terms.none'),
            parent: 'bulk.assign-agent',
            icon: IconClose,
            run: () => bulkAssign('user', 'none')
          },
          ...(await usersStore.searchEnabledUsers(term)).map((agent) => ({
            id: `bulk.assign-agent.${agent.value}`,
            label: agent.label,
            parent: 'bulk.assign-agent',
            icon: IconPersonAdd,
            run: () => bulkAssign('user', agent.value)
          }))
        ]
      },
      {
        id: 'bulk.assign-team',
        label: t('actions.assignTeam'),
        keywords: [t('globals.terms.team')],
        section,
        icon: IconGroup,
        permission: perms.CONVERSATIONS_UPDATE_TEAM_ASSIGNEE,
        group: true,
        placeholder: t('command.searchTeams'),
        search: async (term) => [
          {
            id: 'bulk.assign-team.none',
            label: t('globals.terms.none'),
            parent: 'bulk.assign-team',
            icon: IconClose,
            run: () => bulkAssign('team', 'none')
          },
          ...(await teamStore.searchTeams(term)).map((team) => ({
            id: `bulk.assign-team.${team.value}`,
            label: team.label,
            parent: 'bulk.assign-team',
            icon: IconGroup,
            run: () => bulkAssign('team', team.value)
          }))
        ]
      },
      {
        id: 'bulk.add-tag',
        label: t('actions.addTags'),
        keywords: [t('globals.terms.tag')],
        section,
        icon: IconSell,
        permission: perms.CONVERSATIONS_UPDATE_TAGS,
        group: true,
        placeholder: t('command.searchTags'),
        search: async (term) =>
          (await tagStore.searchTagNames(term)).map((tag) => ({
            id: `bulk.add-tag.${tag.value}`,
            label: tag.label,
            parent: 'bulk.add-tag',
            icon: tagIcon(tag),
            run: () => bulkAddTag(tag.value)
          }))
      },
      {
        id: 'bulk.clear',
        label: t('conversation.bulkActions.clearSelection'),
        keywords: ['deselect'],
        section,
        icon: IconClose,
        run: () => conversationStore.clearSelection()
      }
    ]
  })
}
