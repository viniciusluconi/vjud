import { router, useFocusEffect } from 'expo-router'
import { View } from 'react-native'

import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { createStyles } from '@/theme'
import { IconButton } from '@/ui/Button'
import { countText } from '@/ui/Badge'
import { Text } from '@/ui/Text'
import { onFirstScreen } from './push'
import { useUnreadCount } from './unread'

const BUTTON = 44
/** How much wider the count is with each letter. */
const LETTER = 6

/** Bell opens the notifications, from the header of each tab. */
export function Bell() {
  const styles = useStyles()
  const count = useUnreadCount()
  const label = t('globals.terms.notification', 2)
  const written = count ? countText(count) : ''
  // The button grows with the count, or the bell would be hidden behind it.
  const more = Math.max(0, written.length - 1) * LETTER
  useFocusEffect(onFirstScreen)
  return (
    <IconButton
      header
      icon="notifications-outline-rounded"
      label={count ? `${label}: ${count}` : label}
      onPress={() => router.navigate(routes.notifications())}
      style={{ width: BUTTON + more, paddingRight: more }}
    >
      {written ? (
        <View style={styles.badge}>
          <Text
            weight="semibold"
            color="destructiveForeground"
            allowFontScaling={false}
            tabular
            style={styles.count}
          >
            {written}
          </Text>
        </View>
      ) : null}
    </IconButton>
  )
}

const useStyles = createStyles((colors) => ({
  // At this distance its corner is still inside the round end of the glass, which would cut it.
  badge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: colors.destructive
  },
  count: { fontSize: 10, lineHeight: 13 }
}))
