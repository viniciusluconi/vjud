import { Fragment, useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardController } from 'react-native-keyboard-controller'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { t } from '@/i18n'
import { decorative } from '@/icons/decorative'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, easing, greyFill, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Glass } from '@/ui/Glass'
import { present, type OverlayProps } from '@/ui/overlay'
import { Text } from '@/ui/Text'
import { bubble } from './Bubble'
import type { Frame, Lifted } from './context'
import { setLifted } from './lifted'
import { QUICK_REACTIONS, type Capabilities } from './messageActions'

/** What was chosen: something to do, or one of the quick reactions. */
type Choice<A extends string> = { action: A | 'react' } | { emoji: string }

export interface MenuRow<A extends string> {
  action: A
  label: string
  icon: IconName
  disabled?: boolean
  destructive?: boolean
  /** A line sets it apart from the ones over it. */
  apart?: boolean
}

interface BubbleMenu<A extends string> {
  /** The bubble, which comes forward. */
  lifted: Lifted
  /** The bubble is at the right. */
  sent: boolean
  rows: MenuRow<A>[]
  /** Under the rows, why some of them cannot be used. */
  note?: string
  /** The quick reactions are over the bubble. */
  reacts: boolean
  /** The reaction it has, taken back when it is chosen again. */
  current?: string
  /** What leaves the person where they were: the keyboard comes back after it. */
  staying: A[]
}

/** showBubbleMenu opens the menu of a bubble over the thread, with the quick reactions. */
export async function showBubbleMenu<A extends string>(options: BubbleMenu<A>) {
  const typing = KeyboardController.isVisible()
  // The keyboard goes when the menu opens, and the thread comes down with it: only then the bubble is in its place.
  if (typing) await KeyboardController.dismiss()
  const frame = await options.lifted.measure()
  const choice = await present<Choice<A>>((overlay) => (
    <Menu {...overlay} {...options} frame={frame} />
  ))
  const stays =
    !choice || 'emoji' in choice || options.staying.some((action) => action === choice.action)
  if (typing && stays) KeyboardController.setFocusTo('current')
  return choice
}

type MessageAction = 'reply' | 'forward' | 'copy' | 'delete'

interface Options extends Pick<BubbleMenu<MessageAction>, 'lifted' | 'sent' | 'current'> {
  capabilities: Capabilities
}

/** showMessageMenu opens the menu of a message of a conversation. */
export function showMessageMenu({ capabilities, ...bubble }: Options) {
  const { replyAndReact, blocked, forward, copy, deleteNote } = capabilities
  const rows: (MenuRow<MessageAction> | false | undefined)[] = [
    replyAndReact !== 'hidden' && {
      action: 'reply',
      label: t('conversation.message.reply'),
      icon: 'reply-rounded',
      disabled: replyAndReact === 'off'
    },
    forward && {
      action: 'forward',
      label: t('conversation.message.forward'),
      icon: 'forward-rounded'
    },
    copy && {
      action: 'copy',
      label: t('globals.terms.copy'),
      icon: 'content-copy-outline-rounded'
    },
    deleteNote && {
      action: 'delete',
      label: t('conversation.deletePrivateNote'),
      icon: 'delete-outline-rounded',
      destructive: true,
      apart: true
    }
  ]
  return showBubbleMenu<MessageAction>({
    ...bubble,
    rows: rows.filter((row) => Boolean(row)) as MenuRow<MessageAction>[],
    note: blocked ? t(blocked) : undefined,
    reacts: replyAndReact === 'on',
    staying: ['copy']
  })
}

const WIDTH = 248
const RADIUS = 29
const BAR_HEIGHT = 55
const BAR_WIDTH = 300
/** Between the bubble and what is over and under it. */
const GAP = 7
const EDGE = 8

const OPEN = { duration: 320, dampingRatio: 0.8 }
const CLOSE_MS = 180
const FADE_MS = 90
const ease = Easing.bezier(...easing.out)

const veil = withAlpha(fixedColors.black, 0.2)

/**
 * placeMenu finds where everything goes: the bubble stays where it is when there is room for the reactions over it and
 * the menu under it, and moves only as much as it takes. One that is taller than the room is cut.
 */
