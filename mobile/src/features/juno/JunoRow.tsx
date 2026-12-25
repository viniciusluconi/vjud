import { router } from 'expo-router'
import { Keyboard, Pressable, View } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'

import type { JunoMessage } from '@/api/types/juno'
import { t } from '@/i18n'
import { listTime } from '@/lib/dates'
import { oneLine } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { createStyles } from '@/theme'
import { UnreadBadge } from '@/ui/Badge'
import { BLOCK_RADIUS } from '@/ui/Card'
import { WithMenu, type MenuItem } from '@/ui/menus'
import { SwipeRow } from '@/ui/SwipeRow'
import { Text } from '@/ui/Text'
import { Highlighted } from '../atendimento/busca/Highlighted'
import { JunoFace } from '../atendimento/detalhes/juno/JunoFace'
import type { Sign } from '../atendimento/lista/preview'
import { PHOTO, RowLayout } from '../atendimento/lista/RowLayout'
import { askToDeleteChat } from './actions'
import { useUnreadAnswers } from './chat'
import { useDraft } from './draft'
import { isMine, isWriting, previewOf } from './messages'
import { Verified } from './Verified'

interface Props {
  /** The last one of the conversation. */
  message: JunoMessage
  today: Date
  /** While conversations are selected it is out of reach: nothing that is done to several is done to it. */
  disabled?: boolean
  aside?: SharedValue<number>
  /** What was looked for, which the row shows where it is. */
  term?: string
}

/** A finger that goes on to scroll the list does not light the row. */
const PRESS_DELAY = 70

/** What the person sent to Juno is read at once. */
const READ: Sign = { icon: 'done-all-rounded', color: 'primary' }

/** JunoRow is the conversation with Juno among the others, from its first message until it is deleted. */
export function JunoRow({ message, today, disabled, aside, term }: Props) {
  const styles = useStyles()
  const unread = useUnreadAnswers()
  const typed = useDraft(({ content }) => oneLine(content.text))
  const writing = isWriting(message)
  const drafting = !writing && typed !== ''
  const time = listTime(message.created_at, today)
  const text = drafting ? typed : previewOf(message)
  const remove = {
    label: t('conversation.deleteChat'),
    icon: 'delete-outline-rounded',
    destructive: true,
    onPress: () => void askToDeleteChat()
  } satisfies MenuItem
  return (
    <View
      style={disabled && styles.disabled}
      pointerEvents={disabled ? 'none' : 'auto'}
      accessibilityElementsHidden={disabled}
    >
      <SwipeRow
        enabled={!disabled}
        leading={[]}
        trailing={[
          {
            icon: 'delete-rounded',
            label: t('globals.messages.delete'),
            tone: 'destructive',
            run: remove.onPress
          }
        ]}
      >
        <WithMenu items={[remove]} surface="background" radius={BLOCK_RADIUS}>
          {(onLongPress) => (
            <Pressable
              onPress={() => {
                // From a search, it would open under the keyboard.
                Keyboard.dismiss()
                router.navigate(routes.junoChat())
              }}
              onLongPress={onLongPress}
              unstable_pressDelay={PRESS_DELAY}
              accessibilityRole="button"
              accessibilityLabel={[
                t('juno.name'),
                t('juno.badge'),
                time,
                unread > 0 && t('aiThread.unreadCount', unread),
                drafting ? `${t('globals.terms.draft')}: ${text}` : text
              ]
                .filter(Boolean)
                .join(', ')}
              accessibilityActions={[{ name: 'delete', label: remove.label }]}
              onAccessibilityAction={remove.onPress}
            >
              {({ pressed }) => (
                <RowLayout
                  filled={pressed}
                  aside={aside}
                  photo={<JunoFace size={PHOTO} />}
                  name={t('juno.name')}
                  mark={<Verified size={15} />}
                  time={time}
                  unread={unread > 0}
                  signs={isMine(message) && !drafting ? [READ] : undefined}
                  preview={
                    writing ? (
                      <Text weight="italic" color="mutedForeground">
                        {text}
                      </Text>
                    ) : drafting ? (
                      <>
                        <Text color="success">{t('globals.terms.draft')}:</Text> {text}
                      </>
                    ) : term ? (
                      <Highlighted text={text} term={term} />
                    ) : (
                      text
                    )
                  }
                  marks={<UnreadBadge count={unread} />}
                />
              )}
            </Pressable>
          )}
        </WithMenu>
      </SwipeRow>
    </View>
  )
}

const useStyles = createStyles(() => ({ disabled: { opacity: 0.4 } }))
