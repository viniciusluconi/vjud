import { api } from '@/api/client'
import { agentsQuery } from '@/api/people'
import { tellFailure } from '@/api/failure'
import { queryClient } from '@/api/queries'
import type {
  ConversationMarks,
  ConversationPinState,
  ConversationReadState
} from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { fullMoment } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { confirm, showMenu, type MenuItem } from '@/ui/menus'
import type { SwipeAction } from '@/ui/SwipeRow'
import { confirmBlock, toggleBlock } from '@/features/contatos/actions'
import { assignAgent, assignTeam, chooseAgent, chooseTags, chooseTeam, setTags } from '../actions'
import { searchKey } from '../busca/queries'
import { conversationKeys, patchConversation } from '../queries'
import type { RowItem } from './listData'
import { applyMarks, applyRead, removeConversation } from './live'
import { isMuted, type Marks } from './marks'

// What the person may do to a conversation from the list: by holding the row, by swiping it, or with
// VoiceOver's actions.

export interface RowAction {
  id:
    | 'archive'
    | 'mute'
    | 'favorite'
    | 'block'
    | 'pin'
    | 'unread'
    | 'tags'
    | 'agent'
    | 'team'
    | 'select'
    | 'delete'
  label: string
  /** What it changes, as it is now. */
  hint?: string
  icon: IconName
  run: () => void
  destructive?: boolean
}

const path = (uuid: string) => `/api/v1/conversations/${uuid}`

/** attempt does something and says when it fails. Without an answer, the lists show what the server did. */
async function attempt(action: () => Promise<unknown>) {
  try {
    await action()
    // What a search found is not in the lists, where the change was already put.
    void queryClient.invalidateQueries({ queryKey: searchKey })
  } catch (error) {
    tellFailure(error, conversationKeys.lists, searchKey)
  }
}

async function setPinned({ uuid, pinned: before }: RowItem) {
  patchConversation(uuid, { pinned: !before })
  try {
    const { pinned } = await api.put<ConversationPinState>(`${path(uuid)}/pin`, { pinned: !before })
    patchConversation(uuid, { pinned })
  } catch (error) {
    patchConversation(uuid, { pinned: before })
    throw error
  }
}

const markUnread = async ({ uuid }: RowItem) =>
  applyRead(await api.put<ConversationReadState>(`${path(uuid)}/mark-unread`))

type MuteTime = '8h' | '1w' | 'always'

const mark = async (
  { uuid }: RowItem,
  change: { archived?: boolean; favorite?: boolean; mute?: MuteTime | 'off' }
) => applyMarks(await api.put<ConversationMarks>(`${path(uuid)}/marks`, change))

const MUTE_TIMES: [MuteTime, TextKey][] = [
  ['8h', 'conversation.muteFor8h'],
  ['1w', 'conversation.muteFor1w'],
  ['always', 'conversation.muteAlways']
]

const chooseMute = (row: RowItem) =>
  showMenu({
    title: t('conversation.mute'),
    items: MUTE_TIMES.map(([mute, label]) => ({
      label: t(label),
      onPress: () => void attempt(() => mark(row, { mute }))
    }))
  })

/** changeBlock blocks the contact, or takes the block off, asking first. */
async function changeBlock(contact: { id: number; enabled: boolean }) {
  if (!(await confirmBlock(contact))) return
  await toggleBlock(contact)
}

async function tag({ uuid, tags }: RowItem) {
  const chosen = await chooseTags(tags)
  if (chosen && [...chosen].sort().join() !== [...tags].sort().join())
    await setTags(uuid, chosen, { before: tags })
}

async function giveToAgent({ uuid, assigned_user_id: current }: RowItem) {
  const chosen = await chooseAgent(current, {
    nobody: current ? t('globals.terms.unassigned') : null
  })
  if (chosen !== undefined && chosen !== current) await assignAgent(uuid, chosen)
}

async function giveToTeam({ uuid, assigned_team_id: current }: RowItem) {
  const chosen = await chooseTeam(current, {
    nobody: current ? t('globals.terms.unassigned') : null
  })
  if (chosen !== undefined && chosen !== current) await assignTeam(uuid, chosen)
}

async function remove({ uuid, contact }: RowItem) {
  const sure = await confirm({
    title: t('conversation.deleteChatTitle'),
    description: t('conversation.deleteChatDescription', { name: fullName(contact) }),
    action: t('conversation.deleteChat'),
    variant: 'destructive'
  })
  if (!sure) return
  await api.delete(path(uuid))
  removeConversation(uuid)
  queryClient.removeQueries({ queryKey: conversationKeys.one(uuid) })
}

const agentName = (row: RowItem) =>
  fullName(
    queryClient.getQueryData(agentsQuery.queryKey)?.find(({ id }) => id === row.assigned_user_id) ??
      row.assignee
  )

/** canChangeSeveral tells whether there is anything the person may do to several conversations at once. */
export const canChangeSeveral = (permissions: string[]) =>
  [
    'conversations:update_user_assignee',
    'conversations:update_team_assignee',
    'conversations:update_tags'
  ].some((permission) => permissions.includes(permission))

interface RowPerson {
  permissions: string[]
  /** The name of the team that takes care of the conversation. */
  team?: string
  /** What the person marked on it. Nothing of it is offered while it is not known. */
  marks?: Marks
  /** Begins to select several, with this one. */
  select?: () => void
}

/**
 * rowActions gives what the person may do to a conversation, in the order of the web's menu. What is not known of it,
 * such as whether it is pinned, is not offered. All that changes comes in the arguments, or the row would keep it as it
 * was when it was first drawn.
 */
