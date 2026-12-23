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
import { CAPSULE_PHOTO, NameCapsule } from '../conversa/NameCapsule'
import { openItemsQuery } from './threads'

interface Props {
  assistant: number
  /** Undefined while it is not known. */
  thread: AIThread | undefined
  onOpenItems: () => void
}

/** AssistantHeader names the AI and says how much waits for the team, which a touch lists. */
export function AssistantHeader({ assistant, thread, onOpenItems }: Props) {
  const styles = useStyles()
  const { data: open } = useQuery({ ...openItemsQuery(assistant), enabled: thread !== undefined })
  const pending = thread?.pending ?? 0
  const awaiting = open?.filter(isAwaitingTeam).length ?? pending
  const label = t('aiThread.open.title')
  return (
    <Header
      overThread
      leave="back"
      title={
        <NameCapsule
          photo={
            <Avatar assistant name={thread?.name} uri={thread?.avatar_url} size={CAPSULE_PHOTO} />
          }
          name={thread?.name ?? t('aiThread.pageTitle')}
          detail={pending ? t('aiThread.subtitlePending', pending) : t('aiThread.subtitle')}
          accessibilityHint={label}
          onPress={thread && onOpenItems}
        />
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
                <Text
                  weight="semibold"
                  color="primaryForeground"
                  tabular
                  allowFontScaling={false}
                  style={styles.count}
                >
                  {countText(awaiting)}
                </Text>
              </View>
            ) : null}
          </IconButton>
        ) : null
      }
    />
  )
}

const useStyles = createStyles((colors) => ({
  // Inside the circle, which is all that the glass shows.
  badge: {
    position: 'absolute',
    top: 6,
    left: 23,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 999,
    backgroundColor: colors.primary
  },
  count: { fontSize: 10, lineHeight: 13 }
}))
