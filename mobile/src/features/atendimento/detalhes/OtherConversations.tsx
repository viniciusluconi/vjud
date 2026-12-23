import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { PreviousConversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { relativeTime } from '@/lib/dates'
import { routes } from '@/navigation/routes'
import { createStyles, radius, space } from '@/theme'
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
  if (!conversations.length) {
    return (
      <Text color="mutedForeground" align="center" style={styles.none}>
        {t('conversation.sidebar.noPreviousConvo')}
      </Text>
    )
  }
  return (
    <View style={styles.list}>
      {conversations.map(({ uuid, subject, last_message: last, created_at, last_message_at }) => (
        <Pressable
          key={uuid}
          disabled={uuid === current}
          onPress={() => router.navigate(routes.conversation(uuid))}
          accessibilityRole="button"
          accessibilityState={{ selected: uuid === current }}
          style={({ pressed }) => [
            styles.row,
            pressed && styles.pressed,
            uuid === current && styles.current
          ]}
        >
          <View style={styles.text}>
            {subject ? (
              <Text weight="medium" numberOfLines={1}>
                {subject}
              </Text>
            ) : null}
            {last ? (
              <Text color="mutedForeground" numberOfLines={1}>
                {last}
              </Text>
            ) : null}
          </View>
          <Text color="mutedForeground" tabular>
            {[created_at, last_message_at]
              .flatMap((time) => (time ? relativeTime(time) : []))
              .join(' • ')}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  none: { paddingVertical: space(4) },
  list: { gap: space(1) },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(2),
    minHeight: 44,
    paddingHorizontal: space(2),
    paddingVertical: space(3),
    borderRadius: radius.md,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  current: { backgroundColor: colors.accent },
  text: { flex: 1, minWidth: 0 }
}))
