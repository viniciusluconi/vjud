import { useEffect, useRef, type RefObject } from 'react'
import type { FlatList, FlatListProps } from 'react-native'

const TRIES = 12
const STEP_MS = 50

type OnFailed = NonNullable<FlatListProps<unknown>['onScrollToIndexFailed']>

/**
 * useJump takes an inverted list to a row, by its key. Far from what was already drawn, the place of a row is a
 * guess that gets better as the ones around it are drawn, so it is asked for again until it settles.
 */
export function useJump<T>(list: RefObject<FlatList<T> | null>, keys: string[]) {
  const known = useRef(keys)
  const jump = useRef<{ timer?: ReturnType<typeof setTimeout>; drawn: number }>({ drawn: 0 })

  useEffect(() => {
    known.current = keys
  }, [keys])
  useEffect(() => {
    const { current } = jump
    return () => clearTimeout(current.timer)
  }, [])

  const cancel = () => {
    clearTimeout(jump.current.timer)
    jump.current.timer = undefined
  }

  /**
   * Puts a row at a height of the screen: 0 is its bottom, where the list begins, and 1 its top. A height that depends
   * on how tall the row is comes from a function, asked at each step, because only then the row is drawn.
   */
  const go = (key: string, position: number | (() => number), onArrived?: () => void) => {
    cancel()
    const step = (left: number) => {
      const { drawn } = jump.current
      const index = known.current.indexOf(key)
      const viewPosition = typeof position === 'number' ? position : position()
      if (index >= 0) list.current?.scrollToIndex({ index, viewPosition, animated: false })
      // Nothing is spent on the way there, while the list still has rows to draw.
      const next = jump.current.drawn > drawn ? TRIES : left - 1
      jump.current.timer = next ? setTimeout(() => step(next), STEP_MS) : undefined
      if (!next) onArrived?.()
    }
    step(TRIES)
  }

  /** For the list, which only knows where the rows it has drawn are: it goes as far as they do. */
  const onScrollToIndexFailed: OnFailed = ({
    index,
    averageItemLength,
    highestMeasuredFrameIndex
  }) => {
    jump.current.drawn = highestMeasuredFrameIndex
    list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
  }

  return { go, cancel, isJumping: () => jump.current.timer !== undefined, onScrollToIndexFailed }
}
