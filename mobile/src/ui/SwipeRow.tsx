import { createContext, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, easing, greyFill, space, useTheme, type ColorName } from '@/theme'
import { touched } from './anchor'
import { BLOCK_RADIUS } from './Card'
import { Text } from './Text'

export interface SwipeAction {
  icon: IconName
  /** One word, under the icon. */
  label: string
  tone: 'primary' | 'plain' | 'destructive'
  run: () => void
}

interface Props {
  /**
   * Shown when the row goes to the right, from the edge of the screen inwards. Pulled across the screen, the row runs
   * the first by itself.
   */
  leading: SwipeAction[]
  /** Shown when the row goes to the left, also from the edge inwards. None runs without a touch. */
  trailing: SwipeAction[]
  enabled: boolean
  children: ReactNode
}

// What iOS draws: each action is a capsule of its own, apart from the row and from the edge of the screen.
const WIDTH = 60
const GAP = 10
const PITCH = WIDTH + GAP
/** A lower row has no room for the word. */
const WITH_WORD = 74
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

/** How far the row goes to show so many actions. */
const roomFor = (count: number) => (count ? GAP + count * PITCH : 0)

/** Whether the row is pulled aside. It is a card then, without the line that splits it from the next one. */
export const Uncovered = createContext(false)

// As in iOS, opening a row closes the one that was open.
let openRow: { x: SharedValue<number>; close: () => void } | null = null

/** closeSwipe takes back the row that is open, such as when the list scrolls. */
export function closeSwipe() {
  openRow?.close()
  openRow = null
}

/** SwipeRow uncovers actions when the row is pulled aside. A row at rest draws nothing else. */
export function SwipeRow({ leading, trailing, enabled, children }: Props) {
  const styles = useStyles()
  const { width: screen } = useWindowDimensions()
  const [uncovered, setUncovered] = useState(false)
  const x = useSharedValue(0)
  const start = useSharedValue(0)
  /** Far enough for the first action to run when the finger leaves. */
  const armed = useSharedValue(false)
  const left = -roomFor(trailing.length)
  const right = roomFor(leading.length)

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
  const card = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(x.get()), [0, GAP * 2], [0, 1], 'clamp')
  }))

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
          {uncovered ? <Animated.View style={[styles.card, card]} /> : null}
          <Uncovered value={uncovered}>{children}</Uncovered>
          {uncovered ? <Pressable style={StyleSheet.absoluteFill} onPress={close} /> : null}
        </Animated.View>
      </View>
    </GestureDetector>
  )
}

interface SideProps {
  side: 'leading' | 'trailing'
  x: SharedValue<number>
  armed: SharedValue<boolean>
  close: () => void
}

/** The actions of one side, in the middle of the height of the row. */
function Actions({ actions, ...props }: SideProps & { actions: SwipeAction[] }) {
  const [height, setHeight] = useState(WITH_WORD)
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      {actions.map((action, place) => (
        <Action
          key={action.icon}
          {...props}
          action={action}
          place={place}
          count={actions.length}
          withWord={height >= WITH_WORD}
        />
      ))}
    </View>
  )
}

/** Action grows as the row leaves its place. Past the last one, the first takes the room that is left. */
function Action({
  side,
  x,
  armed,
  close,
  action: { icon, label, tone, run },
  place,
  count,
  withWord
}: SideProps & { action: SwipeAction; place: number; count: number; withWord: boolean }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { fill, content } = TONES[tone]
  const room = roomFor(count)
  const full = useDerivedValue(() => withTiming(armed.get() ? 1 : 0, { duration: 180 }))
  const shape = useAnimatedStyle(() => {
    const pulled = side === 'leading' ? x.get() : -x.get()
    const beyond = Math.max(0, pulled - room)
    const begins = place * PITCH
    // As large as the room between the edge and the row, which it does not touch.
    const grown = interpolate(pulled - begins, [2 * GAP, 2 * GAP + WIDTH], [0, 1], 'clamp')
    // About to run, the first one takes the place of the others.
    const isFirst = place === 0
    const from = (isFirst ? 0 : begins + beyond) - ((1 - grown) * WIDTH) / 2
    return {
      width: WIDTH + (isFirst ? beyond + full.get() * (count - 1) * PITCH : 0),
      opacity: isFirst ? grown : grown * (1 - full.get()),
      transform: [{ translateX: side === 'leading' ? from : -from }, { scale: grown }]
    }
  })
  return (
    <Animated.View style={[styles.action, styles[side], shape]}>
      <Pressable
        style={styles.button}
        hitSlop={GAP / 2}
        onPress={(event) => {
          touched(event)
          close()
          run()
        }}
      >
        <View style={[styles.capsule, { backgroundColor: colors[fill] }]}>
          <Icon name={icon} size={24} color={content} />
        </View>
        {withWord ? (
          <View style={styles.word}>
            <Text
              size="xs"
              color="mutedForeground"
              align="center"
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
            >
              {label}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    ...StyleSheet.absoluteFill,
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  action: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  leading: { left: GAP },
  trailing: { right: GAP },
  button: { gap: space(1) },
  capsule: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999
  },
  // The word may be a little wider than the capsule.
  word: { alignSelf: 'center', width: WIDTH + 2 * GAP }
}))
