import { useEffect, useRef, type RefObject } from 'react'
import type { FlatList } from 'react-native'

import type { Row } from './rows'

// A message is shown a quarter of the way down the screen. The list counts from the bottom.
const SHOWN_AT = 0.75
const TRIES = 12
const STEP_MS = 50

/**
 * useJump takes the list to a row. Far from what was already drawn, the place of a row is a guess that gets
 * better as the ones around it are drawn, so it is asked for again until it settles.
 */
export function useJump(list: RefObject<FlatList<Row> | null>, rows: Row[]) {
  const known = useRef(rows)
  const jump = useRef<{ timer?: ReturnType<typeof setTimeout> }>({})

  useEffect(() => {
    known.current = rows
  }, [rows])
  useEffect(() => {
    const { current } = jump
    return () => clearTimeout(current.timer)
  }, [])

  const cancel = () => {
    clearTimeout(jump.current.timer)
    jump.current.timer = undefined
  }

  const go = (key: string, onArrived: () => void) => {
    cancel()
    const step = (left: number) => {
      const index = known.current.findIndex((row) => row.key === key)
      if (index >= 0) {
        list.current?.scrollToIndex({ index, viewPosition: SHOWN_AT, animated: false })
      }
      jump.current.timer = left ? setTimeout(() => step(left - 1), STEP_MS) : undefined
      if (!left) onArrived()
    }
    step(TRIES)
  }

  return { go, cancel, isJumping: () => jump.current.timer !== undefined }
}