export function rowActions(
  row: RowItem,
  { permissions, team, marks, select }: RowPerson
): RowAction[] {
  const can = (permission: string) => permissions.includes(permission)
  const canRead = can('conversations:read')
  const { id: contact, enabled } = row.contact
  const actions: (RowAction | false | undefined)[] = [
    canRead &&
      marks && {
        id: 'archive',
        label: marks.archived ? t('conversation.unarchive') : t('conversation.archive'),
        icon: marks.archived ? 'unarchive-outline-rounded' : 'archive-outline-rounded',
        run: () => void attempt(() => mark(row, { archived: !marks.archived }))
      },
    canRead &&
      marks &&
      (isMuted(marks)
        ? {
            id: 'mute',
            label: t('conversation.unmute'),
            icon: 'notifications-outline-rounded',
            run: () => void attempt(() => mark(row, { mute: 'off' }))
          }
        : {
            id: 'mute',
            label: t('conversation.mute'),
            icon: 'notifications-off-outline-rounded',
            run: () => void chooseMute(row)
          }),
    canRead &&
      row.pinned !== undefined && {
        id: 'pin',
        label: row.pinned ? t('conversation.unpin') : t('conversation.pin'),
        icon: row.pinned ? 'keep-off-outline-rounded' : 'keep-outline-rounded',
        run: () => void attempt(() => setPinned(row))
      },
    canRead &&
      row.unread_message_count === 0 && {
        id: 'unread',
        label: t('globals.messages.markAsUnread'),
        icon: 'mark-email-unread-outline-rounded',
        run: () => void attempt(() => markUnread(row))
      },
    canRead &&
      marks && {
        id: 'favorite',
        label: marks.favorite ? t('conversation.unfavorite') : t('conversation.favorite'),
        icon: marks.favorite ? 'heart-broken-outline-rounded' : 'favorite-outline-rounded',
        run: () => void attempt(() => mark(row, { favorite: !marks.favorite }))
      },
    can('conversations:update_tags') && {
      id: 'tags',
      label: t('conversation.labelChat'),
      hint: row.tags.join(', '),
      icon: 'sell-outline-rounded',
      run: () => void attempt(() => tag(row))
    },
    can('conversations:update_user_assignee') && {
      id: 'agent',
      label: t('actions.assignAgent'),
      hint: agentName(row),
      icon: 'person-add-outline-rounded',
      run: () => void attempt(() => giveToAgent(row))
    },
    can('conversations:update_team_assignee') && {
      id: 'team',
      label: t('actions.assignTeam'),
      hint: team,
      icon: 'group-outline-rounded',
      run: () => void attempt(() => giveToTeam(row))
    },
    select &&
      canChangeSeveral(permissions) && {
        id: 'select',
        label: t('conversation.bulkActions.selectConversation'),
        icon: 'check-circle-outline-rounded',
        run: select
      },
    can('contacts:block') &&
      contact !== undefined &&
      enabled !== undefined && {
        id: 'block',
        label: t(enabled ? 'contact.blockContact' : 'contact.unblockContact'),
        icon: 'block-outline-rounded',
        destructive: enabled,
        run: () => void attempt(() => changeBlock({ id: contact, enabled }))
      },
    can('conversations:delete') && {
      id: 'delete',
      destructive: true,
      label: t('conversation.deleteChat'),
      icon: 'delete-outline-rounded',
      run: () => void attempt(() => remove(row))
    }
  ]
  return actions.filter((action) => Boolean(action)) as RowAction[]
}

/** menuOf gives them as the entries of a menu, with blocking and deleting apart, at the end. */
export function menuOf(actions: RowAction[]) {
  const last = actions.findIndex(({ id }) => id === 'block' || id === 'delete')
  return actions.flatMap(
    ({ label, hint, icon, destructive, run }, index): (MenuItem | 'separator')[] => {
      const item = { label, hint, icon, destructive, onPress: run }
      return index === last && index > 0 ? ['separator', item] : [item]
    }
  )
}

/**
 * swipesOf gives what a swipe uncovers at each side of a row, from the edge of the screen inwards: at the right, who
 * takes care of it and the menu with everything else.
 */
export function swipesOf(row: RowItem, actions: RowAction[]) {
  const find = (id: RowAction['id']) => actions.find((action) => action.id === id)
  const [unread, pin, agent] = [find('unread'), find('pin'), find('agent')]
  const others = actions.filter((action) => action !== agent)
  const leading: (SwipeAction | undefined)[] = [
    unread && {
      icon: 'mark-email-unread-rounded',
      label: t('app.state.unread'),
      tone: 'primary',
      run: unread.run
    },
    pin && {
      icon: row.pinned ? 'keep-off-rounded' : 'keep-rounded',
      label: row.pinned ? t('app.swipe.unpin') : t('app.swipe.pin'),
      tone: 'plain',
      run: pin.run
    }
  ]
  const trailing: (SwipeAction | undefined | false)[] = [
    agent && {
      icon: 'person-add-rounded',
      label: t('app.swipe.assign'),
      tone: 'primary',
      run: agent.run
    },
    others.length > 0 && {
      icon: 'more-horiz-rounded',
      label: t('globals.terms.more'),
      tone: 'plain',
      run: () => void openRowMenu(row, others)
    }
  ]
  const there = (list: typeof trailing) => list.filter((item) => Boolean(item)) as SwipeAction[]
  return { leading: there(leading), trailing: there(trailing) }
}

/** openRowMenu opens a menu under the name of the contact and the moment of the last message. */
function openRowMenu({ contact, last_message_at: at }: RowItem, actions: RowAction[]) {
  return showMenu({
    title: fullName(contact),
    description: at ? `${t('globals.terms.lastMessageAt')} ${fullMoment(at)}` : undefined,
    items: menuOf(actions)
  })
}
