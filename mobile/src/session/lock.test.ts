import * as LocalAuthentication from 'expo-local-authentication'
import { AppState, type AppStateStatus } from 'react-native'

import { useLock, watchLock } from './lock'
import { useSession } from './store'

jest.mock('expo-local-authentication', () => ({
  authenticateAsync: jest.fn(async () => ({ success: true }))
}))

const ask = jest.mocked(LocalAuthentication.authenticateAsync)
let change: (state: AppStateStatus) => void
let stop: () => void

beforeEach(() => {
  jest.useFakeTimers()
  ask.mockClear()
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>
  })
  useSession.setState({ lockEnabled: true })
  stop = watchLock()
})

afterEach(() => {
  stop()
  jest.useRealTimers()
})

test('the app is covered as it leaves, and a short absence only uncovers it', () => {
  change('background')
  expect(useLock.getState().locked).toBe(true)
  jest.advanceTimersByTime(30_000)
  change('active')
  expect(useLock.getState().locked).toBe(false)
  expect(ask).not.toHaveBeenCalled()
})

test('a longer absence asks for Face ID, and a refusal keeps it covered', async () => {
  ask.mockResolvedValueOnce({ success: false, error: 'user_cancel' })
  change('background')
  jest.advanceTimersByTime(61_000)
  change('active')
  await jest.runAllTimersAsync()
  expect(ask).toHaveBeenCalledTimes(1)
  expect(useLock.getState().locked).toBe(true)

  // Leaving and coming back is not a way around it.
  change('background')
  change('active')
  expect(useLock.getState().locked).toBe(true)
})

test('a clock set back is not a short absence', async () => {
  ask.mockResolvedValueOnce({ success: false, error: 'user_cancel' })
  change('background')
  jest.setSystemTime(Date.now() - 6 * 60 * 60_000)
  change('active')
  await jest.runAllTimersAsync()
  expect(ask).toHaveBeenCalledTimes(1)
  expect(useLock.getState().locked).toBe(true)
})

test('without the lock nothing covers the app', () => {
  useSession.setState({ lockEnabled: false })
  change('background')
  jest.advanceTimersByTime(600_000)
  change('active')
  expect(useLock.getState().locked).toBe(false)
})
