import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { createStyles, space, useTheme, withAlpha, type ColorName } from '@/theme'
import { fixedColors, shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'

/** Received, sent to the contact, or a note only the office sees. */
export type BubbleTone = 'in' | 'out' | 'private'

export const BUBBLE_COLORS: Record<BubbleTone, ColorName> = {
  in: 'chatBubbleIn',
  out: 'chatBubbleOut',
  private: 'private'
}

/** The measures of WhatsApp's bubble on the iPhone. */
export const bubble = {
  radius: 18,
  paddingHorizontal: 12,
  paddingVertical: 7,
  /** Between the edge of a bubble and a card in it, whose corners follow the bubble's. */
  inset: 4,
  cardRadius: 14
} as const

/** columnWidth is how wide the widest bubble is. */
export const columnWidth = (screen: number) => screen - 100

/** The spaces between bubbles: of the same person, and of another. */
export const GAPS = { same: 4, other: 13 } as const

// The hook of the last bubble of a run, from the lower corner on: right and up are out of the bubble. It begins with the
// corner itself, which it straightens, and its other side ends inside the bubble.
const HOOK = 'M0 -18V-12C0 -7.2 2.6 -3.7 4.8 -1Q5.4 -0.2 4.5 0C0.4 -0.1 -4.6 -0.9 -8.3 -2.8'
const SHAPE = `${HOOK}L-12 -6V-18Z`
/** The place of the hook, and all of it that the hook leaves. */
export const TAIL = { width: 18, height: 18, outside: 6 } as const
/** The same place for a drawing. */
export const TAIL_BOX = '-12 -18 18 18'
export const AROUND_HOOK = `M-12 -18H6V0H-12Z${SHAPE}`

/** Tail is drawn for a sent bubble, and turned for a received one. The shadow under it is the bubble's. */
function Tail({ tone }: { tone: BubbleTone }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Svg
      width={TAIL.width}
      height={TAIL.height + 1}
      viewBox="-12 -18 18 19"
      style={[styles.tail, tone === 'in' ? styles.tailIn : styles.tailOut]}
      pointerEvents="none"
    >
      <Path
        d={`${HOOK}V-18Z`}
        transform="translate(0 1)"
        fill={withAlpha(fixedColors.black, 0.13)}
      />
      <Path d={SHAPE} fill={colors[BUBBLE_COLORS[tone]]} />
    </Svg>
  )
}

interface Props {
  tone: BubbleTone
  /** The last bubble of a run has a tail at its lower corner. */
  tail?: boolean
  /** `media` holds pictures and documents, which go to its edges; `bare` has no bubble, as a sticker. */
  layout?: 'text' | 'media' | 'bare'
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Bubble is WhatsApp's message bubble, in the app's colours. */
export function Bubble({ tone, tail, layout = 'text', children, style }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  if (layout === 'bare') return <View style={style}>{children}</View>
  return (
    <View style={[styles.frame, style]}>
      <View
        style={[
          styles.bubble,
          layout === 'media' ? styles.media : styles.text,
          { backgroundColor: colors[BUBBLE_COLORS[tone]] }
        ]}
      >
        {children}
      </View>
      {tail ? <Tail tone={tone} /> : null}
    </View>
  )
}

/** Chip is a notice in the middle of the conversation: something that happened to it. */
export function Chip({ children }: { children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.center}>
      <View style={styles.chip}>{children}</View>
    </View>
  )
}

/** Notice is a chip that only says something, such as what a conversation is for. */
export const Notice = ({ text }: { text: string }) => (
  <Chip>
    <Text size="xs" align="center">
      {text}
    </Text>
  </Chip>
)

/** DayChip names a day over its first message. `round` is the line over what was not read, from side to side. */
export function DayChip({ label, round }: { label: string; round?: boolean }) {
  const styles = useStyles()
  return (
    <View style={[styles.center, round && styles.band]}>
      <View style={[styles.day, round && styles.round]}>
        <Text size="xs" weight="semibold" align="center">
          {label}
        </Text>
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  frame: { maxWidth: '100%' },
  bubble: { maxWidth: '100%', borderRadius: bubble.radius, boxShadow: shadows.bubble },
  text: { paddingHorizontal: bubble.paddingHorizontal, paddingVertical: bubble.paddingVertical },
  media: { overflow: 'hidden' },
  tail: { position: 'absolute', bottom: -1 },
  tailIn: { left: -TAIL.outside, transform: [{ scaleX: -1 }] },
  tailOut: { right: -TAIL.outside },
  center: { alignItems: 'center' },
  chip: {
    maxWidth: 300,
    paddingHorizontal: 14,
    paddingVertical: space(2.5),
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.bubble
  },
  day: {
    minWidth: 93,
    maxWidth: '100%',
    paddingHorizontal: space(3),
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.bubble
  },
  // The conversation leaves 16 at each side.
  band: {
    marginHorizontal: -space(4),
    paddingVertical: space(1.5),
    backgroundColor: withAlpha(colors.chatBubbleIn, 0.5)
  },
  round: { paddingVertical: 2, borderRadius: 999 }
}))
