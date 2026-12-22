import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import { agentsQuery, teamsQuery } from '@/api/people'
import { queryClient } from '@/api/queries'
import type {
  ConversationListItem,
  ConversationPinState,
  ConversationReadState
} from '@/api/types/atendimento'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { fullMoment } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { can } from '@/session/store'
import { confirm, showMenu } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { assignAgent, assignTeam, chooseAgent, chooseTags, chooseTeam, setTags } from '../actions'
import { conversationKeys, patchConversation } from '../queries'
import { applyRead, removeConversation } from './live'

// What the person may do to a conversation from the list: by holding the row, by swiping it, or with
// VoiceOver's actions.

export interface RowAction {
  id: 'pin' | 'unread' | 'tags' | 'agent' | 'team' | 'select' | 'delete'
  label: string
  /** One word for the same, where a swipe uncovers it. */
  short?: string
  /** What it changes, as it is now. */
  hint?: string
  icon: IconName
  run: () => void
}

const path = (uuid: string) => `/api/v1/conversations/${uuid}`

/** attempt does something and says when it fails. Without an answer, the lists show what the server did. */
async function attempt(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.error(error)
    if (isUncertain(error)) void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
  }
}

async function setPinned({ uuid, pinned: before }: ConversationListItem) {
  patchConversation(uuid, { pinned: !before })
  try {
    const { pinned } = await api.put<ConversationPinState>(`${path(uuid)}/pin`, { pinned: !before })
    patchConversation(uuid, { pinned })
  } catch (error) {
    patchConversation(uuid, { pinned: before })
    throw error
  }
}

const markUnread = async ({ uuid }: ConversationListItem) =>
  applyRead(await api.put<ConversationReadState>(`${path(uuid)}/mark-unread`))

async function tag({ uuid, tags }: ConversationListItem) {
  const chosen = await chooseTags(tags)
  if (chosen && [...chosen].sort().join() !== [...tags].sort().join())
    await setTags(uuid, chosen, { before: tags })
}

async function giveToAgent({ uuid, assigned_user_id: current }: ConversationListItem) {
  const chosen = await chooseAgent(current, {
    nobody: current ? t('globals.terms.unassigned') : null
  })
  if (chosen !== undefined && chosen !== current) await assignAgent(uuid, chosen)
}

async function giveToTeam({ uuid, assigned_team_id: current }: ConversationListItem) {
  const chosen = await chooseTeam(current, {
    nobody: current ? t('globals.terms.unassigned') : null
  })
  if (chosen !== undefined && chosen !== current) await assignTeam(uuid, chosen)
}

async function remove({ uuid, contact }: ConversationListItem) {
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

const agentName = (row: ConversationListItem) =>
  fullName(
    queryClient.getQueryData(agentsQuery.queryKey)?.find(({ id }) => id === row.assigned_user_id) ??
      row.assignee
  )

const teamName = (row: ConversationListItem) =>
  queryClient.getQueryData(teamsQuery.queryKey)?.find(({ id }) => id === row.assigned_team_id)?.name

/** canChangeSeveral tells whether there is anything the person may do to several conversations at once. */
const canChangeSeveral = () =>
  can('conversations:update_user_assignee') ||
  can('conversations:update_team_assignee') ||
  can('conversations:update_tags')

/** rowActions gives what the person may do to a conversation, in the order of the web's menu. */
export function rowActions(row: ConversationListItem, select?: () => void): RowAction[] {
  const actions: (RowAction | false | undefined)[] = [
    can('conversations:read') && {
      id: 'pin',
      label: row.pinned ? t('conversation.unpin') : t('conversation.pin'),
      short: row.pinned ? t('app.swipe.unpin') : t('app.swipe.pin'),
      icon: row.pinned ? 'keep-off-outline-rounded' : 'keep-outline-rounded',
      run: () => void attempt(() => setPinned(row))
    },
    can('conversations:read') &&
      row.unread_message_count === 0 && {
        id: 'unread',
        label: t('globals.messages.markAsUnread'),
        short: t('app.swipe.unread'),
        icon: 'mark-chat-unread-outline-rounded',
        run: () => void attempt(() => markUnread(row))
      },
    can('conversations:update_tags') && {
      id: 'tags',
      label: t('conversation.labelChat'),
      short: t('app.swipe.tag'),
      hint: row.tags.join(', '),
      icon: 'sell-outline-rounded',
      run: () => void attempt(() => tag(row))
    },
    can('conversations:update_user_assignee') && {
      id: 'agent',
      label: t('actions.assignAgent'),
      short: t('app.swipe.assign'),
      hint: agentName(row),
      icon: 'person-add-outline-rounded',
      run: () => void attempt(() => giveToAgent(row))
    },
    can('conversations:update_team_assignee') && {
      id: 'team',
      label: t('actions.assignTeam'),
      hint: teamName(row),
      icon: 'group-outline-rounded',
      run: () => void attempt(() => giveToTeam(row))
    },
    select &&
      canChangeSeveral() && {
        id: 'select',
        label: t('conversation.bulkActions.selectConversation'),
        icon: 'check-box-outline-rounded',
        run: select
      },
    can('conversations:delete') && {
      id: 'delete',
      label: t('conversation.deleteChat'),
      short: t('app.swipe.delete'),
      icon: 'delete-outline-rounded',
      run: () => void attempt(() => remove(row))
    }
  ]
  return actions.filter((action) => Boolean(action)) as RowAction[]
}

/** openRowMenu shows them over the list, as the web's menu does with the right button of the mouse. */
export function openRowMenu(row: ConversationListItem, select?: () => void) {
  const items = rowActions(row, select).map(({ id, label, hint, icon, run }) => ({
    id,
    label,
    hint,
    icon,
    destructive: id === 'delete',
    onPress: run
  }))
  const at = row.last_message_at
  return showMenu({
    title: fullName(row.contact),
    description: at ? `${t('globals.terms.lastMessageAt')} ${fullMoment(at)}` : undefined,
    items: items.flatMap((item) => (item.destructive ? ['separator', item] : [item]))
  })
}
