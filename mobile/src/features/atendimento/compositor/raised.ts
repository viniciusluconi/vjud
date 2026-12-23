import { createContext, useEffect, useRef } from 'react'
import { useWindowDimensions } from 'react-native'
import { useKeyboardState, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import {
  makeMutable,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/**
 * How far what is in the place of the keyboard came up, such as the tray of the "+". It is as tall as the keyboard, so
 * that one gives its place to the other and the conversation stays where it is.
 */
export const Raised = createContext<{
  height: SharedValue<number>
  /** Tells how to close it, for when the conversation scrolls. */
  closes: (close: (() => void) | null) => void
}>({ height: makeMutable(0), closes: () => undefined })

/** The keyboard of an iPhone without a home button, until the one of this phone is seen. */
const USUAL = 336
const seen = { height: USUAL }

/** useKeyboardHeight is how tall the keyboard is on this phone, also while it is not open. */
export function useKeyboardHeight() {
  const { height } = useWindowDimensions()
  const now = useKeyboardState(({ isVisible, height: covered }) => (isVisible ? covered : 0))
  // Without the keyboard of the screen, only a bar comes up.
  useEffect(() => {
    if (now > 200) seen.height = now
  }, [now])
  return Math.min(now > 200 ? now : seen.height, height / 2)
}

/** useLift gives what a bar at the end of the screen needs to stay over the keyboard, or over what took its place. */
export function useLift() {
  const raised = useSharedValue(0)
  const close = useRef<(() => void) | null>(null)
  const { bottom } = useSafeAreaInsets()
  const { height } = useReanimatedKeyboardAnimation()
  const over = (covered: number) => {
    'worklet'
    return Math.max(0, covered - bottom)
  }
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -over(Math.max(-height.get(), raised.get())) }]
  }))
  /** What the list has to leave besides what it already leaves for the keyboard. */
  const extra = useDerivedValue(
    () => over(Math.max(-height.get(), raised.get())) - over(-height.get())
  )
  return {
    raised: { height: raised, closes: (how: (() => void) | null) => void (close.current = how) },
    close: () => close.current?.(),
    style,
    extra
  }
}
