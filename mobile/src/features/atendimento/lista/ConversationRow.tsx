import { memo } from 'react'
import { Pressable } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { listTime } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { useAgent, useSession } from '@/session/store'
import { plainWhatsAppText } from '@/shared/atendimento'
import { Avatar } from '@/ui/Avatar'
import { UnreadBadge } from '@/ui/Badge'
import { BLOCK_RADIUS } from '@/ui/Card'
import { WithMenu } from '@/ui/menus'
import { SwipeRow } from '@/ui/SwipeRow'
import { Text } from '@/ui/Text'
import { Highlighted, isIn } from '../busca/Highlighted'
import { readInline } from '../conversa/whatsappFormat'
import { Runs } from '../conversa/WhatsAppText'
import { useLastMessage } from './lastMessages'
import type { RowItem } from './listData'
import { useTyping } from './live'
import { isMuted, type Marks } from './marks'
import { lastLine } from './preview'
import { menuOf, rowActions, swipesOf } from './rowActions'
import { PHOTO, RowLayout } from './RowLayout'

interface Props {
  row: RowItem
  /** Any moment of the current day: the times are written from it. */
  today: Date
  /** The name of the team it is with, once known. */
  team: string | undefined
  /** The list is of one team: its mark would be in every row. */
  ofTeam?: boolean
  /** What the person began to write there. */
  draft: string | undefined
  showSubject: boolean
  /** What the person marked on it, once known. */
  marks?: Marks
  /** Its own screen is over the list. */
  open?: boolean
  /** Several conversations are being selected: a touch marks it instead of opening it. */
  selecting?: boolean
  selected?: boolean
  aside?: SharedValue<number>
  /** What was searched, stronger where it is. */
  term?: string
  onPress: (row: RowItem) => void
  /** Begins to select several, with this one. */
  onSelect?: (uuid: string) => void
}

const NONE: string[] = []

/** A finger that goes on to scroll the list does not light the row. */
const PRESS_DELAY = 70

/** ConversationRow is a conversation in the list. Only the rows that changed are drawn again. */
export const ConversationRow = memo(function ConversationRow({
  row,
  today,
  team,
  ofTeam = false,
  draft,
  showSubject,
  marks,
  open = false,
  selecting = false,
  selected = false,
  aside,
  term,
  onPress,
  onSelect
}: Props) {
  const typing = useTyping((state) => state.typing[row.uuid] === true)
  const { last, supported } = useLastMessage(row)
  const permissions = useAgent()?.permissions ?? NONE
  const line = lastLine(row, last, supported)

  const name = fullName(row.contact)
  const time = row.last_message_at ? listTime(row.last_message_at, today) : undefined
  const unread = row.unread_message_count ?? 0
  const subject = showSubject ? row.subject : null
  const drafting = !typing && draft !== undefined
  const text = typing ? t('globals.terms.typing') : (draft ?? line.text)
  const formatted = !typing && !drafting && row.inbox_channel === 'whatsapp'
  const why = term && whyFound(row, term, [name, subject])
  const signs = typing || drafting ? [] : line.signs
  const actions = selecting
    ? []
    : rowActions(row, {
        permissions,
        team,
        marks,
        select: onSelect && (() => onSelect(row.uuid))
      })

  return (
    <SwipeRow enabled={!selecting} {...swipesOf(row, actions)}>
      <WithMenu items={menuOf(actions)} surface="background" radius={BLOCK_RADIUS}>
        {(onLongPress) => (
          <Pressable
            onPress={() => onPress(row)}
            onLongPress={selecting ? undefined : onLongPress}
            unstable_pressDelay={PRESS_DELAY}
            accessibilityRole={selecting ? 'checkbox' : 'button'}
            accessibilityState={selecting ? { checked: selected } : undefined}
            accessibilityLabel={[
              name,
              time,
              unread > 0 && t('aiThread.unreadCount', unread),
              why,
              subject,
              // What is only drawn, in words: a draft, who answered and how far it got.
              named(
                drafting ? t('globals.terms.draft') : typing ? undefined : line.from,
                formatted ? plainWhatsAppText(text) : text
              ),
              ...signs.map(({ label }) => label),
              row.tags.length &&
                named(t('globals.terms.tag', row.tags.length), row.tags.join(', ')),
              ownerLabel(row, team),
              row.pinned && t('conversation.pinned'),
              isMuted(marks) && t('conversation.muted')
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
                filled={open || selected || pressed}
                aside={aside}
                selecting={selecting}
                selected={selected}
                photo={<Avatar name={name} uri={row.contact.avatar_url} size={PHOTO} />}
                name={term ? <Highlighted text={name} term={term} /> : name}
                time={time}
                unread={unread > 0}
                subject={
                  why || (term && subject) ? (
                    <Highlighted
                      text={[why, subject].filter(Boolean).join(' · ')}
                      term={term ?? ''}
                    />
                  ) : (
                    subject
                  )
                }
                signs={signs}
                labels={row.tags}
                preview={
                  typing ? (
                    <Text weight="italic" color="mutedForeground">
                      {text}
                    </Text>
                  ) : drafting ? (
                    <>
                      <Text color="primaryText">{t('globals.terms.draft')}:</Text> {text}
                    </>
                  ) : formatted ? (
                    <Runs plainLinks runs={readInline(text)} />
                  ) : (
                    text
                  )
                }
                marks={
                  <>
                    {ofTeam ? null : <OwnerMark row={row} team={team} />}
                    {isMuted(marks) ? <MutedMark /> : null}
                    {row.pinned ? <PinMark /> : null}
                    <UnreadBadge count={unread} />
                  </>
                }
              />
            )}
          </Pressable>
        )}
      </WithMenu>
    </SwipeRow>
  )
})

