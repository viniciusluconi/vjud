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

/** Bell opens the notifications, from the header of each tab. */
export function Bell() {
  const styles = useStyles()
  const count = useUnreadCount()
  const label = t('globals.terms.notification', 2)
  useFocusEffect(onFirstScreen)
  return (
    <IconButton
      header
      icon="notifications-outline-rounded"
      label={count ? `${label}: ${count}` : label}
      onPress={() => router.navigate(routes.notifications())}
    >
      {count ? (
        <View style={styles.badge}>
          <Text weight="semibold" color="destructiveForeground" style={styles.count} tabular>
            {countText(count)}
          </Text>
        </View>
      ) : null}
    </IconButton>
  )
}

const useStyles = createStyles((colors) => ({
  badge: {
    position: 'absolute',
    top: 6,
    left: 22,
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
