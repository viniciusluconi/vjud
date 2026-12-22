import { useRef, useState, type ReactNode } from 'react'
import type { FlatList } from 'react-native'

import type { CaseTab } from '@/shared/viajud'

/** What a page tells the screen, and what it learns from it. */
export interface PageHandle {
  /** It is the page on the screen. The others wait behind it, each where it was left. */
  active: boolean
  /** So that a short page also lets the bar of tabs reach the top of the screen. */
  minHeight: number
  register: (list: FlatList<ReactNode> | null) => void
  onScroll: (offset: number) => void
  /** Brings one of the page's rows to just under the bar of tabs. The first one is 1. */
  showRow: (row: number) => void
}

/** How far the open page went: at its top, past the summary of the case, or with the bar of tabs at the top. */
type Position = 'top' | 'past' | 'stuck'

/**
 * usePages keeps where each tab of a case was left. While the top of the case is out of view it stays out when the
 * tab changes, and while it is in view it stays where it is, so the bar of tabs never moves under the finger.
 */
export function usePages(active: CaseTab, choose: (tab: CaseTab) => void) {
  const lists = useRef<Partial<Record<CaseTab, FlatList<ReactNode> | null>>>({})
  const offsets = useRef<Partial<Record<CaseTab, number>>>({})
  const [position, setPosition] = useState<Position>('top')
  const [height, setHeight] = useState(0)
  // Of what is over the bar of tabs, where the summary ends in it, and of the bar.
  const [topHeight, setTopHeight] = useState(0)
  const [summaryEnd, setSummaryEnd] = useState(0)
  const [barHeight, setBarHeight] = useState(0)

  const offsetOf = (tab: CaseTab) => offsets.current[tab] ?? 0
  const positionAt = (offset: number): Position =>
    topHeight > 0 && offset >= topHeight - 1 ? 'stuck' : offset > summaryEnd ? 'past' : 'top'

  const showRow = (tab: CaseTab, row: number) =>
    lists.current[tab]?.scrollToIndex({ index: row, viewOffset: barHeight, animated: true })

  const open = (tab: CaseTab) => {
    if (offsetOf(tab) < topHeight) {
      const offset = Math.max(0, Math.min(offsetOf(active), topHeight))
      offsets.current[tab] = offset
      lists.current[tab]?.scrollToOffset({ offset, animated: false })
    }
    setPosition(positionAt(offsetOf(tab)))
    choose(tab)
  }

  return {
    position,
    open,
    /** Opens a tab at one of its rows. */
    openAt: (tab: CaseTab, row: number) => {
      open(tab)
      showRow(tab, row)
    },
    handleOf: (tab: CaseTab): PageHandle => ({
      active: tab === active,
      minHeight: height + topHeight,
      register: (list) => {
        lists.current[tab] = list
      },
      onScroll: (offset) => {
        offsets.current[tab] = offset
        if (tab === active) setPosition(positionAt(offset))
      },
      showRow: (row) => showRow(tab, row)
    }),
    setHeight,
    setTopHeight,
    setSummaryEnd,
    setBarHeight
  }
}
