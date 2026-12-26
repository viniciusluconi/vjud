import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import IconAlternateEmail from '~icons/material-symbols/alternate-email-outline-rounded'
import IconArchive from '~icons/material-symbols/archive-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconInbox from '~icons/material-symbols/inbox-outline-rounded'
import IconPersonRemove from '~icons/material-symbols/person-remove-outline-rounded'
import IconVisibility from '~icons/material-symbols/visibility-outline-rounded'
import { useIsMobile } from '@shared-ui/composables'
import { CONVERSATION_LIST_TYPE } from '@main/constants/conversation'
import { permissions } from '@main/constants/permissions'
import { useConversationStore } from '@main/stores/conversation'
import { useSharedViewStore } from '@main/stores/sharedView'
import { useUserStore } from '@main/stores/user'
import { useViewStore } from '@main/stores/view'

const { ARCHIVED, ASSIGNED, MENTIONED, UNASSIGNED, TEAM_UNASSIGNED, VIEW } = CONVERSATION_LIST_TYPE

const STANDARD_LISTS = [
  {
    type: ASSIGNED,
    labelKey: 'conversation.myInbox',
    icon: IconInbox,
    permission: permissions.CONVERSATIONS_READ_ASSIGNED
  },
  {
    type: MENTIONED,
    labelKey: 'conversation.mentions',
    icon: IconAlternateEmail,
    permission: permissions.CONVERSATIONS_READ
  },
  {
    type: UNASSIGNED,
    labelKey: 'globals.terms.unassigned',
    icon: IconPersonRemove,
    permission: permissions.CONVERSATIONS_READ_UNASSIGNED
  },
  {
    type: ARCHIVED,
    labelKey: 'conversation.archived',
    icon: IconArchive,
    permission: permissions.CONVERSATIONS_READ
  }
]

/**
 * The lists of conversations beyond the chips' own that this agent may open: what is theirs, mentions, what nobody
 * took, what they archived, their teams' and the saved views.
 *
 * @returns {{
 *   lists: import('vue').ComputedRef<object[]>, each with the `kind` of list it is and, if saved by the agent, its `view`
 *   shown: import('vue').ComputedRef<object|null>, the one the conversation list shows, if any
 *   openList: (list: object | null) => void, from whichever page; null opens every conversation
 * }}
 */
export function useConversationLists () {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const isMobile = useIsMobile()
  const conversationStore = useConversationStore()
  const userStore = useUserStore()
  const viewStore = useViewStore()
  const sharedViewStore = useSharedViewStore()

  const lists = computed(() =>
    [
      ...STANDARD_LISTS.map(({ type, labelKey, icon, permission }) => ({
        key: type,
        kind: 'standard',
        type,
        name: t(labelKey),
        icon,
        permission
      })),
      ...userStore.teams.map(({ id, name }) => ({
        key: `team-${id}`,
        kind: 'team',
        type: TEAM_UNASSIGNED,
        teamID: id,
        name,
        icon: IconGroup,
        permission: permissions.CONVERSATIONS_READ_TEAM_INBOX
      })),
      ...viewStore.views.map((view) => ({
        key: `view-${view.id}`,
        kind: 'view',
        type: VIEW,
        viewID: view.id,
        name: view.name,
        icon: IconVisibility,
        view
      })),
      ...sharedViewStore.sharedViewList.map(({ id, name }) => ({
        key: `view-${id}`,
        kind: 'sharedView',
        type: VIEW,
        viewID: id,
        name,
        icon: IconVisibility
      }))
    ].filter(({ permission }) => !permission || userStore.can(permission))
  )

  const shown = computed(() => {
    const { listType, teamID, viewID } = conversationStore.conversations
    return (
      lists.value.find(
        (list) => list.type === listType && (list.teamID || 0) === teamID && (list.viewID || 0) === viewID
      ) || null
    )
  })

  const openList = (list) => {
    if (list) conversationStore.showList(list)
    else conversationStore.setListInbox(null)
    // A phone shows the list or a conversation, never both.
    const onList =
      route.path.startsWith('/inboxes') &&
      route.name !== 'search' &&
      !(isMobile.value && String(route.name).endsWith('-conversation'))
    if (!onList) router.push({ name: 'inbox', params: { type: 'all' } })
  }

  return { lists, shown, openList }
}
