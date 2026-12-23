import { act, renderHook } from '@testing-library/react-native'
import type { FlatList } from 'react-native'

import { useJump } from './useJump'

const keys = Array.from({ length: 500 }, (_, index) => `m${index}`)
const MIDDLE = 0.5

/** A list that draws ten more rows each time it is taken to the last one it drew, until `end`. */
async function open(end = keys.length) {
  let drawn = 13
  const shown: number[] = []
  const scrollToIndex = jest.fn(({ index }: { index: number }) => {
    if (index <= drawn) return void shown.push(index)
    jump.current.onScrollToIndexFailed({
      index,
      averageItemLength: 60,
      highestMeasuredFrameIndex: drawn
    })
  })
  const scrollToOffset = jest.fn(() => {
    drawn = Math.min(drawn + 10, end)
  })
  const list = { current: { scrollToIndex, scrollToOffset } as unknown as FlatList<unknown> }
  const { result: jump } = await renderHook(() => useJump(list, keys))
  return { jump, shown, scrollToIndex }
}

const wait = (time: number) => act(() => jest.advanceTimersByTimeAsync(time))

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

test('a row far from what was drawn is reached, however long the way is', async () => {
  const { jump, shown } = await open()
  const arrived = jest.fn()
  jump.current.go('m460', MIDDLE, arrived)
  await wait(2000)
  expect(arrived).not.toHaveBeenCalled()
  await wait(3000)
  expect(new Set(shown)).toEqual(new Set([460]))
  // Its place settles before it is told.
  expect(shown.length).toBeGreaterThan(5)
  expect(arrived).toHaveBeenCalledTimes(1)
  expect(jump.current.isJumping()).toBe(false)
})

test('a list that stops drawing is not asked forever', async () => {
  const { jump, scrollToIndex } = await open(100)
  const arrived = jest.fn()
  jump.current.go('m460', MIDDLE, arrived)
  await wait(60_000)
  expect(arrived).toHaveBeenCalledTimes(1)
  const { length } = scrollToIndex.mock.calls
  await wait(60_000)
  expect(scrollToIndex.mock.calls).toHaveLength(length)
})

test('the person who takes the list stops it', async () => {
  const { jump, scrollToIndex } = await open()
  const arrived = jest.fn()
  jump.current.go('m460', MIDDLE, arrived)
  await wait(500)
  jump.current.cancel()
  const { length } = scrollToIndex.mock.calls
  await wait(5000)
  expect(scrollToIndex.mock.calls).toHaveLength(length)
  expect(arrived).not.toHaveBeenCalled()
})
