import { queryClient } from '@/api/queries'
import type { ConversationListItem } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { ActionBar, BarAction } from '@/ui/ActionBar'
import { toast } from '@/ui/toast'
import { assignAgent, assignTeam, chooseAgent, chooseTags, chooseTeam, setTags } from '../actions'
import { conversationKeys } from '../queries'

/** What is being changed. */
export type Change = 'agent' | 'team' | 'tags'

interface Props {
  selected: ConversationListItem[]
  /** Null while nothing is being changed. */
  running: Change | null
  onRunning: (change: Change | null) => void
  /** Everything was changed: the selection ends. */
  onDone: () => void
}

/** SelectionActions takes the place of the tabs while conversations are selected, with what is done to all of them. */
export function SelectionActions({ selected, running, onRunning, onDone }: Props) {
  const canAssignAgent = useCan('conversations:update_user_assignee')
  const canAssignTeam = useCan('conversations:update_team_assignee')
  const canTag = useCan('conversations:update_tags')

  /** Undefined from the list is that the person closed it. */
  const change = <T,>(
    kind: Change,
    choose: () => Promise<T | undefined>,
    apply: (row: ConversationListItem, chosen: T) => Promise<void>
  ) => {
    choose()
      .then(async (chosen) => {
        if (chosen === undefined) return
        onRunning(kind)
        await changeAll(selected, (row) => apply(row, chosen))
        onRunning(null)
        onDone()
      })
      .catch(toast.error)
  }

  const state = { disabled: !selected.length || running !== null }
  return (
    <ActionBar>
      {canAssignAgent ? (
        <BarAction
          {...state}
          icon="person-add-outline-rounded"
          word={t('globals.terms.agent')}
          label={t('actions.assignAgent')}
          busy={running === 'agent'}
          onPress={() =>
            change(
              'agent',
              () => chooseAgent(undefined),
              (row, agent) => assignAgent(row.uuid, agent)
            )
          }
        />
      ) : null}
      {canAssignTeam ? (
        <BarAction
          {...state}
          icon="group-outline-rounded"
          word={t('globals.terms.team')}
          label={t('actions.assignTeam')}
          busy={running === 'team'}
          onPress={() =>
            change(
              'team',
              () => chooseTeam(undefined),
              (row, team) => assignTeam(row.uuid, team)
            )
          }
        />
      ) : null}
      {canTag ? (
        <BarAction
          {...state}
          icon="sell-outline-rounded"
          word={t('globals.terms.tag', 2)}
          label={t('actions.addTags')}
          busy={running === 'tags'}
          onPress={() =>
            change(
              'tags',
              () => chooseTags([]).then((tags) => (tags?.length ? tags : undefined)),
              (row, tags) => setTags(row.uuid, tags, { action: 'add_tags', before: row.tags })
            )
          }
        />
      ) : null}
    </ActionBar>
  )
}

/** How many requests go out together. */
const TOGETHER = 5

/** changeAll does the same to several conversations and tells how it ended. */
async function changeAll(
  rows: ConversationListItem[],
  change: (row: ConversationListItem) => Promise<void>
) {
  let failed = false
  for (let at = 0; at < rows.length; at += TOGETHER) {
    const answers = await Promise.allSettled(rows.slice(at, at + TOGETHER).map(change))
    failed ||= answers.some(({ status }) => status === 'rejected')
  }
  void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
  if (failed) toast.error(t('conversation.bulkActions.failedToast'))
  else toast.success(t('conversation.bulkActions.successToast'))
}
