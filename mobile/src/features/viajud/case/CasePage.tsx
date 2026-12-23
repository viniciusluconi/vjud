import { Children, useImperativeHandle, useRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps
} from 'react-native-keyboard-controller'
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated'

import { createStyles, space } from '@/theme'
import { Area, useArea } from '@/ui/area'
import { usePullToRefresh } from '@/ui/rows'
import { Followed, useRoom } from '@/ui/scroll'
import type { PageHandle } from './usePages'

/** What a tab's page needs from the screen around it. */
export interface PageFrame extends PageHandle {
  /** The top of the case, which scrolls away. */
  top: ReactElement
  /** Of the bar of tabs, which is over the pages. */
  barHeight: number
  onRefresh: () => Promise<unknown>
}

/**
 * CasePage is one tab of a case, from the top of the case to its end. Each tab scrolls by itself, with its own copy
 * of the top. Each child is a row, so a long list of documents is only drawn where it is seen.
 */
export function CasePage({
  frame: { active, minHeight, register, scrolled, onScroll, top, barHeight, onRefresh },
  gap = space(6),
  children
}: {
  frame: PageFrame
  /** Between the rows. */
  gap?: number
  children: ReactNode
}) {
  const styles = useStyles()
  const area = useArea()
  const list = useRef<FlatList<ReactNode>>(null)
  const scrollY = useSharedValue(0)
  const refreshControl = usePullToRefresh(onRefresh)
  const room = useRoom({ contentContainerStyle: [styles.content, { minHeight }], refreshControl })

  useAnimatedReaction(
    () => scrollY.get(),
    (offset) => {
      if (active) scrolled.set(offset)
    },
    [active]
  )

  useImperativeHandle(register, () => ({
    scrollTo: (offset) => list.current?.scrollToOffset({ offset, animated: false }),
    showRow: (row) =>
      list.current?.scrollToIndex({
        index: row,
        viewOffset: area.top + barHeight,
        animated: true
      })
  }))

  return (
    <View
      style={[styles.page, !active && styles.waiting]}
      aria-hidden={!active}
      pointerEvents={active ? 'auto' : 'none'}
    >
      <Area value={{ ...area, scrollY }}>
        <FlatList
          {...room}
          ref={list}
          data={[<View key="tabs" style={{ height: barHeight }} />, ...Children.toArray(children)]}
          keyExtractor={(row) => String((row as ReactElement).key)}
          renderItem={({ item, index }) => (
            <View style={index > 0 && [styles.row, { paddingBottom: gap }]}>{item}</View>
          )}
          ListHeaderComponent={top}
          renderScrollComponent={(props) => (
            <KeyboardAwareScrollView
              {...props}
              ScrollViewComponent={Followed as KeyboardAwareScrollViewProps['ScrollViewComponent']}
              bottomOffset={space(4)}
            />
          )}
          // The iPhone gives the effect behind the bars to the first list that bounces up and down.
          alwaysBounceVertical={active}
          alwaysBounceHorizontal={!active}
          onScroll={({ nativeEvent }) => onScroll(nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          scrollsToTop={active}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          initialNumToRender={12}
          maxToRenderPerBatch={30}
          onScrollToIndexFailed={() => undefined}
        />
      </Area>
    </View>
  )
}

const useStyles = createStyles(() => ({
  page: { ...StyleSheet.absoluteFill },
  // Out of the screen, and not transparent: UIKit takes the glass off what cannot be seen and does not put it back.
  waiting: { transform: [{ translateX: 10_000 }] },
  content: { paddingBottom: space(4) },
  row: { paddingHorizontal: space(4) }
}))
