import { use, useState, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, greyFill, radius, space } from '@/theme'
import { useAnnounce } from './announce'
import { OnBlock, OnGlass } from './Glass'
import { Spinner } from './Spinner'
import { Text } from './Text'
import { usePulse } from './usePulse'

/** The corners of the iPhone's blocks. */
export const BLOCK_RADIUS = 26

interface CardProps {
  title?: string
  /** Buttons at the end of the title's line. */
  actions?: ReactNode
  children?: ReactNode
  /** The content reaches the edges, as a table or a list. */
  flush?: boolean
  style?: StyleProp<ViewStyle>
}

/** Card is a block over the page, with an optional title. */
export function Card({ title, actions, children, flush, style }: CardProps) {
  const styles = useStyles()
  return (
    <OnBlock value>
      <View style={[styles.card, style]}>
        {title ? (
          <View style={styles.header}>
            <Text size="base" weight="semibold" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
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
    </OnBlock>
  )
}

/** FoldingCard opens and closes at its title. */
export function FoldingCard({
  title,
  children,
  initiallyOpen = false
}: {
  title: string
  children: ReactNode
  initiallyOpen?: boolean
}) {
  const styles = useStyles()
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <OnBlock value>
      <View style={styles.card}>
        <Pressable
          onPress={() => setOpen(!open)}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: open }}
          style={styles.fold}
        >
          <Text size="base" weight="semibold" style={styles.title}>
            {title}
          </Text>
          <Icon
            name={open ? 'expand-less-rounded' : 'expand-more-rounded'}
            size={20}
            color="mutedForeground"
          />
        </Pressable>
        {open ? <View style={[styles.body, styles.folded]}>{children}</View> : null}
      </View>
    </OnBlock>
  )
}

/** Separator is a thin line. */
export function Separator({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles()
  return <View style={[styles.separator, { marginHorizontal: inset }, style]} />
}

/** Skeleton holds the place of what is still loading. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const styles = useStyles()
  return <Animated.View style={[styles.skeleton, style, usePulse()]} />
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
        <Skeleton key={index} style={{ height, borderRadius: BLOCK_RADIUS }} />
      ))}
    </View>
  )
}

export type NoteTone = 'info' | 'progress' | 'warning' | 'error'

const NOTE_LOOK = {
  info: { icon: 'info-outline-rounded', color: 'mutedForeground' },
  warning: { icon: 'warning-outline-rounded', color: 'warningText' },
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
  // On a page it is a block like the others. On one of them, or on a sheet, it is told apart by its grey.
  const isInside = [use(OnBlock), use(OnGlass)].some(Boolean)
  useAnnounce((tone === 'error' || tone === 'progress') && typeof children === 'string' && children)
  return (
    <View
      style={[
        styles.note,
        isInside && styles.noteInside,
        tone === 'warning' && styles.noteWarning,
        tone === 'error' && styles.noteError,
        style
      ]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
    >
      <View style={styles.noteIcon}>
        {tone === 'progress' ? (
          <Spinner size={18} />
        ) : (
          <Icon name={NOTE_LOOK[tone].icon} size={18} color={NOTE_LOOK[tone].color} />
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
    borderRadius: BLOCK_RADIUS,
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
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingTop: space(2)
  },
  title: { flexShrink: 1 },
  body: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(4) },
  bodyAlone: { paddingTop: space(4) },
  folded: { paddingTop: 0 },
  flush: { paddingTop: space(2) },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  separator: { height: 0.5, backgroundColor: colors.border },
  skeleton: { backgroundColor: greyFill(colors), borderRadius: radius.md },
  skeletons: { gap: space(3) },
  note: {
    flexDirection: 'row',
    gap: space(3),
    padding: space(4),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  noteInside: { backgroundColor: greyFill(colors) },
  noteWarning: { backgroundColor: colors.warningSoft },
  noteError: { backgroundColor: colors.destructiveSoft },
  noteIcon: { marginTop: 1 },
  noteBody: { flex: 1, gap: space(2), alignItems: 'flex-start' }
}))
