import { useImperativeHandle, type ReactNode, type Ref } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'

import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles } from '@/theme'
import { shadows } from '@/theme/effects'
import type { Frame } from './context'

const START = 16
const TRIGGER = 56
const LIMIT = 80
const LONG_PRESS_MS = 350
const BACK_MS = 200

export interface BubbleGesturesRef {
  /** Opens the menu for who cannot hold the bubble. */
  openMenu: () => void
}

interface Props {
  ref?: Ref<BubbleGesturesRef>
  /** WhatsApp takes an answer to this message. */
  canReply: boolean
  onReply: () => void
  /** Undefined when the message has no menu. */
  onLongPress?: (frame: Frame) => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/**
 * BubbleGestures answers a message when its bubble is pulled to the right, and opens its menu when it is held, as
 * WhatsApp does.
 */
export function BubbleGestures({ ref, canReply, onReply, onLongPress, children, style }: Props) {
  const styles = useStyles()
  const bubble = useAnimatedRef<Animated.View>()
  const size = useSharedValue({ width: 0, height: 0 })
  const pulled = useSharedValue(0)
  const ready = useSharedValue(false)

  const open = (frame: Frame) => {
    haptics.light()
    onLongPress?.(frame)
  }

  useImperativeHandle(ref, () => ({
    openMenu: () =>
      bubble.current?.measureInWindow((x, y, width, height) => open({ x, y, width, height }))
  }))

  const pull = Gesture.Pan()
    .enabled(canReply)
    .activeOffsetX(START)
    .failOffsetX(-START)
    .failOffsetY([-START, START])
    // Counted from where the gesture began to be one.
    .onUpdate(({ translationX }) => {
      pulled.set(Math.min(Math.max(translationX, 0), LIMIT))
      const enough = pulled.get() >= TRIGGER
      if (enough === ready.get()) return
      ready.set(enough)
      if (enough) runOnJS(haptics.light)()
    })
    .onEnd(() => {
      if (ready.get()) runOnJS(onReply)()
    })
    .onFinalize(() => {
      ready.set(false)
      pulled.set(withTiming(0, { duration: BACK_MS }))
    })
  const press = Gesture.LongPress()
    .enabled(onLongPress !== undefined)
    .minDuration(LONG_PRESS_MS)
    .onStart(({ absoluteX, absoluteY, x, y }) =>
      runOnJS(open)({ x: absoluteX - x, y: absoluteY - y, ...size.get() })
    )

  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: pulled.get() }] }))
  const arrow = useAnimatedStyle(() => {
    const progress = Math.min(1, pulled.get() / TRIGGER)
    return { opacity: progress, transform: [{ scale: interpolate(progress, [0, 1], [0.5, 1]) }] }
  })

  return (
    <View style={style}>
      <Animated.View style={[styles.reply, arrow]} pointerEvents="none">
        <View style={styles.circle}>
          <Icon name="reply-rounded" size={20} color="mutedForeground" />
        </View>
      </Animated.View>
      <GestureDetector gesture={Gesture.Race(pull, press)}>
        <Animated.View
          ref={bubble}
          style={moved}
          onLayout={({ nativeEvent: { layout } }) =>
            size.set({ width: layout.width, height: layout.height })
          }
        >
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  reply: { ...StyleSheet.absoluteFill, left: 0, right: undefined, justifyContent: 'center' },
  circle: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.card,
    boxShadow: shadows.small
  }
}))
