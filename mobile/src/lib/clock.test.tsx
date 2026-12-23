import { act, renderHook, screen } from '@testing-library/react-native'
import { memo } from 'react'
import { AppState } from 'react-native'

import { DeadlineBlock } from '@/features/viajud/components/badges'
import { renderUi } from '../../testes/render'
import { useMinute, useToday } from './clock'

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

const pass = (time: number) => act(async () => jest.advanceTimersByTime(time))
const MINUTE = 60_000

test('the day is the same one until it changes, at the office or on the phone', async () => {
  // Half an hour before midnight in Brasília.
  jest.setSystemTime(new Date('2026-12-23T02:30:00Z'))
  const { result } = await renderHook(() => useToday())
  const before = result.current
  await pass(29 * MINUTE)
  expect(result.current).toBe(before)
  await pass(2 * MINUTE)
  expect(result.current).not.toBe(before)
})

test('the minute changes at each one', async () => {
  const { result } = await renderHook(() => useMinute())
  const before = result.current.getTime()
  await pass(MINUTE)
  expect(result.current.getTime() - before).toBeGreaterThanOrEqual(MINUTE - 1)
})

// Drawn once by who shows it, as in the app, where the compiler keeps what did not change.
const Deadline = memo(function Deadline() {
  return <DeadlineBlock live label="Prazo" value="23/12/2026" />
})

test('a deadline that was tomorrow is today on the day it is due, in an app that stayed open', async () => {
  jest.setSystemTime(new Date('2026-12-22T21:00:00Z'))
  const listeners = jest.mocked(AppState.addEventListener).mock.calls
  await renderUi(<Deadline />)
  expect(screen.getByText('Amanhã')).toBeOnTheScreen()
  // iOS stopped the app during the night: no timer ran, and the person opens it in the morning.
  jest.setSystemTime(new Date('2026-12-23T11:00:00Z'))
  await act(async () => listeners.forEach(([event, tell]) => event === 'change' && tell('active')))
  expect(screen.getByText('Hoje')).toBeOnTheScreen()
  expect(screen.queryByText('Amanhã')).toBeNull()
})
