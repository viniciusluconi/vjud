import { useEffect } from 'react'
import {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

/** usePulse is the opacity of what comes and goes while something is waited for. */
export function usePulse(from = 1, to = 0.5, duration = 1000) {
  const opacity = useSharedValue(from)
  useEffect(() => {
    opacity.set(
      withRepeat(withTiming(to, { duration, easing: Easing.inOut(Easing.quad) }), -1, true)
    )
    return () => cancelAnimation(opacity)
  }, [opacity, to, duration])
  return useAnimatedStyle(() => ({ opacity: opacity.get() }))
}
