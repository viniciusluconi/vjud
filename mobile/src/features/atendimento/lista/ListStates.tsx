import { useEffect, type ReactNode } from 'react'
import { View, type DimensionValue } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

import { errorMessage, isOffline } from '@/api/errors'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useNetwork } from '@/realtime/network'
import { createStyles, radius, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

/** ListMessage takes the place of the rows when there is none. */
export function ListMessage({
  icon,
  title,
  message,
  action
}: {
  icon: IconName
  title: string
  message?: string
  action?: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.message}>
      <Icon name={icon} size={40} color="mutedForeground" style={styles.icon} />
      <Text weight="medium" align="center">
        {title}
      </Text>
      {message ? (
        <Text color="mutedForeground" align="center" style={styles.text}>
          {message}
        </Text>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  )
}

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const online = useNetwork((state) => state.online)
  const offline = !online || isOffline(error)
  return (
    <ListMessage
      icon={offline ? 'wifi-off-rounded' : 'feedback-outline-rounded'}
      title={offline ? t('globals.messages.noInternetConnection') : t('conversation.couldNotFetch')}
      message={offline ? t('app.state.offlineDescription') : errorMessage(error)}
      action={
        <Button size="sm" variant="outline" label={t('viajud.action.tryAgain')} onPress={onRetry} />
      }
    />
  )
}

/** ListFooter is the end of the list: more on the way, a way to ask again, or everything shown. */
export function ListFooter({
  loading,
  failed,
  complete,
  onMore
}: {
  loading: boolean
  failed: boolean
  complete: boolean
  onMore: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.footer}>
      {loading ? (
        <View style={styles.loading}>
          <Spinner size={16} color="mutedForeground" />
          <Text size="xs" weight="medium" color="mutedForeground">
            {t('globals.terms.loading')}
          </Text>
        </View>
      ) : failed ? (
        <Button size="sm" variant="ghost" label={t('globals.terms.loadMore')} onPress={onMore} />
      ) : complete ? (
        <Text color="mutedForeground">{t('conversation.allLoaded')}</Text>
      ) : null}
    </View>
  )
}

const NAMES = [96, 128, 108, 142, 88]
const PREVIEWS: DimensionValue[] = ['100%', '78%', '92%', '64%', '86%']
const WITH_COUNT = [true, false, false, true, false]

/** ListSkeleton holds the place of the rows the first time. */
export function ListSkeleton() {
  const styles = useStyles()
  const pulse = useSharedValue(1)
  useEffect(() => {
    const fade = { duration: 1200, easing: Easing.inOut(Easing.ease) }
    pulse.set(withRepeat(withTiming(0.55, fade), -1, true))
    return () => cancelAnimation(pulse)
  }, [pulse])
  const fade = useAnimatedStyle(() => ({ opacity: pulse.get() }))
  return (
    <Animated.View
      style={fade}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: 12 }, (_, index) => (
        <View key={index} style={styles.row}>
          <View style={[styles.bar, styles.photo]} />
          <View style={styles.lines}>
            <View style={styles.line}>
              <View style={[styles.bar, { width: NAMES[index % 5], height: 14 }]} />
              <View style={[styles.bar, styles.time]} />
            </View>
            <View style={styles.line}>
              <View style={styles.preview}>
                <View style={[styles.bar, { width: PREVIEWS[index % 5], height: 12 }]} />
              </View>
              {WITH_COUNT[index % 5] ? <View style={[styles.bar, styles.count]} /> : null}
            </View>
          </View>
        </View>
      ))}
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  message: {
    minHeight: 256,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(10),
    paddingVertical: space(8)
  },
  icon: { opacity: 0.4, marginBottom: space(5) },
  text: { maxWidth: 240, marginTop: space(1.5), lineHeight: 22.75 },
  action: { marginTop: space(4) },
  footer: { minHeight: 84, alignItems: 'center', justifyContent: 'center', padding: space(5) },
  loading: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    height: 72,
    marginHorizontal: space(2),
    marginBottom: 1,
    paddingLeft: 13,
    paddingRight: space(4)
  },
  bar: { borderRadius: radius.sm, backgroundColor: colors.muted },
  photo: { width: 48, height: 48, borderRadius: 24 },
  lines: { flex: 1, gap: space(2) },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2)
  },
  time: { width: 36, height: 12 },
  preview: { flex: 1 },
  count: { width: 20, height: 20, borderRadius: 10 }
}))
