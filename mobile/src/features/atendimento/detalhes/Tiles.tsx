import type { ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Skeleton } from '@/ui/Card'

/** About as wide as a tile is. */
const TILE = 100
const GAP = 2

/** useTiles tells how many tiles go side by side, from one edge of the screen to the other, and how big each is. */
export function useTiles() {
  const { width } = useWindowDimensions()
  const columns = Math.round(width / TILE)
  return { columns, size: (width - GAP * (columns - 1)) / columns }
}

/** TileRow is a line of the grid. */
export function TileRow({ children }: { children: ReactNode }) {
  const styles = useStyles()
  return <View style={styles.row}>{children}</View>
}

/** LoadingTiles is the grid while what is in it is on its way. */
export function LoadingTiles({ inList }: { inList?: boolean }) {
  const styles = useStyles()
  const { top } = useArea()
  const { columns, size } = useTiles()
  return (
    <View
      style={[styles.row, styles.loading, !inList && { paddingTop: top + space(12) }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: columns * 4 }, (_, index) => (
        <Skeleton key={index} style={{ width: size, height: size, borderRadius: 0 }} />
      ))}
    </View>
  )
}

const useStyles = createStyles(() => ({
  row: { flexDirection: 'row', gap: GAP, marginBottom: GAP },
  loading: { flexWrap: 'wrap' }
}))
