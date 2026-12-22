import { useEffect } from 'react'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

import { createStyles, withAlpha } from '@/theme'

const PULSE_MS = 1200

/** LoadingBar is a thin line under the header while something is being brought. */
export function LoadingBar() {
  const styles = useStyles()
  const pulse = useSharedValue(0.4)
  useEffect(() => {
    pulse.set(
      withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.inOut(Easing.quad) }), -1, true)
    )
    return () => cancelAnimation(pulse)
  }, [pulse])
  const pulsing = useAnimatedStyle(() => ({ opacity: pulse.get() }))
  return <Animated.View style={[styles.bar, pulsing]} pointerEvents="none" />
}

const useStyles = createStyles((colors) => ({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: withAlpha(colors.primary, 0.4)
  }
}))
