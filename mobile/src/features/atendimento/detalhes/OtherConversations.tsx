import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { PreviousConversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useMinute } from '@/lib/clock'
import { relativeTime } from '@/lib/dates'
import { routes } from '@/navigation/routes'
import { createStyles, greyFill, space } from '@/theme'
import { Group } from '@/ui/rows'
import { Text } from '@/ui/Text'

/** OtherConversations are the contact's conversations the person may open, with the one they came from. */
export function OtherConversations({
  conversations,
  current
}: {
  conversations: PreviousConversation[]
  current: string
}) {
  const styles = useStyles()
  return (
    <Group title={t('globals.terms.conversation', 2)}>
      {conversations.length ? (
        conversations.map((conversation) => (
          <ConversationRow
            key={conversation.uuid}
            conversation={conversation}
            isCurrent={conversation.uuid === current}
          />
        ))
      ) : (
        <Text size="base" color="mutedForeground" style={styles.none}>
          {t('conversation.sidebar.noPreviousConvo')}
        </Text>
      )}
    </Group>
  )
}

function ConversationRow({
  conversation: { uuid, subject, last_message: last, created_at, last_message_at },
  isCurrent
}: {
  conversation: PreviousConversation
  isCurrent: boolean
}) {
  const styles = useStyles()
  const now = useMinute()
  const title = subject || last || t('globals.messages.noMessagesYet')
  return (
    <Pressable
      disabled={isCurrent}
      onPress={() => router.navigate(routes.conversation(uuid))}
      accessibilityRole="button"
      accessibilityState={{ selected: isCurrent }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text size="base" numberOfLines={1}>
          {title}
        </Text>
        {last && last !== title ? (
          <Text color="mutedForeground" numberOfLines={1}>
            {last}
          </Text>
        ) : null}
      </View>
      <Text color="mutedForeground" tabular>
        {[created_at, last_message_at]
          .flatMap((time) => (time ? relativeTime(time, now) : []))
          .join(' • ')}
      </Text>
      {isCurrent ? (
        <Icon name="check-rounded" size={16} color="primary" weight="600" />
      ) : (
        <Icon name="chevron-right-rounded" size={14} color="mutedForeground" />
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  none: { paddingHorizontal: space(4), paddingVertical: space(4) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  text: { flex: 1, minWidth: 0 }
}))
