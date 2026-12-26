import { View, type DimensionValue } from 'react-native'
import Animated from 'react-native-reanimated'

import { errorMessage, isOffline } from '@/api/errors'
import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { MARGIN, createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { usePulse } from '@/ui/usePulse'
import { PHOTO } from './RowLayout'

/** ListMessage takes the place of the rows when there is none, with a way out when there is one. */
export function ListMessage({
  text,
  action
}: {
  text: string
  action?: { label: string; onPress: () => void }
}) {
  const styles = useStyles()
  return (
    <View style={styles.message}>
      <Text size="base" color="mutedForeground" align="center">
        {text}
      </Text>
      {action ? <Button variant="ghost" {...action} /> : null}
    </View>
  )
}

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const styles = useStyles()
  const online = useNetwork((state) => state.online)
  const offline = !online || isOffline(error)
  return (
    <View style={styles.message}>
      <EmptyState
        icon={offline ? 'wifi-off-rounded' : 'error-outline-rounded'}
        title={
          offline ? t('globals.messages.noInternetConnection') : t('conversation.couldNotFetch')
        }
        description={offline ? t('app.state.offlineDescription') : errorMessage(error)}
        action={<Button variant="outline" label={t('viajud.action.tryAgain')} onPress={onRetry} />}
      />
    </View>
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
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('globals.terms.loading')}
        >
          <Spinner size={20} color="mutedForeground" />
        </View>
      ) : failed ? (
        <Button size="sm" variant="outline" label={t('globals.terms.loadMore')} onPress={onMore} />
      ) : complete ? (
        <Text size="12" color="mutedForeground" align="center">
          {t('conversation.allLoaded')}
        </Text>
      ) : null}
    </View>
  )
}

const ROWS = 9
const NAMES = [112, 148, 124, 164, 100]
const PREVIEWS: DimensionValue[] = ['88%', '72%', '94%', '64%', '80%']

/** ListSkeleton holds the place of the rows the first time. */
export function ListSkeleton() {
  const styles = useStyles()
  return (
    <Animated.View
      style={usePulse(1, 0.55, 1200)}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: ROWS }, (_, index) => (
        <View key={index} style={styles.row}>
          <View style={[styles.bar, styles.photo]} />
          <View style={styles.lines}>
            <View style={styles.first}>
              <View style={[styles.bar, { width: NAMES[index % NAMES.length], height: 14 }]} />
              <View style={[styles.bar, styles.time]} />
            </View>
            <View
              style={[styles.bar, styles.preview, { width: PREVIEWS[index % PREVIEWS.length] }]}
            />
            <View style={styles.line} />
          </View>
        </View>
      ))}
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  // In the middle of what the list leaves free.
  message: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: space(8),
    paddingVertical: space(6)
  },
  footer: { minHeight: 56, alignItems: 'center', paddingTop: 18 },
  // As the rows that will come: see RowLayout.
  row: { flexDirection: 'row', height: 68.5, paddingLeft: MARGIN, gap: space(3) },
  bar: { borderRadius: 7, backgroundColor: greyFill(colors) },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2, marginTop: 6 },
  lines: { flex: 1, justifyContent: 'space-between', paddingTop: 9 },
  first: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: MARGIN
  },
  time: { width: 40, height: 12 },
  preview: { height: 12, marginBottom: 18 },
  line: { height: 0.5, marginRight: MARGIN, backgroundColor: colors.border }
}))
