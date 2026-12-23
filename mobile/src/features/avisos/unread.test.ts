import { act } from '@testing-library/react-native'
import * as Notifications from 'expo-notifications'

import { queryClient } from '@/api/queries'
import { events } from '@/realtime/events'
import { signInAs } from '../../../testes/render'
import { serve } from '../../../testes/server'
import { statsQuery, watchUnread } from './unread'

jest.mock('expo-notifications', () => ({
  dismissAllNotificationsAsync: jest.fn(),
  getBadgeCountAsync: jest.fn(),
  setBadgeCountAsync: jest.fn()
}))

const native = jest.mocked(Notifications)

let unread = 0
/** The number on the icon, which a push also changes. */
let icon = 0
let stop = () => {}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 10)))

beforeEach(() => {
  jest.clearAllMocks()
  signInAs([])
  native.getBadgeCountAsync.mockImplementation(async () => icon)
  native.setBadgeCountAsync.mockImplementation(async (count) => Boolean((icon = count) + 1))
  serve({ 'GET /api/v1/notifications/stats': () => ({ unread_count: unread, total_count: 9 }) })
  stop = watchUnread()
})

afterEach(() => stop())

test('the number on the icon follows what was not read, and the last one empties the iPhone’s list', async () => {
  unread = 2
  await queryClient.fetchQuery({ ...statsQuery, staleTime: 0 })
  await settle()
  expect(icon).toBe(2)
  expect(native.dismissAllNotificationsAsync).not.toHaveBeenCalled()

  unread = 0
  await queryClient.fetchQuery({ ...statsQuery, staleTime: 0 })
  await settle()
  expect(icon).toBe(0)
  expect(native.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1)
})

test('what comes only to the iPhone, which nobody counts, stays on its list', async () => {
  icon = 0
  unread = 0
  await queryClient.fetchQuery({ ...statsQuery, staleTime: 0 })
  await settle()
  expect(native.dismissAllNotificationsAsync).not.toHaveBeenCalled()
})

test('one that has just arrived is not taken for read while the number is asked for again', async () => {
  unread = 0
  await queryClient.fetchQuery({ ...statsQuery, staleTime: 0 })
  await settle()
  // Apple puts the new number on the icon together with the notice.
  icon = 1
  unread = 1
  void queryClient.fetchQuery({ ...statsQuery, staleTime: 0 })
  events.emit('new_notification', undefined as never)
  await settle()
  expect(native.dismissAllNotificationsAsync).not.toHaveBeenCalled()
  expect(icon).toBe(1)
})
