import { act, screen } from '@testing-library/react-native'
import { AccessibilityInfo } from 'react-native'

import { useLock } from '@/session/lock'
import { renderUi } from '../../testes/render'
import { toast, useToasts } from './toast'
import { Toaster } from './Toaster'

beforeEach(() => {
  jest.useFakeTimers()
  useToasts.setState({ items: [] })
  useLock.setState({ locked: false })
})
afterEach(() => jest.useRealTimers())

test('a notice that arrives behind the lock waits for it, and only then counts its time', async () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility')
  await renderUi(<Toaster />)
  await act(async () => {
    useLock.setState({ locked: true })
    toast.info('3 novas intimações')
  })
  await act(async () => jest.advanceTimersByTime(60_000))
  expect(screen.queryByText('3 novas intimações')).toBeNull()
  expect(announce).not.toHaveBeenCalled()

  await act(async () => useLock.setState({ locked: false }))
  expect(screen.getByText('3 novas intimações')).toBeOnTheScreen()
  expect(announce).toHaveBeenCalledWith('3 novas intimações')
  await act(async () => jest.advanceTimersByTime(5000))
  expect(useToasts.getState().items).toEqual([])
})
