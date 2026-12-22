import { useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/api/queries'
import type { ConversationListItem } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Checkbox } from '@/ui/controls'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { assignAgent, assignTeam, chooseAgent, chooseTags, chooseTeam, setTags } from '../actions'
import { conversationKeys } from '../queries'

interface Props {
  selected: ConversationListItem[]
  allSelected: boolean
  onSelectAll: (all: boolean) => void
  onClear: () => void
}

/** SelectionBar takes the header's place while conversations are selected, with what is done to all of them. */
export function SelectionBar({ selected, allSelected, onSelectAll, onClear }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const canAssignAgent = useCan('conversations:update_user_assignee')
  const canAssignTeam = useCan('conversations:update_team_assignee')
  const canTag = useCan('conversations:update_tags')
  const [running, setRunning] = useState(false)

  /** Undefined from the list is that the person closed it. */
  const change = <T,>(
    choose: () => Promise<T | undefined>,
    apply: (row: ConversationListItem, chosen: T) => Promise<void>
  ) => {
    choose()
      .then(async (chosen) => {
        if (chosen === undefined) return
        setRunning(true)
        await changeAll(selected, (row) => apply(row, chosen))
        onClear()
      })
      .catch(toast.error)
  }

  return (
    <View style={[styles.bar, { marginTop: insets.top }]}>
      <View style={styles.check}>
        <Checkbox
          size={20}
          checked={allSelected}
          onChange={onSelectAll}
          label={t('conversation.bulkActions.selectAll')}
        />
      </View>
      <Text
        size="base"
        weight="semibold"
        tabular
        numberOfLines={1}
        accessibilityLiveRegion="polite"
        style={styles.count}
      >
        {t('conversation.bulkActions.selected', selected.length)}
      </Text>
      {running ? <Spinner size={16} color="mutedForeground" /> : null}
      {canAssignAgent ? (
        <IconButton
          header
          icon="person-add-outline-rounded"
          label={t('actions.assignAgent')}
          disabled={running}
          onPress={() =>
            change(
              () => chooseAgent(undefined),
              (row, agent) => assignAgent(row.uuid, agent)
            )
          }
        />
      ) : null}
      {canAssignTeam ? (
        <IconButton
          header
          icon="group-outline-rounded"
          label={t('actions.assignTeam')}
          disabled={running}
          onPress={() =>
            change(
              () => chooseTeam(undefined),
              (row, team) => assignTeam(row.uuid, team)
            )
          }
        />
      ) : null}
      {canTag ? (
        <IconButton
          header
          icon="sell-outline-rounded"
          label={t('actions.addTags')}
          disabled={running}
          onPress={() =>
            change(
              () => chooseTags([]).then((tags) => (tags?.length ? tags : undefined)),
              (row, tags) => setTags(row.uuid, tags, { action: 'add_tags', before: row.tags })
            )
          }
        />
      ) : null}
      <IconButton
        header
        icon="close-rounded"
        label={t('conversation.bulkActions.clearSelection')}
        disabled={running}
        onPress={onClear}
      />
    </View>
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

const useStyles = createStyles(() => ({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space(2) },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  count: { flex: 1 }
}))
