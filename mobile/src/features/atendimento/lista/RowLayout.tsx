import { use, type ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  type SharedValue
} from 'react-native-reanimated'

import { Icon, type IconName } from '@/icons/Icon'
import { avatarColor } from '@/lib/avatar'
import { MARGIN, createStyles, greyFill, space, useTheme } from '@/theme'
import { Mark } from '@/ui/controls'
import { Uncovered } from '@/ui/SwipeRow'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import { iconOf, textOver, useTagLooks } from '../tagLook'
import type { Sign } from './preview'

/** The size of the photo of a row. */
export const PHOTO = 56
/** How far the rows go aside to leave room for the circles, while conversations are selected. */
export const ASIDE = 44
/** How long the grey behind a row takes to leave, such as on coming back from its conversation. */
const FADE_MS = 250

interface Props {
  /** Without one, the text begins at the edge. */
  photo?: ReactNode
  name: ReactNode
  /** Right after the name, such as the badge of who is not a person. */
  mark?: ReactNode
  time?: string
  unread?: boolean
  /** What an e-mail is about, in a line of its own before the preview. */
  subject?: ReactNode
  /** Before the preview: how far a message got, or the kind of its file. */
  signs?: Sign[]
  preview: ReactNode
  /** Under the preview, each in a block of its colour: the tags. They take its second line. */
  labels?: string[]
  /** How many lines the preview has. With more than two in all, the row is taller. */
  lines?: number
  /** The small marks at the end, under the time. */
  marks?: ReactNode
  /** Grey from side to side: under the finger, open or chosen. */
  filled?: boolean
  /** How far the row is aside, and whether its circle is there and marked. */
  aside?: SharedValue<number>
  selecting?: boolean
  selected?: boolean
}

/** RowLayout is a row of the list as WhatsApp draws it: as tall as the others, whatever it has to say. */
export function RowLayout({
  photo,
  name,
  mark,
  time,
  unread,
  subject,
  signs,
  preview,
  labels,
  lines = subject || labels?.length ? 1 : 2,
  marks,
  filled,
  aside,
  selecting,
  selected = false
}: Props) {
  const styles = useStyles()
  const isCard = use(Uncovered)
  const { fontScale } = useWindowDimensions()
  const scale = Math.min(fontScale, MAX_FONT_SCALE)
  // The three lines of text grow with the phone's setting, and what is beside them stays in the middle.
  const grown = (scale - 1) * 31
  const moved = useAnimatedStyle(() => ({ marginLeft: aside?.get() ?? 0 }))
  return (
    <View>
      {filled ? <Animated.View exiting={FadeOut.duration(FADE_MS)} style={styles.filled} /> : null}
      {selecting ? (
        <Animated.View
          entering={FadeIn.duration(FADE_MS)}
          exiting={FadeOut.duration(FADE_MS)}
          style={[styles.circle, { top: 23 + grown }]}
          pointerEvents="none"
        >
          <Mark checked={selected} />
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.row, moved]}>
        {photo ? <View style={[styles.photo, { marginTop: 6 + grown }]}>{photo}</View> : null}
        <View style={styles.text}>
          <View style={styles.first}>
            <View style={styles.name}>
              <Text size="base" weight="semibold" numberOfLines={1} style={styles.shrink}>
                {name}
              </Text>
              {mark}
            </View>
            {time ? (
              <Text tabular color={unread ? 'primaryText' : 'mutedForeground'}>
                {time}
              </Text>
            ) : null}
          </View>
          <View style={[styles.second, { minHeight: 40 * scale }]}>
            <View style={styles.preview}>
              {subject && !labels?.length ? (
                <Text weight="medium" color="mutedForeground" numberOfLines={1}>
                  {subject}
                </Text>
              ) : null}
              <Text color="mutedForeground" numberOfLines={lines}>
                {signs?.map(({ icon, color = 'mutedForeground' }) => (
                  <View key={icon} style={[styles.sign, icon === TWICE && styles.twice]}>
                    <Icon name={icon} size={SIGN_SIZES[icon] ?? 16} color={color} />
                  </View>
                ))}
                {subject && labels?.length ? (
                  <Text weight="medium" color="mutedForeground">
                    {subject} ·{' '}
                  </Text>
                ) : null}
                {preview}
              </Text>
              {labels?.length ? <Labels names={labels} /> : null}
            </View>
            <View style={[styles.marks, { marginTop: 2 + scale, minHeight: 18 * scale }]}>
              {marks}
            </View>
          </View>
          <View style={[styles.line, isCard && styles.hidden]} />
        </View>
      </Animated.View>
    </View>
  )
}

/** How many labels are written before how many more there are. */
const SHOWN = 2

/**
 * Labels are the tags of a conversation, as WhatsApp's own: small blocks with the colour and the icon chosen for each. One
 * without a colour takes one from its name, always the same.
 */
function Labels({ names }: { names: string[] }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const looks = useTagLooks()
  const more = names.length - SHOWN
  return (
    <View style={styles.labels}>
      {names.slice(0, SHOWN).map((name) => {
        const { color, icon } = looks?.get(name) ?? {}
        const text = color ? textOver(color, [colors.card, colors.foreground]) : colors.card
        return (
          <View
            key={name}
            style={[styles.label, { backgroundColor: color || colors[avatarColor(name).content] }]}
          >
            {icon ? <Icon name={iconOf(icon)} size={11} tint={text} /> : null}
            <Text
              size="11"
              weight="semibold"
              uppercase
              numberOfLines={1}
              style={[styles.shrink, { color: text }]}
            >
              {name}
            </Text>
          </View>
        )
      })}
      {more > 0 ? (
        <Text size="11" weight="semibold" color="mutedForeground">
          +{more}
        </Text>
      ) : null}
    </View>
  )
}

/** The only sign wider than the others. */
const TWICE = 'tick-twice-rounded'
/** The ticks are as large as each other, though one alone takes less room. */
const SIGN_SIZES: Partial<Record<IconName, number>> = {
  [TWICE]: 18,
  'tick-sent-rounded': 13.5,
  'tick-wait-rounded': 13.5
}

const useStyles = createStyles((colors) => ({
  filled: { ...StyleSheet.absoluteFill, backgroundColor: greyFill(colors) },
  circle: { position: 'absolute', left: MARGIN },
  row: { flexDirection: 'row', paddingLeft: MARGIN },
  photo: { width: PHOTO, marginRight: space(3) },
  text: { flex: 1, minWidth: 0, paddingTop: 3 },
  first: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space(2),
    paddingRight: MARGIN
  },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(1) },
  shrink: { flexShrink: 1 },
  second: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(4),
    paddingRight: MARGIN,
    marginBottom: 3
  },
  preview: { flex: 1, minWidth: 0 },
  labels: { flexDirection: 'row', alignItems: 'center', gap: space(1), paddingTop: 2 },
  label: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 16,
    paddingHorizontal: 5,
    borderRadius: 4,
    borderCurve: 'continuous'
  },
  // It stands on the line of the text; the gap after it is part of it.
  sign: { width: 20, height: 13, justifyContent: 'center' },
  twice: { width: 22 },
  marks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(1.5),
    minWidth: 18
  },
  line: { height: 0.5, marginRight: MARGIN, backgroundColor: colors.border },
  hidden: { opacity: 0 }
}))