export function placeMenu(
  { y, height }: Pick<Frame, 'y' | 'height'>,
  { top, bottom }: { top: number; bottom: number },
  menuHeight: number,
  barHeight: number
) {
  const over = barHeight && barHeight + GAP
  const under = GAP + menuHeight
  const shown = Math.min(height, bottom - top - over - under)
  const at = Math.min(Math.max(y, top + over), bottom - under - shown)
  return { bar: at - over, bubble: at, height: shown, menu: at + shown + GAP }
}

/** grownBy is how much larger a bubble gets as it comes forward: a wide one less, to stay on the screen. */
const grownBy = ({ width, height }: Frame) => Math.min(0.04, 10 / Math.max(width, height))

function Menu<A extends string>({
  visible,
  close,
  onClosed,
  frame,
  lifted,
  sent,
  rows,
  note,
  reacts,
  current
}: OverlayProps<Choice<A>> & BubbleMenu<A> & { frame: Frame }) {
  const styles = useStyles()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const { uuid, copy } = lifted
  const [menuHeight, setMenuHeight] = useState(0)
  // A long message that was opened whole is folded again in the copy.
  const [copyHeight, setCopyHeight] = useState(0)
  const [gone, setGone] = useState(false)
  const shown = useSharedValue(0)
  const drawn = useSharedValue(0)
  // For what runs on the iPhone's own thread, where what is drawn cannot go.
  const copied = copy !== null
  const ready = menuHeight > 0 && (!copied || copyHeight > 0)

  const leave = () => {
    setLifted(null)
    setGone(true)
  }
  useEffect(() => {
    if (!visible) {
      shown.set(
        withTiming(0, { duration: CLOSE_MS, easing: ease }, (finished) => {
          if (finished) runOnJS(leave)()
        })
      )
    } else if (ready) {
      shown.set(still ? 1 : withSpring(1, OPEN))
      // The bubble of the thread is under the copy until all of it is drawn.
      drawn.set(
        withTiming(1, { duration: FADE_MS }, (finished) => {
          if (finished && copied) runOnJS(setLifted)(uuid)
        })
      )
    }
    // `leave` only sets states, and the copy is the same all the time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, ready, still, shown, drawn])
  useEffect(() => () => setLifted(null), [])

  const bubbleHeight = copyHeight || frame.height
  const place = placeMenu(
    { y: frame.y, height: bubbleHeight },
    { top: insets.top + EDGE, bottom: height - Math.max(insets.bottom, EDGE) },
    menuHeight,
    reacts ? BAR_HEIGHT : 0
  )
  const cut = place.height < bubbleHeight
  // Where it starts from. What is cut, or is not as it was, stays in its place, at the part that was being read.
  const travel = cut || bubbleHeight !== frame.height ? 0 : place.bubble - frame.y
  const inside = cut
    ? Math.min(0, Math.max(frame.y - place.bubble, place.height - bubbleHeight))
    : 0
  const grown = grownBy(frame)

  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.get()) }))
  const lift = useAnimatedStyle(() => ({
    opacity: drawn.get(),
    transform: [
      { translateY: travel * (shown.get() - 1) },
      { scale: 1 + (cut ? 0 : grown * shown.get()) }
    ]
  }))
  // Glass does not fade: it grows from the bubble.
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: 0.1 + 0.9 * shown.get() }] }))

  const x = sent
    ? { right: Math.max(EDGE, width - frame.x - frame.width) }
    : { left: Math.max(EDGE, frame.x) }
  const from = (vertical: 'top' | 'bottom') => ({
    transformOrigin: `${vertical} ${sent ? 'right' : 'left'}`
  })
  // Out of sight until everything has its measure.
  const y = (place: number) => ({ top: ready ? place : height })

  const pick = (choice: Choice<A>) => {
    haptics.selection()
    close(choice)
  }
  return (
    <Modal
      visible={!gone}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => close()}
      onDismiss={onClosed}
    >
      <Animated.View style={[StyleSheet.absoluteFill, copied && styles.veil, fade]}>
        {copied ? null : (
          <Svg width={width} height={height}>
            <Path d={around(frame, width, height)} fillRule="evenodd" fill={veil} />
          </Svg>
        )}
      </Animated.View>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => close()}
        accessibilityRole="button"
        accessibilityLabel={t('globals.messages.close')}
      />
      {copied ? (
        <Animated.View
          {...decorative}
          pointerEvents="none"
          style={[
            styles.copy,
            {
              top: place.bubble,
              left: frame.x,
              width: frame.width,
              transformOrigin: sent ? 'right' : 'left'
            },
            cut && [styles.cut, { height: place.height }],
            lift
          ]}
        >
          <View
            onLayout={({ nativeEvent }) => setCopyHeight(Math.round(nativeEvent.layout.height))}
            style={[sent && styles.atRight, { transform: [{ translateY: inside }] }]}
          >
            {copy}
          </View>
        </Animated.View>
      ) : null}
      {reacts ? (
        <Animated.View style={[styles.place, x, y(place.bar), from('bottom'), grow]}>
          <Glass style={[styles.bar, { width: Math.min(BAR_WIDTH, width - 2 * EDGE) }]}>
            {QUICK_REACTIONS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => pick({ emoji: emoji === current ? '' : emoji })}
                accessibilityRole="button"
                accessibilityLabel={`${t('conversation.message.react')} ${emoji}`}
                accessibilityState={{ selected: emoji === current }}
                style={styles.reaction}
              >
                {({ pressed }) => (
                  <View style={[styles.mark, (pressed || emoji === current) && styles.pressed]}>
                    <Text allowFontScaling={false} style={styles.emoji}>
                      {emoji}
                    </Text>
                  </View>
                )}
              </Pressable>
            ))}
            <Pressable
              onPress={() => pick({ action: 'react' })}
              hitSlop={{ top: 12, bottom: 12, left: 6, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={t('conversation.reactions.more')}
              style={styles.more}
            >
              <Icon name="add-rounded" size={20} color="mutedForeground" />
            </Pressable>
          </Glass>
        </Animated.View>
      ) : null}
      <Animated.View
        style={[styles.place, x, y(place.menu), from('top'), grow]}
        onLayout={({ nativeEvent }) => setMenuHeight(nativeEvent.layout.height)}
      >
        <Glass testID="menu-da-mensagem" style={styles.menu}>
          {rows.map(({ action, label, icon, disabled, destructive, apart }) => (
            <Fragment key={action}>
              {apart ? <View style={styles.separator} /> : null}
              <Pressable
                onPress={() => pick({ action })}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <View style={[styles.entry, disabled && styles.disabled]}>
                  <Icon
                    name={icon}
                    size={22}
                    color={destructive ? 'destructive' : 'popoverForeground'}
                  />
                  <Text
                    size="base"
                    color={destructive ? 'destructive' : 'popoverForeground'}
                    style={styles.label}
                  >
                    {label}
                  </Text>
                </View>
              </Pressable>
            </Fragment>
          ))}
          {note ? (
            <>
              <View style={styles.separator} />
              <Text size="xs" color="mutedForeground" style={styles.blocked}>
                {note}
              </Text>
            </>
          ) : null}
        </Glass>
      </Animated.View>
    </Modal>
  )
}

