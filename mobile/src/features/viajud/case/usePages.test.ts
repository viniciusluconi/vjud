import { act, renderHook } from '@testing-library/react-native'
import { useState } from 'react'

import type { CaseTab } from '@/shared/viajud'
import { usePages } from './usePages'

const SCREEN = 700
const TOP = 300
const SUMMARY = 220

/** Two pages under a top of 300 points, of which the summary takes 220. */
async function start() {
  const refs = {
    analise: { scrollTo: jest.fn(), showRow: jest.fn() },
    autos: { scrollTo: jest.fn(), showRow: jest.fn() }
  }
  const { result } = await renderHook(() => {
    const [active, setActive] = useState<CaseTab>('analise')
    const heights = { screen: SCREEN, top: TOP, summary: SUMMARY }
    return { active, ...usePages(active, setActive, heights) }
  })
  for (const tab of ['analise', 'autos'] as const) {
    result.current.handleOf(tab).register(refs[tab])
  }
  return {
    refs,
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
  const { page, refs, scroll, open } = await start()
  await scroll('analise', 120)
  await open('autos')
  expect(page().active).toBe('autos')
  expect(refs.autos.scrollTo).toHaveBeenLastCalledWith(120)

  // Far down one page, a page never scrolled opens with the bar still under the header.
  await open('analise')
  await scroll('analise', 1500)
  await open('autos')
  expect(refs.autos.scrollTo).toHaveBeenLastCalledWith(TOP)
  expect(page().position).toBe('stuck')
})

test('each tab stays where it was left', async () => {
  const { page, refs, scroll, open } = await start()
  await scroll('analise', 900)
  await open('autos')
  await scroll('autos', TOP + 40)
  await open('analise')
  expect(refs.analise.scrollTo).not.toHaveBeenCalled()
  expect(page().position).toBe('stuck')
})

test('an action can lead to a row of another tab', async () => {
  const { page, refs } = await start()
  await act(async () => page().openAt('autos', 2))
  expect(page().active).toBe('autos')
  expect(refs.autos.showRow).toHaveBeenCalledWith(2)
})

test('a short page is tall enough for the bar to reach the header', async () => {
  const { page } = await start()
  expect(page().handleOf('autos').minHeight).toBe(SCREEN + TOP)
})
