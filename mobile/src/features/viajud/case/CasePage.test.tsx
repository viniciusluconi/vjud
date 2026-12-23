import { screen } from '@testing-library/react-native'
import { createRef } from 'react'
import { FlatList } from 'react-native'

import { Area } from '@/ui/area'
import { Text } from '@/ui/Text'
import { renderUi } from '../../../../testes/render'
import { CasePage, type PageFrame } from './CasePage'
import type { PageRef } from './usePages'

const HEADER = 116
const BAR = 46

/** A page of two rows, under a header and a bar of tabs. */
async function draw(fields: Partial<PageFrame> = {}) {
  const page = createRef<PageRef>()
  const frame: PageFrame = {
    active: true,
    minHeight: 1000,
    scrolled: { value: 0, get: () => 0, set: jest.fn() } as unknown as PageFrame['scrolled'],
    register: (ref) => {
      page.current = ref
    },
    onScroll: () => undefined,
    showRow: () => undefined,
    top: <Text>Resumo</Text>,
    barHeight: BAR,
    onRefresh: async () => undefined,
    ...fields
  }
  await renderUi(
    <Area value={{ top: HEADER, bottom: 34 }}>
      <CasePage frame={frame}>
        <Text key="a">Primeira</Text>
        <Text key="b">Segunda</Text>
      </CasePage>
    </Area>
  )
  return page
}

test('a row is shown right under the bar of tabs, which is under the header', async () => {
  const show = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation()
  const page = await draw()
  page.current!.showRow(2)
  expect(show).toHaveBeenCalledWith({ index: 2, viewOffset: HEADER + BAR, animated: true })
  show.mockRestore()
})

test('a page that waits behind the open one is not read nor touched', async () => {
  await draw({ active: false })
  expect(screen.queryByText('Primeira')).toBeNull()
  expect(screen.getByText('Primeira', { includeHiddenElements: true })).toBeOnTheScreen()
})
