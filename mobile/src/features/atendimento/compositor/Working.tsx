import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import Svg, { Rect } from 'react-native-svg'

import { useTheme } from '@/theme'

const AnimatedRect = Animated.createAnimatedComponent(Rect)

const LINE = 1.5
const TURN_MS = 2400

/** Working goes around the box it is in while the AI writes: two lights turning on its edge. */
export function Working({ radius }: { radius: number }) {
  const { colors } = useTheme()
  const still = useReducedMotion()
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  const turn = useSharedValue(0)
  // Around a box with round corners.
  const corner = Math.min(radius, height / 2)
  const length = Math.max(1, 2 * (width + height) - (8 - 2 * Math.PI) * corner)

  useEffect(() => {
    if (still) return
    turn.set(withRepeat(withTiming(1, { duration: TURN_MS, easing: Easing.linear }), -1))
    return () => {
      cancelAnimation(turn)
      turn.set(0)
    }
  }, [still, turn])
  const lights = useAnimatedProps(() => ({ strokeDashoffset: -turn.get() * length }))

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
    >
      <Svg width={width} height={height}>
        <AnimatedRect
          x={LINE / 2}
          y={LINE / 2}
          width={Math.max(0, width - LINE)}
          height={Math.max(0, height - LINE)}
          rx={corner}
          fill="none"
          stroke={colors.chatAccent}
          strokeWidth={LINE}
          strokeLinecap="round"
          {...(still
            ? { strokeOpacity: 0.4 }
            : { strokeDasharray: [length / 4, length / 4], animatedProps: lights })}
        />
      </Svg>
    </View>
  )
}
