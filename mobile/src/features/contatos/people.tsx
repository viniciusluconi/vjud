import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { MARGIN, createStyles, greyFill, space } from '@/theme'
import { BLOCK_RADIUS, Skeleton } from '@/ui/Card'
import { Text } from '@/ui/Text'

// A list of people: who may be opened, or written to.

export const PHOTO = 44
const AFTER_PHOTO = space(3)

/** PersonRow is one of them: a photo, a name and what is known of them under it. */
export function PersonRow({
  photo,
  name,
  children,
  end,
  disabled,
  onPress
}: {
  photo: ReactNode
  name: string
  children?: ReactNode
  /** At the end of the row. */
  end?: ReactNode
  disabled?: boolean
  /** Without it, it is only read. */
  onPress?: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      disabled={!onPress || disabled}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {photo}
      <View style={styles.texts}>
        <Text size="base" weight="semibold" numberOfLines={1}>
          {name}
        </Text>
        {children}
      </View>
      {end}
    </Pressable>
  )
}

/** PersonLine goes between two of them, from where the names begin. */
export function PersonLine() {
  const styles = useStyles()
  return <View style={styles.line} />
}

/** Slice is a piece of a block of people over a page. The block has its corners in the first and in the last. */
export function Slice({
  first,
  last,
  children
}: {
  first?: boolean
  last?: boolean
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={[styles.slice, first && styles.sliceFirst, last && styles.sliceLast]}>
      {children}
    </View>
  )
}

const PLACEHOLDERS = 10

export function LoadingPeople() {
  const styles = useStyles()
  return (
    <View
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: PLACEHOLDERS }, (_, index) => (
        <View key={index} style={styles.row}>
          <Skeleton style={styles.photo} />
          <View style={styles.lines}>
            <Skeleton style={{ height: 14, width: 150 }} />
            <Skeleton style={{ height: 12, width: 200 }} />
          </View>
        </View>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AFTER_PHOTO,
    minHeight: 64,
    paddingHorizontal: MARGIN,
    paddingVertical: space(2.5)
  },
  pressed: { backgroundColor: greyFill(colors) },
  texts: { flex: 1, minWidth: 0 },
  line: {
    height: 0.5,
    marginLeft: MARGIN + PHOTO + AFTER_PHOTO,
    marginRight: MARGIN,
    backgroundColor: colors.border
  },
  slice: {
    marginHorizontal: space(4),
    overflow: 'hidden',
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  sliceFirst: { borderTopLeftRadius: BLOCK_RADIUS, borderTopRightRadius: BLOCK_RADIUS },
  sliceLast: { borderBottomLeftRadius: BLOCK_RADIUS, borderBottomRightRadius: BLOCK_RADIUS },
  loading: { paddingTop: space(3) },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2 },
  lines: { gap: space(2) }
}))
