import { act, renderHook } from '@testing-library/react-native'
import { useState } from 'react'
import type { FlatList } from 'react-native'

import type { CaseTab } from '@/shared/viajud'
import { usePages } from './usePages'

const TOP = 300
const SUMMARY = 220
const BAR = 56

/** Two pages under a top of 300 points, of which the summary takes 220. */
async function start() {
  const lists = {
    analise: { scrollToOffset: jest.fn(), scrollToIndex: jest.fn() },
    autos: { scrollToOffset: jest.fn(), scrollToIndex: jest.fn() }
  }
  const { result } = await renderHook(() => {
    const [active, setActive] = useState<CaseTab>('analise')
    return { active, ...usePages(active, setActive) }
  })
  await act(async () => {
    result.current.setHeight(700)
    result.current.setTopHeight(TOP)
    result.current.setSummaryEnd(SUMMARY)
    result.current.setBarHeight(BAR)
  })
  for (const tab of ['analise', 'autos'] as const) {
    result.current.handleOf(tab).register(lists[tab] as unknown as FlatList)
  }
  return {
    lists,
    page: () => result.current,
    scroll: (tab: CaseTab, offset: number) =>
      act(async () => result.current.handleOf(tab).onScroll(offset)),
    open: (tab: CaseTab) => act(async () => result.current.open(tab))
  }
}

test('the header sums the case up only once its top is out of view', async () => {
  const { page, scroll } = await start()
  expect(page().position).toBe('top')
  await scroll('analise', SUMMARY - 10)
  expect(page().position).toBe('top')
  await scroll('analise', SUMMARY + 10)
  expect(page().position).toBe('past')
  await scroll('analise', TOP)
  expect(page().position).toBe('stuck')
  // The page behind does not count.
  await scroll('autos', 0)
  expect(page().position).toBe('stuck')
})

test('changing the tab does not move the bar of tabs', async () => {
  const { page, lists, scroll, open } = await start()
  await scroll('analise', 120)
  await open('autos')
  expect(page().active).toBe('autos')
  expect(lists.autos.scrollToOffset).toHaveBeenLastCalledWith({ offset: 120, animated: false })

  // Far down one page, a page never scrolled opens with the bar still at the top of the screen.
  await open('analise')
  await scroll('analise', 1500)
  await open('autos')
  expect(lists.autos.scrollToOffset).toHaveBeenLastCalledWith({ offset: TOP, animated: false })
  expect(page().position).toBe('stuck')
})

test('each tab stays where it was left', async () => {
  const { page, lists, scroll, open } = await start()
  await scroll('analise', 900)
  await open('autos')
  await scroll('autos', TOP + 40)
  await open('analise')
  expect(lists.analise.scrollToOffset).not.toHaveBeenCalled()
  expect(page().position).toBe('stuck')
})

test('an action can lead to a row of another tab, under the bar', async () => {
  const { page, lists } = await start()
  await act(async () => page().openAt('autos', 2))
  expect(page().active).toBe('autos')
  expect(lists.autos.scrollToIndex).toHaveBeenCalledWith({
    index: 2,
    viewOffset: BAR,
    animated: true
  })
})

test('a short page is tall enough for the bar to reach the top', async () => {
  const { page } = await start()
  expect(page().handleOf('autos').minHeight).toBe(700 + TOP)
})
