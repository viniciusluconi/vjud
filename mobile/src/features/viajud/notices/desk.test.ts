import AsyncStorage from '@react-native-async-storage/async-storage'

import { endSession } from '@/session'
import {
  isArranged,
  isFiltered,
  keepSelected,
  lastCourtQuery,
  openDesk,
  orderBy,
  select,
  showEverything,
  toggleSituation,
  useDesk
} from './desk'

const desk = () => useDesk.getState()
const lastCourt = () => (lastCourtQuery.queryFn as () => Promise<string | null>)()

beforeEach(() => endSession())

test('each court starts with everything shown, and the same one keeps how it was left', () => {
  openDesk('projudi')
  useDesk.setState({ search: 'alvará', filter: 'novas' })
  orderBy('processo')
  select([1, 2])
  openDesk('projudi')
  expect(desk()).toMatchObject({ search: 'alvará', filter: 'novas', order: 'processo' })

  openDesk('eproc')
  expect(isFiltered(desk())).toBe(false)
  expect(desk().selected.size).toBe(0)
})

test('a link with a filter shows just that filter, even over the same court', () => {
  openDesk('projudi')
  useDesk.setState({ search: 'alvará' })
  toggleSituation('ciencia')
  const { opened } = desk()
  openDesk('projudi', 'erro')
  expect(desk()).toMatchObject({
    search: '',
    filter: 'erro',
    situations: ['ciencia', 'cumprimento']
  })
  expect(desk().opened).toBeGreaterThan(opened)
  openDesk('projudi', 'desconhecido')
  expect(desk().filter).toBe('todas')
})

test('the order in use turns around, and another one starts from its beginning', () => {
  openDesk('projudi')
  orderBy('prazo')
  expect(desk()).toMatchObject({ order: 'prazo', direction: 'desc' })
  orderBy('situacao')
  expect(desk()).toMatchObject({ order: 'situacao', direction: 'asc' })
  orderBy('situacao')
  orderBy('situacao')
  expect(desk().direction).toBe('asc')
})

test('the list is never without a situation', () => {
  openDesk('projudi')
  toggleSituation('ciencia')
  expect(desk().situations).toEqual(['cumprimento'])
  toggleSituation('cumprimento')
  expect(desk().situations).toEqual(['cumprimento'])
  expect(isArranged(desk())).toBe(true)
  expect(isFiltered(desk())).toBe(true)
  toggleSituation('ciencia')
  expect(desk().situations).toEqual(['ciencia', 'cumprimento'])
  expect(isFiltered(desk())).toBe(false)
})

test('clearing the filters keeps what is selected; what is no longer free leaves the selection', () => {
  openDesk('projudi')
  select([1, 2, 3])
  useDesk.setState({ filter: 'erro' })
  showEverything()
  expect(desk().filter).toBe('todas')
  expect([...desk().selected]).toEqual([1, 2, 3])
  keepSelected(new Set([2, 3, 4]))
  select([3], false)
  expect([...desk().selected]).toEqual([2])
})

test('the phone remembers the last court, and nothing of the list once the person leaves', async () => {
  await AsyncStorage.clear()
  expect(await lastCourt()).toBeNull()
  openDesk('eproc_tjsc', 'novas')
  expect(await lastCourt()).toBe('eproc_tjsc')
  await endSession()
  expect(desk()).toMatchObject({ system: '', filter: 'todas' })
})
