import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Spinner } from './Spinner'
import { Text } from './Text'

interface CardProps {
  title?: string
  count?: number
  /** Buttons at the end of the title's line. */
  actions?: ReactNode
  children?: ReactNode
  /** The content reaches the edges, as a table or a list. */
  flush?: boolean
  style?: StyleProp<ViewStyle>
}

/** Card is a bordered box, with an optional title. */
export function Card({ title, count, actions, children, flush, style }: CardProps) {
  const styles = useStyles()
  return (
    <View style={[styles.card, style]}>
      {title ? (
        <View style={styles.header}>
          <View style={styles.title}>
            <Text size="base" weight="semibold" accessibilityRole="header" style={styles.shrink}>
              {title}
            </Text>
            {count === undefined ? null : (
              <Text color="mutedForeground" tabular>
                {count}
              </Text>
            )}
          </View>
          {actions}
        </View>
      ) : null}
      {children === undefined ? null : (
        <View
          style={[
            !flush && styles.body,
            title && flush && styles.flush,
            !title && !flush && styles.bodyAlone
          ]}
        >
          {children}
        </View>
      )}
    </View>
  )
}

/** FoldingCard opens and closes at its title. */
export function FoldingCard({
  title,
  count,
  children,
  initiallyOpen = false
}: {
  title: string
  count?: number
  children: ReactNode
  initiallyOpen?: boolean
}) {
  const styles = useStyles()
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        style={styles.fold}
      >
        <View style={styles.title}>
          <Text size="base" weight="semibold" style={styles.shrink}>
            {title}
          </Text>
          {count === undefined ? null : (
            <Text color="mutedForeground" tabular>
              {count}
            </Text>
          )}
        </View>
        <Icon
          name={open ? 'expand-less-rounded' : 'expand-more-rounded'}
          size={20}
          color="mutedForeground"
        />
      </Pressable>
      {open ? <View style={[styles.body, styles.folded]}>{children}</View> : null}
    </View>
  )
}

/** Separator is a thin line. `soft` is the lighter one, between the entries of a card. */
export function Separator({
  inset = 0,
  soft,
  style
}: {
  inset?: number
  soft?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return (
    <View
      style={[styles.separator, soft && styles.separatorSoft, { marginHorizontal: inset }, style]}
    />
  )
}

/** Skeleton holds the place of what is still loading. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const styles = useStyles()
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.set(withRepeat(withTiming(0.5, { duration: 1000 }), -1, true))
    return () => cancelAnimation(pulse)
  }, [pulse])
  const animated = useAnimatedStyle(() => ({ opacity: pulse.get() }))
  return <Animated.View style={[styles.skeleton, style, animated]} />
}

/** SkeletonList is a stack of blocks where a list will be. */
export function SkeletonList({
  rows,
  height,
  label
}: {
  rows: number
  height: number
  label?: string
}) {
  const styles = useStyles()
  return (
    <View
      style={styles.skeletons}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? t('globals.terms.loading')}
    >
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} style={{ height, borderRadius: radius.lg }} />
      ))}
    </View>
  )
}

export type NoteTone = 'info' | 'progress' | 'warning' | 'error'

const NOTE_LOOK = {
  info: { icon: 'info-outline-rounded', color: 'mutedForeground' },
  warning: { icon: 'warning-outline-rounded', color: 'warning600' },
  error: { icon: 'error-outline-rounded', color: 'destructive' }
} as const

/** NoteBox is a notice inside a page: what to know, what to check or what went wrong. */
export function NoteBox({
  tone = 'info',
  children,
  style
}: {
  tone?: NoteTone
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return (
    <View
      style={[
        styles.note,
        tone === 'warning' && styles.noteWarning,
        tone === 'error' && styles.noteError,
        style
      ]}
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
    >
      <View style={styles.noteIcon}>
        {tone === 'progress' ? (
          <Spinner size={16} />
        ) : (
          <Icon name={NOTE_LOOK[tone].icon} size={16} color={NOTE_LOOK[tone].color} />
        )}
      </View>
      <View style={styles.noteBody}>
        {typeof children === 'string' ? <Text relaxed>{children}</Text> : children}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    columnGap: space(3),
    rowGap: space(1),
    minHeight: 48,
    paddingHorizontal: space(4),
    paddingTop: space(3)
  },
  title: { flexDirection: 'row', alignItems: 'baseline', gap: space(2), flexShrink: 1 },
  shrink: { flexShrink: 1 },
  body: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(4) },
  bodyAlone: { paddingTop: space(4) },
  folded: { paddingTop: 0 },
  flush: { paddingTop: space(2) },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2),
    minHeight: 48,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  separator: { height: 1, backgroundColor: colors.border },
  separatorSoft: { backgroundColor: withAlpha(colors.border, 0.6) },
  skeleton: { backgroundColor: withAlpha(colors.primary, 0.1), borderRadius: radius.md },
  skeletons: { gap: space(3) },
  note: {
    flexDirection: 'row',
    gap: space(2.5),
    paddingHorizontal: space(3.5),
    paddingVertical: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.muted
  },
  noteWarning: {
    borderColor: withAlpha(colors.warning, 0.4),
    backgroundColor: withAlpha(colors.warning, 0.1)
  },
  noteError: {
    borderColor: withAlpha(colors.destructive, 0.4),
    backgroundColor: withAlpha(colors.destructive, 0.1)
  },
  noteIcon: { marginTop: 3 },
  noteBody: { flex: 1, gap: space(2), alignItems: 'flex-start' }
}))
