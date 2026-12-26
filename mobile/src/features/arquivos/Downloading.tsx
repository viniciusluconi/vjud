import { View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

// Most files arrive before this, and a bar that comes and goes would only flash.
const LATE_MS = 700

/** Downloading waits for a file. When it takes long, it tells how much came and lets the person give up. */
export function Downloading({ fraction, onCancel }: { fraction: number; onCancel: () => void }) {
  const styles = useStyles()
  const percent = Math.round(fraction * 100)
  return (
    <View style={styles.center}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('app.file.downloading')}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={styles.progress}
      >
        <Spinner size={28} color="mutedForeground" />
        <Animated.View entering={FadeIn.delay(LATE_MS)} style={styles.details}>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${percent}%` }]} />
          </View>
          <Text color="mutedForeground" tabular>
            {percent ? t('app.file.downloaded', { percent }) : t('app.file.downloading')}
          </Text>
        </Animated.View>
      </View>
      <Animated.View entering={FadeIn.delay(LATE_MS)}>
        {/* Without a fill: glass may not fade in. */}
        <Button variant="ghost" label={t('globals.messages.cancel')} onPress={onCancel} />
      </Animated.View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(3) },
  progress: { alignItems: 'center', gap: space(5) },
  details: { alignItems: 'center', gap: space(2) },
  track: {
    width: 200,
    height: 4,
    borderRadius: 2,
    backgroundColor: greyFill(colors),
    overflow: 'hidden'
  },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.primary }
}))
