import { router } from 'expo-router'

import { queryClient } from '@/api/queries'
import { events } from '@/realtime/events'
import { useToasts } from '@/ui/toast'
import { signInAs } from '../../../testes/render'
import { refreshViajud, watchViajud } from './live'

let stop: () => void
let invalidated: string[]

beforeEach(() => {
  jest.useFakeTimers()
  signInAs(['viajud:read'])
  invalidated = []
  jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async (filters) => {
    invalidated.push((filters?.queryKey ?? []).slice(1).join('/'))
  })
  jest.spyOn(queryClient, 'isFetching').mockReturnValue(0)
  useToasts.setState({ items: [] })
  stop = watchViajud()
})

afterEach(() => {
  stop()
  jest.restoreAllMocks()
  jest.useRealTimers()
})

test('many events of a case in progress become one reading', () => {
  for (let i = 0; i < 10; i++) events.emit('viajud_processos', { ids: [12] })
  events.emit('viajud_processos', { ids: [13] })
  expect(invalidated).toEqual([])
  jest.advanceTimersByTime(500)
  expect(invalidated.sort()).toEqual(
    ['fila', 'inicio', 'processo/12', 'processo/13', 'processos'].sort()
  )
})

test('an answer on its way when something changes is asked for again after it arrives', () => {
  jest.mocked(queryClient.isFetching).mockReturnValueOnce(1)
  events.emit('viajud_listas', { sistemas: ['projudi'] })
  jest.advanceTimersByTime(500)
  const first = invalidated.length
  jest.advanceTimersByTime(500)
  expect(invalidated.length).toBe(first + 1)
  jest.advanceTimersByTime(5000)
  expect(invalidated.length).toBe(first + 1)
})

test('an action, or the connection coming back, reads everything again', () => {
  refreshViajud()
  events.emit('reconnected')
  jest.advanceTimersByTime(500)
  expect(invalidated).toContain('processo')
  expect(invalidated).toHaveLength(5)
})

test('new notices are told on any screen, with a way to them', () => {
  // From a case, `navigate` would open a second copy of the tabs over it.
  const dismissTo = jest.spyOn(router, 'dismissTo').mockImplementation(() => undefined)
  events.emit('viajud_novas', { sistema: 'projudi', nome: 'Projudi (TJPR)', quantidade: 3 })
  const [toast] = useToasts.getState().items
  expect(toast?.text).toBe('3 novas intimações no Projudi (TJPR)')
  toast?.action?.onPress()
  expect(dismissTo).toHaveBeenCalledWith({
    pathname: '/intimacoes',
    params: { tribunal: 'projudi', filtro: 'novas' }
  })
})

test('who cannot see Viajud hears nothing of it', () => {
  signInAs(['conversations:read'])
  events.emit('viajud_novas', { sistema: 'projudi', nome: 'Projudi', quantidade: 3 })
  expect(useToasts.getState().items).toEqual([])
})
