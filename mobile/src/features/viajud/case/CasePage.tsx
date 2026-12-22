import { Children, type ReactElement, type ReactNode } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { createStyles, space } from '@/theme'
import { usePullToRefresh } from '@/ui/rows'
import type { PageHandle } from './usePages'

/** What a tab's page needs from the screen around it. */
export interface PageFrame extends PageHandle {
  /** The top of the case, which scrolls away. */
  top: ReactElement
  /** The bar of tabs, which stays. */
  bar: ReactElement
  onRefresh: () => Promise<unknown>
}

/**
 * CasePage is one tab of a case, from the top of the case to its end. Each tab scrolls by itself, with its own copy
 * of the top and of the bar. Each child is a row, so a long list of documents is only drawn where it is seen.
 */
export function CasePage({
  frame: { active, minHeight, register, onScroll, top, bar, onRefresh },
  gap = space(4),
  children
}: {
  frame: PageFrame
  /** Between the rows. */
  gap?: number
  children: ReactNode
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const refreshControl = usePullToRefresh(onRefresh)
  return (
    <View
      style={[styles.page, !active && styles.waiting]}
      aria-hidden={!active}
      pointerEvents={active ? 'auto' : 'none'}
    >
      <FlatList
        ref={register}
        data={[bar, ...Children.toArray(children)]}
        keyExtractor={(row) => String((row as ReactElement).key)}
        renderItem={({ item, index }) =>
          index ? (
            <View style={[styles.row, index === 1 && styles.firstRow, { paddingBottom: gap }]}>
              {item}
            </View>
          ) : (
            bar
          )
        }
        ListHeaderComponent={top}
        stickyHeaderIndices={[1]}
        contentContainerStyle={{ minHeight, paddingBottom: Math.max(insets.bottom, space(6)) }}
        renderScrollComponent={(props) => (
          <KeyboardAwareScrollView {...props} bottomOffset={space(4)} />
        )}
        refreshControl={refreshControl}
        onScroll={({ nativeEvent }) => onScroll(nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        scrollsToTop={active}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        initialNumToRender={12}
        maxToRenderPerBatch={30}
        onScrollToIndexFailed={() => undefined}
      />
    </View>
  )
}

const useStyles = createStyles(() => ({
  page: { ...StyleSheet.absoluteFill },
  waiting: { opacity: 0 },
  row: { paddingHorizontal: space(4) },
  firstRow: { paddingTop: space(2) }
}))
