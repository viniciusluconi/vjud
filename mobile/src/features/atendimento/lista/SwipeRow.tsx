import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, easing, space, useTheme, type ColorName } from '@/theme'
import { Text } from '@/ui/Text'

export interface SwipeAction {
  icon: IconName
  /** One word, under the icon. */
  label: string
  tone: 'primary' | 'plain' | 'destructive'
  run: () => void
}

interface Props {
  /** Shown when the row goes to the right. Pulled across the screen, the row runs the first by itself. */
  leading: SwipeAction[]
  /** Shown when the row goes to the left. None runs without a touch. */
  trailing: SwipeAction[]
  enabled: boolean
  children: ReactNode
}

const ACTION_WIDTH = 76
/** How much of the screen the row crosses to run the first action by itself. */
const FULL_SWIPE = 0.55
/** How much the row still follows the finger where there is nothing to show. */
const RESISTANCE = 0.2
/** How far, in seconds of its speed, the row goes on after the finger leaves it. */
const THROW = 0.15
const move = { duration: 250, easing: Easing.bezier(...easing.drawer) }

const TONES: Record<SwipeAction['tone'], { fill: ColorName; content: ColorName }> = {
  primary: { fill: 'primary', content: 'primaryForeground' },
  plain: { fill: 'mutedForeground', content: 'background' },
  destructive: { fill: 'destructive', content: 'destructiveForeground' }
}

// As in iOS, opening a row closes the one that was open.
let openRow: { x: SharedValue<number>; close: () => void } | null = null

/** closeSwipe takes back the row that is open, such as when the list scrolls. */
export function closeSwipe() {
  openRow?.close()
  openRow = null
}

/** SwipeRow uncovers actions when the row is pulled aside. A row at rest draws nothing else. */
export function SwipeRow({ leading, trailing, enabled, children }: Props) {
  const { width: screen } = useWindowDimensions()
  const [uncovered, setUncovered] = useState(false)
  const x = useSharedValue(0)
  const start = useSharedValue(0)
  /** Far enough for the first action to run when the finger leaves. */
  const armed = useSharedValue(false)
  const left = trailing.length * -ACTION_WIDTH
  const right = leading.length * ACTION_WIDTH

  const settle = (to: number) => {
    'worklet'
    armed.set(false)
    x.set(
      withTiming(to, move, (finished) => {
        if (finished && to === 0) scheduleOnRN(setUncovered, false)
      })
    )
  }
  const close = () => settle(0)
  const begin = () => {
    if (openRow?.x !== x) closeSwipe()
    openRow = { x, close }
    setUncovered(true)
  }
  const runFirst = () => leading[0]?.run()

  const pan = usePanGesture({
    enabled: enabled && left < right,
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onActivate: () => {
      'worklet'
      start.set(x.get())
      scheduleOnRN(begin)
    },
    onUpdate: ({ translationX }) => {
      'worklet'
      const from = start.get()
      let to = from + translationX
      // An open row only closes: the other side comes with the next pull.
      if (from > 0) to = Math.max(0, to)
      if (from < 0) to = Math.min(0, to)
      if (to < left) to = left + (to - left) * RESISTANCE
      if (to > 0 && right === 0) to *= RESISTANCE
      x.set(to)
      const far = right > 0 && to > screen * FULL_SWIPE
      if (far === armed.get()) return
      armed.set(far)
      if (far) scheduleOnRN(haptics.light)
    },
    onDeactivate: ({ velocityX, canceled }) => {
      'worklet'
      if (armed.get() && !canceled) {
        settle(0)
        scheduleOnRN(runFirst)
        return
      }
      const from = start.get()
      const end = x.get() + velocityX * THROW
      if (from >= 0 && right > 0 && end > right / 2) settle(right)
      else if (from <= 0 && left < 0 && end < left / 2) settle(left)
      else settle(0)
    }
  })

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View collapsable={false}>
        {uncovered ? (
          <>
            <Actions side="leading" actions={leading} x={x} armed={armed} close={close} />
            <Actions side="trailing" actions={trailing} x={x} armed={armed} close={close} />
          </>
        ) : null}
        <Animated.View style={slide}>
          {children}
          {uncovered ? <Pressable style={StyleSheet.absoluteFill} onPress={close} /> : null}
        </Animated.View>
      </View>
    </GestureDetector>
  )
}

/** The actions of one side, which share what the row uncovers. */
function Actions({
  side,
  actions,
  x,
  armed,
  close
}: {
  side: 'leading' | 'trailing'
  actions: SwipeAction[]
  x: SharedValue<number>
  armed: SharedValue<boolean>
  close: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const area = useAnimatedStyle(() => ({
    width: Math.max(0, side === 'leading' ? x.get() : -x.get())
  }))
  // About to run, the first one takes the place of the others.
  const others = useAnimatedStyle(() => ({
    flexGrow: withTiming(armed.get() ? 0 : 1, { duration: 150 })
  }))
  return (
    <Animated.View style={[styles.area, styles[side], area]}>
      {actions.map(({ icon, label, tone, run }, index) => {
        const { fill, content } = TONES[tone]
        return (
          <Animated.View
            key={icon}
            style={[
              styles.action,
              { backgroundColor: colors[fill] },
              side === 'leading' && index > 0 && others
            ]}
          >
            <Pressable
              style={styles.button}
              onPress={() => {
                close()
                run()
              }}
            >
              <Icon name={icon} size={22} color={content} />
              <Text size="11" weight="medium" color={content} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          </Animated.View>
        )
      })}
    </Animated.View>
  )
}

const useStyles = createStyles(() => ({
  area: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row', overflow: 'hidden' },
  leading: { left: 0 },
  trailing: { right: 0 },
  action: { flexGrow: 1, flexBasis: 0, alignItems: 'center', overflow: 'hidden' },
  button: {
    flex: 1,
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1)
  }
}))
