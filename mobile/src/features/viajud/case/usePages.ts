import { useRef, useState } from 'react'
import { useSharedValue, type SharedValue } from 'react-native-reanimated'

import type { CaseTab } from '@/shared/viajud'

/** What the screen asks of a page. */
export interface PageRef {
  scrollTo: (offset: number) => void
  /** Brings one of its rows to just under the bar of tabs. The first one is 1. */
  showRow: (row: number) => void
}

/** What a page tells the screen, and what it learns from it. */
export interface PageHandle {
  /** It is the page on the screen. The others wait behind it, each where it was left. */
  active: boolean
  /** So that a short page also lets the bar of tabs reach the header. */
  minHeight: number
  /** How far the open page went: the bar of tabs goes with it. */
  scrolled: SharedValue<number>
  register: (page: PageRef | null) => void
  onScroll: (offset: number) => void
  showRow: (row: number) => void
}

/** The heights that say where a page is. */
interface Heights {
  screen: number
  /** Of what is over the bar of tabs, and where the summary of the case ends in it. */
  top: number
  summary: number
}

/** How far the open page went: at its top, past the summary of the case, or with the bar of tabs under the header. */
type Position = 'top' | 'past' | 'stuck'

/**
 * usePages keeps where each tab of a case was left. While the top of the case is out of view it stays out when the
 * tab changes, and while it is in view it stays where it is, so the bar of tabs never moves under the finger.
 */
export function usePages(
  active: CaseTab,
  choose: (tab: CaseTab) => void,
  { screen, top, summary }: Heights
) {
  const pages = useRef<Partial<Record<CaseTab, PageRef | null>>>({})
  const offsets = useRef<Partial<Record<CaseTab, number>>>({})
  const scrolled = useSharedValue(0)
  const [position, setPosition] = useState<Position>('top')

  const offsetOf = (tab: CaseTab) => offsets.current[tab] ?? 0
  const positionAt = (offset: number): Position =>
    top > 0 && offset >= top - 1 ? 'stuck' : offset > summary ? 'past' : 'top'

  const showRow = (tab: CaseTab, row: number) => pages.current[tab]?.showRow(row)

  const open = (tab: CaseTab) => {
    if (offsetOf(tab) < top) {
      const offset = Math.max(0, Math.min(offsetOf(active), top))
      offsets.current[tab] = offset
      pages.current[tab]?.scrollTo(offset)
    }
    setPosition(positionAt(offsetOf(tab)))
    choose(tab)
  }

  return {
    position,
    scrolled,
    open,
    /** Opens a tab at one of its rows. */
    openAt: (tab: CaseTab, row: number) => {
      open(tab)
      showRow(tab, row)
    },
    handleOf: (tab: CaseTab): PageHandle => ({
      active: tab === active,
      minHeight: screen + top,
      scrolled,
      register: (page) => {
        pages.current[tab] = page
      },
      onScroll: (offset) => {
        offsets.current[tab] = offset
        if (tab === active) setPosition(positionAt(offset))
      },
      showRow: (row) => showRow(tab, row)
    })
  }
}
