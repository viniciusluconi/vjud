import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'

import type { AIThread } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { listTime } from '@/lib/dates'
import { routes } from '@/navigation/routes'
import { useAgent } from '@/session/store'
import { quoteText } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { UnreadBadge } from '@/ui/Badge'
import { Text } from '@/ui/Text'
import { forTouch, isMine } from '../assistente/thread'
import { PinMark } from './ConversationRow'
import { PHOTO, RowLayout } from './RowLayout'

interface Props {
  threads: AIThread[]
  today: Date
  /** While conversations are selected they are out of reach. */
  disabled: boolean
  aside: SharedValue<number>
}

/** AssistantRows are the conversations between each AI assistant and the team, always over the others. */
export function AssistantRows({ threads, disabled, ...row }: Props) {
  const styles = useStyles()
  return (
    <View
      accessibilityLabel={t('aiThread.listLabel')}
      accessibilityElementsHidden={disabled}
      pointerEvents={disabled ? 'none' : 'auto'}
      style={disabled && styles.disabled}
    >
      {threads.map((thread) => (
        <AssistantRow key={thread.assistant_id} thread={thread} {...row} />
      ))}
    </View>
  )
}

function AssistantRow({
  thread,
  today,
  aside
}: Pick<Props, 'today' | 'aside'> & { thread: AIThread }) {
  const styles = useStyles()
  const me = useAgent()?.id
  const { name, last, unread, pending } = thread
  const time = last ? listTime(last.created_at, today) : undefined
  const text = last ? forTouch(quoteText(last)) : t('aiThread.empty')
  // Several people write to it, as in a group.
  const author =
    last?.author === 'agent'
      ? isMine(last, me)
        ? t('globals.terms.you')
        : last.author_name || t('globals.terms.agent')
      : undefined
  return (
    <Pressable
      onPress={() => router.navigate(routes.assistant(String(thread.assistant_id)))}
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        time,
        pending && t('aiThread.pendingCount', pending),
        unread && t('aiThread.unreadCount', unread),
        author ? `${author}: ${text}` : text,
        t('aiThread.pinned')
      ]
        .filter(Boolean)
        .join(', ')}
    >
      {({ pressed }) => (
        <RowLayout
          filled={pressed}
          aside={aside}
          photo={<Avatar assistant name={name} uri={thread.avatar_url} size={PHOTO} />}
          name={name}
          time={time}
          unread={unread > 0}
          preview={
            author ? (
              <>
                <Text weight="medium" color="mutedForeground">
                  {author}:
                </Text>{' '}
                {text}
              </>
            ) : (
              text
            )
          }
          marks={
            <>
              {pending ? (
                <View style={styles.pending}>
                  <Text size="xs" weight="medium" color="primary" numberOfLines={1}>
                    {t('aiThread.pendingCount', pending)}
                  </Text>
                </View>
              ) : null}
              <PinMark />
              <UnreadBadge count={unread} />
            </>
          }
        />
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  disabled: { opacity: 0.4 },
  pending: {
    minHeight: 18,
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: withAlpha(colors.primary, 0.12)
  }
}))
