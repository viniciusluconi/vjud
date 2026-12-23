import { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { KeyboardController } from 'react-native-keyboard-controller'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { bubble, createStyles, easing, space, withAlpha } from '@/theme'
import { fixedColors, veil } from '@/theme/effects'
import { present, type OverlayProps } from '@/ui/overlay'
import { Text } from '@/ui/Text'
import type { Frame } from './context'
import { QUICK_REACTIONS, type Capabilities } from './messageActions'

type MessageAction = 'reply' | 'copy' | 'react' | 'forward' | 'delete'

/** What was chosen: something to do, or one of the quick reactions. */
type Choice = { action: MessageAction } | { emoji: string }

interface Options {
  /** Where the bubble is: it stays in view, and the menu goes beside it. */
  measure: () => Promise<Frame>
  /** The bubble is at the right. */
  sent: boolean
  capabilities: Capabilities
  /** The office's reaction, taken back when it is chosen again. */
  current?: string
}

/** showMessageMenu opens the menu of a message over the thread, with the quick reactions. */
export async function showMessageMenu({ measure, ...options }: Options) {
  const typing = KeyboardController.isVisible()
  // The keyboard goes when the menu opens, and the thread comes down with it: only then the bubble is in its place.
  if (typing) await KeyboardController.dismiss()
  const frame = await measure()
  const choice = await present<Choice>((overlay) => (
    <MessageMenu {...overlay} {...options} frame={frame} />
  ))
  const staysHere = !choice || 'emoji' in choice || choice.action === 'copy'
  if (typing && staysHere) KeyboardController.setFocusTo('current')
  return choice
}

const WIDTH = 217
const EDGE = 12
const GAP = 8
const BAR_HEIGHT = 50
// Between the reactions there is room for each to take 44 points of the finger.
const BAR_WIDTH = 314
const REACTION_SLOP = { top: 5, bottom: 5, left: 2, right: 2 }
const OPEN_MS = 200
const CLOSE_MS = 100
const ease = Easing.bezier(...easing.out)

/** placeMenu puts the menu under the bubble when it fits there, else over it, and always inside the screen. */
export function placeMenu(
  frame: Pick<Frame, 'y' | 'height'>,
  { top, bottom }: { top: number; bottom: number },
  menuHeight: number,
  barHeight: number
) {
  const bar = barHeight ? barHeight + GAP : 0
  const under = frame.y + frame.height + GAP
  if (under + menuHeight <= bottom) {
    return { menu: Math.max(under, top + bar), bar: Math.max(frame.y - bar, top) }
  }
  const over = frame.y - GAP - menuHeight
  // Neither fits when the bubble takes almost the whole screen: the menu goes over its end.
  const menu = over - bar >= top ? over : Math.max(bottom - menuHeight, top + bar)
  return { menu, bar: menu - bar }
}

function MessageMenu({
  visible,
  close,
  onClosed,
  frame,
  sent,
  capabilities,
  current
}: OverlayProps<Choice> & Omit<Options, 'measure'> & { frame: Frame }) {
  const styles = useStyles()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const [menuHeight, setMenuHeight] = useState(0)
  const [gone, setGone] = useState(false)
  const shown = useSharedValue(0)
  const reacts = capabilities.replyAndReact === 'on'

  useEffect(() => {
    if (!menuHeight && visible) return
    const duration = visible ? OPEN_MS : CLOSE_MS
    shown.set(
      withTiming(visible ? 1 : 0, { duration, easing: ease }, (finished) => {
        if (finished && !visible) runOnJS(setGone)(true)
      })
    )
  }, [visible, menuHeight, shown])

  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }))
  const grow = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: still ? [] : [{ scale: 0.95 + 0.05 * shown.get() }]
  }))

  const place = placeMenu(
    frame,
    { top: insets.top + GAP, bottom: height - insets.bottom - GAP },
    menuHeight,
    reacts ? BAR_HEIGHT : 0
  )
  const side = sent
    ? { right: Math.max(EDGE, width - frame.x - frame.width), transformOrigin: 'right' as const }
    : { left: Math.max(EDGE, frame.x), transformOrigin: 'left' as const }

  const pick = (choice: Choice) => {
    haptics.selection()
    close(choice)
  }
  const row = (
    action: MessageAction,
    label: string,
    icon: IconName,
    { disabled, destructive }: { disabled?: boolean; destructive?: boolean } = {}
  ) => (
    <Pressable
      onPress={() => pick({ action })}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Icon name={icon} size={18} color={destructive ? 'destructive' : 'popoverForeground'} />
      <Text color={destructive ? 'destructive' : 'popoverForeground'} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  )
  const { replyAndReact, blocked, copy, forward, deleteNote } = capabilities
  const off = { disabled: replyAndReact === 'off' }

  return (
    <Modal
      visible={!gone}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => close()}
      onDismiss={onClosed}
    >
      <Animated.View style={[StyleSheet.absoluteFill, fade]}>
        <Svg width={width} height={height}>
          <Path d={around(frame, sent, width, height)} fillRule="evenodd" fill={veil} />
        </Svg>
      </Animated.View>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => close()}
        accessibilityRole="button"
        accessibilityLabel={t('globals.messages.close')}
      />
      {reacts ? (
        <Animated.View
          style={[
            styles.bar,
            side,
            { top: place.bar, width: Math.min(BAR_WIDTH, width - 2 * EDGE) },
            grow
          ]}
        >
          {QUICK_REACTIONS.map((emoji) => (
            <Pressable
              key={emoji}
              onPress={() => pick({ emoji: emoji === current ? '' : emoji })}
              hitSlop={REACTION_SLOP}
              accessibilityRole="button"
              accessibilityLabel={`${t('conversation.message.react')} ${emoji}`}
              accessibilityState={{ selected: emoji === current }}
              style={({ pressed }) => [
                styles.reaction,
                emoji === current && styles.reactionOn,
                pressed && styles.pressed
              ]}
            >
              <Text allowFontScaling={false} style={styles.emoji}>
                {emoji}
              </Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => pick({ action: 'react' })}
            hitSlop={REACTION_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('conversation.reactions.more')}
            style={[styles.reaction, styles.more]}
          >
            <Icon name="add-rounded" size={20} color="mutedForeground" />
          </Pressable>
        </Animated.View>
      ) : null}
      <Animated.View
        testID="menu-da-mensagem"
        style={[styles.menu, side, { top: place.menu }, grow]}
        onLayout={({ nativeEvent }) => setMenuHeight(nativeEvent.layout.height)}
      >
        {replyAndReact === 'hidden'
          ? null
          : row('reply', t('conversation.message.reply'), 'reply-rounded', off)}
        {copy ? row('copy', t('globals.terms.copy'), 'content-copy-outline-rounded') : null}
        {replyAndReact === 'hidden'
          ? null
          : row('react', t('conversation.message.react'), 'add-reaction-outline-rounded', off)}
        {forward ? row('forward', t('conversation.message.forward'), 'forward-rounded') : null}
        {deleteNote ? (
          <>
            <View style={styles.separator} />
            {row('delete', t('conversation.deletePrivateNote'), 'delete-outline-rounded', {
              destructive: true
            })}
          </>
        ) : null}
        {blocked ? (
          <View style={styles.blocked}>
            <Text size="xs" color="mutedForeground">
              {t(blocked)}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Modal>
  )
}

/** around is the whole screen but the bubble and its tail, which are not dimmed. */
function around(frame: Frame, sent: boolean, screenWidth: number, screenHeight: number) {
  const { x, y, width, height, tail } = frame
  const r = Math.min(bubble.radius, height / 2)
  const right = x + width
  const point = bubble.tailWidth - 1
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`
  return [
    `M0 0H${screenWidth}V${screenHeight}H0Z`,
    `M${tail && !sent ? x - point : x + r} ${y}`,
    tail && sent
      ? `H${right + point}L${right} ${y + bubble.tailHeight}`
      : `H${right - r}${arc(r, r)}`,
    `V${y + height - r}${arc(-r, r)}H${x + r}${arc(-r, -r)}`,
    tail && !sent ? `V${y + bubble.tailHeight}Z` : `V${y + r}${arc(r, -r)}Z`
  ].join('')
}

const useStyles = createStyles((colors, { scheme }) => {
  const border = withAlpha(scheme === 'dark' ? fixedColors.white : fixedColors.black, 0.1)
  const shadow = '0 12px 16px -4px rgba(10, 10, 10, 0.1), 0 4px 6px -2px rgba(10, 10, 10, 0.05)'
  return {
    bar: {
      position: 'absolute',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: BAR_HEIGHT,
      padding: space(1),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: border,
      backgroundColor: colors.popover,
      boxShadow: shadow
    },
    reaction: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20
    },
    reactionOn: { backgroundColor: colors.chatSelected },
    more: { backgroundColor: colors.chatHover },
    emoji: { fontSize: 25, lineHeight: 32 },
    menu: {
      position: 'absolute',
      width: WIDTH,
      gap: space(0.5),
      padding: space(1.5),
      borderRadius: 16,
      borderCurve: 'continuous',
      borderWidth: 1,
      borderColor: border,
      backgroundColor: colors.popover,
      boxShadow: shadow
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(3),
      minHeight: 44,
      paddingHorizontal: space(2.5),
      borderRadius: 12,
      borderCurve: 'continuous'
    },
    pressed: { backgroundColor: colors.chatHover },
    disabled: { opacity: 0.5 },
    label: { flex: 1 },
    separator: { height: 1, marginHorizontal: space(2), backgroundColor: colors.border },
    blocked: {
      paddingHorizontal: space(2.5),
      paddingTop: space(2),
      paddingBottom: space(1.5),
      borderTopWidth: 1,
      borderTopColor: colors.border
    }
  }
})