/** whyFound gives what has the term and the row does not show: the number of the conversation or the e-mail. */
const whyFound = (
  { reference_number: number, contact }: RowItem,
  term: string,
  shown: (string | null)[]
) =>
  shown.some((text) => isIn(text, term))
    ? undefined
    : isIn(number, term)
      ? `#${number}`
      : isIn(contact.email, term)
        ? contact.email
        : undefined

/** named says what a text is before it. What is not known is left out. */
const named = (what: string | undefined, text: string | undefined) =>
  [what, text].filter(Boolean).join(': ')

const ownerLabel = (row: RowItem, team: string | undefined) =>
  row.assigned_user_id
    ? named(t('globals.terms.assignee'), fullName(row.assignee))
    : row.assigned_team_id
      ? named(t('globals.terms.team'), team)
      : ''

const MARK = 18

/**
 * OwnerMark is the photo of who takes care of the conversation, when it is somebody else, or of the team it waits for.
 */
function OwnerMark({ row, team }: { row: RowItem; team: string | undefined }) {
  const me = useSession((state) => state.agent?.id)
  const { assigned_user_id: owner, assignee } = row
  if (owner === me) return null
  if (owner)
    return assignee ? (
      <Avatar
        name={fullName(assignee)}
        uri={assignee.avatar_url}
        size={MARK}
        assistant={assignee.type === 'ai_assistant'}
      />
    ) : (
      <Icon name="person-rounded" size={16} color="mutedForeground" />
    )
  if (!row.assigned_team_id) return null
  return team ? (
    <Avatar group name={team} size={MARK} />
  ) : (
    <Icon name="group-rounded" size={16} color="mutedForeground" />
  )
}

/** MutedMark is the bell of what does not notify. */
const MutedMark = () => (
  <Icon name="notifications-off-outline-rounded" size={18} color="mutedForeground" />
)

/** PinMark is the pin of what stays on top. */
export const PinMark = () => <Icon name="keep-rounded" size={18} color="mutedForeground" />
