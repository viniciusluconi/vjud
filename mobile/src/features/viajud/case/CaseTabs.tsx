import { use, useEffect } from 'react'
import { View } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'

import type { CaseTab } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Lists, useArea } from '@/ui/area'
import type { TabItem } from '@/ui/controls'
import { hasGlass } from '@/ui/Glass'
import type { useSize } from '@/ui/Screen'
import { EdgeEffect } from '../../../../modules/visualizador'
import { ChipRow } from '../components/ChipRow'

/**
 * CaseTabs is the bar of tabs of a case, over its pages. It goes up with the open one until it is under the header, and
 * stays there while the page goes behind both.
 */
export function CaseTabs({
  items,
  active,
  onChange,
  size,
  topHeight,
  scrolled,
  stuck
}: {
  items: TabItem<CaseTab>[]
  active: CaseTab
  onChange: (tab: CaseTab) => void
  /** Of the bar itself. */
  size: ReturnType<typeof useSize>
  /** Of what is between the header and the bar while the page is at its top. */
  topHeight: number
  /** How far the open page went. */
  scrolled: SharedValue<number>
  /** The bar is under the header. */
  stuck: boolean
}) {
  const styles = useStyles()
  const lists = use(Lists)
  const { top, onList } = useArea()
  const place = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, topHeight - scrolled.get()) }]
  }))
  // The effect behind the bars is for the list on the screen, which is another one now.
  useEffect(() => onList?.(), [active, onList])
  const behind = [styles.behind, { height: top + size.height }]
  return (
    <>
      {!stuck ? null : hasGlass ? (
        <EdgeEffect list={lists} style={behind} />
      ) : (
        <View style={[behind, styles.painted]} />
      )}
      <Animated.View style={[styles.bar, { top }, place]} pointerEvents="box-none">
        <View {...size.view} style={styles.tabs} pointerEvents="box-none">
          <ChipRow quiet items={items} value={active} onChange={onChange} />
        </View>
      </Animated.View>
    </>
  )
}

const useStyles = createStyles((colors) => ({
  behind: { position: 'absolute', top: 0, left: 0, right: 0 },
  painted: {
    backgroundColor: colors.card,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border
  },
  bar: { position: 'absolute', left: 0, right: 0 },
  tabs: { paddingHorizontal: space(4), paddingBottom: space(2.5) }
}))
