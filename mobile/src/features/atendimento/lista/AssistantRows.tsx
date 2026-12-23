import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { AIThread } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { listTime } from '@/lib/dates'
import { routes } from '@/navigation/routes'
import { quoteText } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { UnreadBadge } from '@/ui/Badge'
import { Text } from '@/ui/Text'
import { forTouch } from '../assistente/thread'
import { RowLayout } from './RowLayout'

/** AssistantRows are the conversations between each AI assistant and the team, always over the others. */
export function AssistantRows({ threads, today }: { threads: AIThread[]; today: Date }) {
  return (
    <View accessibilityLabel={t('aiThread.listLabel')}>
      {threads.map((thread) => (
        <AssistantRow key={thread.assistant_id} thread={thread} today={today} />
      ))}
    </View>
  )
}

function AssistantRow({ thread, today }: { thread: AIThread; today: Date }) {
  const styles = useStyles()
  const { name, last, unread, pending } = thread
  const time = last ? listTime(last.created_at, today) : undefined
  const preview = last ? forTouch(quoteText(last)) : t('aiThread.empty')
  const answered = last?.author === 'agent'
  return (
    <Pressable
      onPress={() => router.navigate(routes.assistant(String(thread.assistant_id)))}
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        time,
        pending && t('aiThread.pendingCount', pending),
        unread && t('aiThread.unreadCount', unread),
        answered ? `${t('globals.terms.agent')}: ${preview}` : preview,
        t('aiThread.pinned')
      ]
        .filter(Boolean)
        .join(', ')}
    >
      {({ pressed }) => (
        <RowLayout
          state={pressed ? 'pressed' : 'plain'}
          photo={<Avatar assistant name={name} uri={thread.avatar_url} size={48} />}
          name={name}
          time={time}
          unread={unread > 0}
          preview={preview}
          answered={answered}
          marks={
            <>
              {pending ? (
                <View style={styles.pending}>
                  <Text size="xs" weight="medium" color="primary">
                    {t('aiThread.pendingCount', pending)}
                  </Text>
                </View>
              ) : null}
              <UnreadBadge count={unread} />
              <Icon
                name="keep-outline-rounded"
                size={16}
                color="mutedForeground"
                style={styles.pin}
              />
            </>
          }
        />
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  pending: {
    minHeight: 20,
    justifyContent: 'center',
    paddingHorizontal: space(2),
    borderRadius: 999,
    backgroundColor: withAlpha(colors.primary, 0.1)
  },
  pin: { transform: [{ rotate: '45deg' }] }
}))
