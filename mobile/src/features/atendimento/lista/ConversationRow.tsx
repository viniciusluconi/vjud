import { memo } from 'react'
import { Pressable, View } from 'react-native'

import type { ConversationListItem } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { listTime } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { createStyles } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { UnreadBadge } from '@/ui/Badge'
import { Checkbox } from '@/ui/controls'
import { SwipeRow, type SwipeAction } from '@/ui/SwipeRow'
import { Text } from '@/ui/Text'
import { useTyping } from './live'
import { rowText } from './preview'
import { rowActions, type RowAction } from './rowActions'
import { RowLayout } from './RowLayout'

interface Props {
  row: ConversationListItem
  /** Any moment of the current day: the times are written from it. */
  today: Date
  /** The name of the team it is with, once known. */
  team: string | undefined
  /** What the person began to write there. */
  draft: string | undefined
  showSubject: boolean
  /** Several conversations are being selected: a touch marks it instead of opening it. */
  selecting: boolean
  selected: boolean
  /** Its own screen, or its menu, is over the list. */
  active: 'open' | 'menu' | null
  onPress: (row: ConversationListItem) => void
  onHold: (row: ConversationListItem) => void
}

/** ConversationRow is a conversation in the list. Only the rows that changed are drawn again. */
export const ConversationRow = memo(function ConversationRow({
  row,
  today,
  team,
  draft,
  showSubject,
  selecting,
  selected,
  active,
  onPress,
  onHold
}: Props) {
  const styles = useStyles()
  const typing = useTyping((state) => state.typing[row.uuid] === true)
  const name = fullName(row.contact)
  const time = row.last_message_at ? listTime(row.last_message_at, today) : undefined
  const unread = row.unread_message_count > 0
  const subject = showSubject ? row.subject : null
  const drafting = !typing && draft !== undefined
  const answered = !typing && !drafting && row.last_message_sender === 'agent'
  const text = typing ? t('globals.terms.typing') : (draft ?? rowText(row.last_message))
  const actions = selecting ? [] : rowActions(row)

  return (
    <SwipeRow
      enabled={!selecting}
      leading={swipeActions(actions, 'unread', 'pin')}
      trailing={swipeActions(actions, 'tags', 'agent', 'delete')}
    >
      <Pressable
        onPress={() => onPress(row)}
        onLongPress={selecting ? undefined : () => onHold(row)}
        style={styles.row}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={[
          name,
          time,
          unread && t('aiThread.unreadCount', row.unread_message_count),
          subject,
          // The colour of a draft and the arrow of who answered, in words.
          named(drafting ? t('globals.terms.draft') : answered && t('globals.terms.agent'), text),
          row.tags.length && named(t('globals.terms.tag', row.tags.length), row.tags.join(', ')),
          ownerLabel(row, team),
          row.pinned && t('conversation.pinned')
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityActions={actions.map(({ id, label }) => ({ name: id, label }))}
        onAccessibilityAction={({ nativeEvent }) =>
          actions.find(({ id }) => id === nativeEvent.actionName)?.run()
        }
      >
        {({ pressed }) => (
          <RowLayout
            state={
              active === 'open'
                ? 'open'
                : selected
                  ? 'selected'
                  : pressed || active === 'menu'
                    ? 'pressed'
                    : 'plain'
            }
            photo={
              selecting ? (
                <View style={styles.check} pointerEvents="none">
                  <Checkbox size={20} checked={selected} onChange={() => onPress(row)} />
                </View>
              ) : (
                <Avatar name={name} uri={row.contact.avatar_url} size={48} />
              )
            }
            name={name}
            time={time}
            unread={unread}
            subject={subject}
            answered={answered}
            preview={
              typing ? (
                <Text color="success">{text}</Text>
              ) : drafting ? (
                <>
                  <Text color="success">{t('globals.terms.draft')}:</Text> {text}
                </>
              ) : (
                text
              )
            }
            marks={
              <>
                <TagsMark count={row.tags.length} />
                <OwnerMark row={row} team={team} />
                {row.pinned ? (
                  <Icon name="keep-rounded" size={16} color="mutedForeground" style={styles.pin} />
                ) : null}
                <UnreadBadge count={row.unread_message_count} />
                <View style={styles.menuPlace} />
              </>
            }
          />
        )}
      </Pressable>
    </SwipeRow>
  )
})

const TONES: Partial<Record<RowAction['id'], SwipeAction['tone']>> = {
  pin: 'plain',
  tags: 'plain',
  delete: 'destructive'
}

/** swipeActions picks some of the row's actions, those the person may do, for one side of the row. */
const swipeActions = (actions: RowAction[], ...ids: RowAction['id'][]): SwipeAction[] =>
  ids
    .flatMap((id) => actions.find((action) => action.id === id) ?? [])
    .map(({ id, icon, label, short = label, run }) => ({
      icon,
      label: short,
      tone: TONES[id] ?? 'primary',
      run
    }))

function TagsMark({ count }: { count: number }) {
  const styles = useStyles()
  if (!count) return null
  return (
    <View style={styles.tags}>
      {count > 1 ? (
        <Icon name="sell-rounded" size={16} color="primary" style={styles.tagBehind} />
      ) : null}
      <Icon
        name="sell-rounded"
        size={16}
        color="primary"
        style={count > 1 ? styles.tagInFront : undefined}
      />
    </View>
  )
}

/** named says what a text is before it. What is not known is left out. */
const named = (what: string | false, text: string | undefined) =>
  [what, text].filter(Boolean).join(': ')

const ownerLabel = (row: ConversationListItem, team: string | undefined) =>
  row.assigned_user_id
    ? named(t('globals.terms.assignee'), fullName(row.assignee))
    : row.assigned_team_id
      ? named(t('globals.terms.team'), team)
      : ''

/** OwnerMark is the photo of who takes care of the conversation, or of the team it waits for. */
function OwnerMark({ row, team }: { row: ConversationListItem; team: string | undefined }) {
  const { assignee } = row
  if (row.assigned_user_id) {
    return assignee ? (
      <Avatar
        name={fullName(assignee)}
        uri={assignee.avatar_url}
        size={20}
        assistant={assignee.type === 'ai_assistant'}
      />
    ) : (
      <Icon name="how-to-reg-outline-rounded" size={12} color="mutedForeground" />
    )
  }
  if (!row.assigned_team_id) return null
  return team ? (
    <Avatar group name={team} size={20} />
  ) : (
    <Icon name="group-outline-rounded" size={12} color="mutedForeground" />
  )
}

const useStyles = createStyles(() => ({
  // Two rows in colour, one after the other, do not touch.
  row: { paddingBottom: 1 },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  // Where the web has the button of the mouse's menu. It is what spaces the line, and ends it before the edge.
  menuPlace: { height: 24 },
  tags: { flexDirection: 'row' },
  tagBehind: { opacity: 0.5 },
  tagInFront: { marginLeft: -10 },
  pin: { transform: [{ rotate: '45deg' }] }
}))