/** around is the whole screen but the bubble, which is not dimmed. */
function around({ x, y, width, height }: Frame, screenWidth: number, screenHeight: number) {
  const r = Math.min(bubble.radius, height / 2)
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`
  return [
    `M0 0H${screenWidth}V${screenHeight}H0Z`,
    `M${x + r} ${y}H${x + width - r}${arc(r, r)}V${y + height - r}${arc(-r, r)}`,
    `H${x + r}${arc(-r, -r)}V${y + r}${arc(r, -r)}Z`
  ].join('')
}

const useStyles = createStyles((colors) => ({
  veil: { backgroundColor: veil },
  place: { position: 'absolute' },
  copy: { position: 'absolute' },
  cut: { overflow: 'hidden', borderRadius: bubble.radius },
  atRight: { alignItems: 'flex-end' },
  bar: { flexDirection: 'row', alignItems: 'center', height: BAR_HEIGHT, paddingLeft: 7 },
  reaction: { width: 41, height: BAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  mark: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20
  },
  emoji: { fontSize: 27, lineHeight: 34 },
  more: {
    width: 31,
    height: 31,
    marginLeft: 'auto',
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: greyFill(colors)
  },
  menu: { width: WIDTH, paddingVertical: space(2), borderRadius: RADIUS },
  row: {
    minHeight: 44,
    justifyContent: 'center',
    marginHorizontal: space(2),
    paddingHorizontal: 14,
    borderRadius: 22
  },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 },
  label: { flex: 1 },
  separator: {
    height: 0.5,
    marginVertical: space(1.5),
    marginHorizontal: 25,
    backgroundColor: withAlpha(colors.foreground, 0.2)
  },
  blocked: { paddingHorizontal: 25, paddingVertical: space(1) }
}))
