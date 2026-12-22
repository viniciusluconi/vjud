import { useEffect } from 'react'
import { View, type DimensionValue } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

import { t } from '@/i18n'
import { bubble, createStyles, space } from '@/theme'

// Runs of bubbles from each side, as in the web.
const BUBBLES: { sent: boolean; first: boolean; width: DimensionValue; lines: DimensionValue[] }[] =
  [
    { sent: false, first: true, width: '58%', lines: ['100%', '78%'] },
    { sent: false, first: false, width: '42%', lines: ['100%'] },
    { sent: true, first: true, width: '66%', lines: ['100%', '92%', '60%'] },
    { sent: false, first: true, width: '72%', lines: ['100%', '85%'] },
    { sent: true, first: true, width: '50%', lines: ['100%'] },
    { sent: true, first: false, width: '38%', lines: ['100%'] },
    { sent: false, first: true, width: '60%', lines: ['100%', '70%'] },
    { sent: true, first: true, width: '54%', lines: ['100%', '88%'] },
    { sent: false, first: true, width: '58%', lines: ['100%', '78%'] },
    { sent: false, first: false, width: '42%', lines: ['100%'] }
  ]

const PULSE_MS = 1200

/** ThreadSkeleton holds the place of the messages while they come for the first time. */
export function ThreadSkeleton() {
  const styles = useStyles()
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.set(
      withRepeat(
        withTiming(0.55, { duration: PULSE_MS, easing: Easing.inOut(Easing.quad) }),
        -1,
        true
      )
    )
    return () => cancelAnimation(pulse)
  }, [pulse])
  const pulsing = useAnimatedStyle(() => ({ opacity: pulse.get() }))
  return (
    <View
      style={styles.skeleton}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {BUBBLES.map(({ sent, first, width, lines }, index) => (
        <View
          key={index}
          style={[styles.column, sent && styles.sent, first ? styles.run : styles.same]}
        >
          <View style={[styles.bubble, sent ? styles.out : styles.in, { width }]}>
            {lines.map((line, at) => (
              <Animated.View key={at} style={[styles.line, { width: line }, pulsing]} />
            ))}
            <Animated.View style={[styles.time, pulsing]} />
          </View>
        </View>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  // From the bottom up, as the messages that will take its place.
  skeleton: {
    flex: 1,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    paddingHorizontal: space(4),
    paddingBottom: space(10)
  },
  column: { width: '85%' },
  sent: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  run: { marginTop: space(3) },
  same: { marginTop: space(0.5) },
  bubble: {
    gap: space(2),
    paddingHorizontal: space(2.5),
    paddingVertical: space(2),
    borderRadius: bubble.radius
  },
  in: { backgroundColor: colors.chatBubbleIn },
  out: { backgroundColor: colors.chatBubbleOut },
  line: { height: 12, borderRadius: 4, backgroundColor: colors.muted },
  time: {
    alignSelf: 'flex-end',
    width: 32,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.muted
  }
}))
