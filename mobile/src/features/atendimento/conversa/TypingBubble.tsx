import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming
} from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Bubble } from './Bubble'

const DELAYS = [0, 150, 300]
const BOUNCE_MS = 500

/** TypingBubble is three dots while the contact writes. */
export function TypingBubble() {
  const styles = useStyles()
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={t('globals.terms.typing')}
      accessibilityLiveRegion="polite"
    >
      <Bubble tone="in">
        <View style={styles.dots}>
          {DELAYS.map((delay) => (
            <Dot key={delay} delay={delay} />
          ))}
        </View>
      </Bubble>
    </View>
  )
}

function Dot({ delay }: { delay: number }) {
  const styles = useStyles()
  const still = useReducedMotion()
  const height = useSharedValue(0)
  useEffect(() => {
    if (still) return
    const jump = withSequence(
      withTiming(-2, { duration: BOUNCE_MS, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: BOUNCE_MS, easing: Easing.in(Easing.quad) })
    )
    height.set(withDelay(delay, withRepeat(jump, -1)))
    return () => cancelAnimation(height)
  }, [delay, still, height])
  const bounce = useAnimatedStyle(() => ({ transform: [{ translateY: height.get() }] }))
  return <Animated.View style={[styles.dot, bounce]} />
}

const useStyles = createStyles((colors) => ({
  row: { alignItems: 'flex-start', marginTop: space(3) },
  dots: {
    flexDirection: 'row',
    gap: space(1),
    paddingHorizontal: space(0.5),
    paddingVertical: space(2)
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mutedForeground }
}))
