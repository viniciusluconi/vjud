import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { bubble, createStyles, space, useTheme, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'

/** Received, sent to the contact, or a note only the office sees. */
export type BubbleTone = 'in' | 'out' | 'private'

export const BUBBLE_COLORS: Record<BubbleTone, ColorName> = {
  in: 'chatBubbleIn',
  out: 'chatBubbleOut',
  private: 'private'
}

interface Props {
  tone: BubbleTone
  /** The first bubble of a run has a tail at its top corner. */
  tail?: boolean
  /** `media` holds a picture or a document almost to its edges; `bare` has no bubble, as a sticker. */
  layout?: 'text' | 'media' | 'bare'
  failed?: boolean
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Bubble is WhatsApp's message bubble, in the web's colours. */
export function Bubble({ tone, tail, layout = 'text', failed, children, style }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const color = colors[BUBBLE_COLORS[tone]]
  const received = tone === 'in'
  if (layout === 'bare') return <View style={style}>{children}</View>
  return (
    <View style={[styles.frame, style]}>
      {tail ? (
        <Svg
          width={bubble.tailWidth}
          height={bubble.tailHeight}
          style={[styles.tail, received ? styles.tailIn : styles.tailOut]}
        >
          <Path d={received ? 'M0 0H8V13Z' : 'M0 0H8L0 13Z'} fill={color} />
        </Svg>
      ) : null}
      <View
        style={[
          styles.bubble,
          layout === 'media' && styles.media,
          { backgroundColor: color },
          tail && (received ? styles.squareIn : styles.squareOut),
          failed && styles.failed
        ]}
      >
        {children}
      </View>
    </View>
  )
}

/** Chip is a notice centred over the wallpaper: a day, or something that happened. */
export function Chip({ children, round }: { children: ReactNode; round?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.center}>
      <View style={[styles.chip, round && styles.round]}>{children}</View>
    </View>
  )
}

/** DayChip names a day over its first message. */
export const DayChip = ({ label, round }: { label: string; round?: boolean }) => (
  <Chip round={round}>
    <Text size="xs" weight="medium" color="mutedForeground" align="center">
      {label}
    </Text>
  </Chip>
)

const useStyles = createStyles((colors) => ({
  frame: { maxWidth: '100%' },
  bubble: {
    maxWidth: '100%',
    paddingHorizontal: bubble.paddingHorizontal,
    paddingVertical: bubble.paddingVertical,
    borderRadius: bubble.radius,
    boxShadow: shadows.bubble
  },
  media: { paddingHorizontal: bubble.mediaPadding, paddingVertical: bubble.mediaPadding },
  squareIn: { borderTopLeftRadius: 0 },
  squareOut: { borderTopRightRadius: 0 },
  failed: { outlineWidth: 1, outlineStyle: 'solid', outlineColor: colors.destructive },
  tail: { position: 'absolute', top: 0 },
  tailIn: { left: 1 - bubble.tailWidth },
  tailOut: { right: 1 - bubble.tailWidth },
  center: { alignItems: 'center' },
  chip: {
    maxWidth: '100%',
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: bubble.radius,
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.bubble
  },
  round: { borderRadius: 999 }
}))
