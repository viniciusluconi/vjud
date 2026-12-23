import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'

import type { AIThread } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { isAwaitingTeam } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { countText } from '@/ui/Badge'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Text } from '@/ui/Text'
import { openItemsQuery } from './threads'

interface Props {
  assistant: number
  /** Undefined while it is not known. */
  thread: AIThread | undefined
  onOpenItems: () => void
}

/** AssistantHeader names the AI and says how much waits for the team. */
export function AssistantHeader({ assistant, thread, onOpenItems }: Props) {
  const styles = useStyles()
  const { data: open } = useQuery({ ...openItemsQuery(assistant), enabled: thread !== undefined })
  const pending = thread?.pending ?? 0
  const awaiting = open?.filter(isAwaitingTeam).length ?? pending
  const label = t('aiThread.open.title')
  return (
    <Header
      leave="back"
      title={
        <View style={styles.assistant}>
          <Avatar assistant name={thread?.name} uri={thread?.avatar_url} size={40} />
          <View style={styles.names}>
            <Text
              size="base"
              weight="semibold"
              numberOfLines={1}
              accessibilityRole="header"
              style={styles.name}
            >
              {thread?.name ?? t('aiThread.pageTitle')}
            </Text>
            <Text size="xs" color="mutedForeground" numberOfLines={1}>
              {pending ? t('aiThread.subtitlePending', pending) : t('aiThread.subtitle')}
            </Text>
          </View>
        </View>
      }
      actions={
        thread ? (
          <IconButton
            header
            icon="checklist-rounded"
            label={awaiting ? `${label}: ${t('aiThread.pendingCount', awaiting)}` : label}
            onPress={onOpenItems}
          >
            {awaiting ? (
              <View style={styles.badge}>
                <Text size="11" weight="semibold" color="primaryForeground" tabular>
                  {countText(awaiting)}
                </Text>
              </View>
            ) : null}
          </IconButton>
        ) : undefined
      }
    />
  )
}

const useStyles = createStyles((colors) => ({
  assistant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingVertical: space(1)
  },
  names: { flex: 1, minWidth: 0 },
  name: { lineHeight: 20 },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    minHeight: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 999,
    backgroundColor: colors.primary
  }
}))
