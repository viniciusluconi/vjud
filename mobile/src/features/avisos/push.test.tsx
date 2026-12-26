import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, renderHook, screen, userEvent, waitFor } from '@testing-library/react-native'
import * as Application from 'expo-application'
import * as Notifications from 'expo-notifications'
import { AppState, Linking } from 'react-native'

import { useConnection } from '@/realtime/socket'
import { endSession, signOut, useSession } from '@/session'
import { useLock } from '@/session/lock'
import { renderUi, signInAs } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { Refusal, serve, type Asked } from '../../../testes/server'
import { setInFront } from '../atendimento/conversa/inFront'
import { Bell } from './Bell'
import { MissingPush } from './PhoneNotices'
import {
  allowPush,
  onFirstScreen,
  silencePush,
  usePushInvitation,
  usePushStatus,
  watchPush
} from './push'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('expo-application', () => ({
  getIosPushNotificationServiceEnvironmentAsync: jest.fn()
}))
jest.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: jest.fn(),
  addPushTokenListener: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  dismissAllNotificationsAsync: jest.fn(),
  getDevicePushTokenAsync: jest.fn(),
  getLastNotificationResponse: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  unregisterForNotificationsAsync: jest.fn()
}))

const DEVICES = '/api/v1/notifications/devices'
const native = jest.mocked(Notifications)

type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>
type Touch = Notifications.NotificationResponse

const permission = (status: string) => ({ status }) as Permission
/** A notification as Apple hands it over: the address comes beside Apple's own fields. */
const notification = (url: string, title = 'Nova mensagem') =>
  ({
    request: {
      content: { title, data: null },
      trigger: { type: 'push', payload: { aps: {}, url } }
    }
  }) as unknown as Notifications.Notification
const touch = (url: string) => ({ notification: notification(url) }) as Touch

const CONVERSATION = '/inboxes/assigned/conversation/abc?scrollTo=m1'

let asked: Asked[]
let stop = () => {}

/** start opens the app, already signed in. */
async function start({ push = true, status = 'granted' } = {}) {
  signInAs(['conversations:read', 'viajud:read'])
  useSession.setState({ appInfo: { session: true, oidc: true, push } })
  native.getPermissionsAsync.mockResolvedValue(permission(status))
  stop = watchPush()
  await act(async () => new Promise((resolve) => setTimeout(resolve)))
}

const requests = () => asked.map(({ what }) => what)
/** read gives what a hook says now. */
async function read<T>(hook: () => T) {
  const { result, unmount } = await renderHook(hook)
  await unmount()
  return result.current
}
const statusNow = () => read(usePushStatus)

beforeEach(async () => {
  stop()
  await endSession()
  await AsyncStorage.removeItem('vjud.avisos.lembrete')
  openWith()
  Object.assign(AppState, { currentState: 'active' })
  native.getDevicePushTokenAsync.mockResolvedValue({ type: 'ios', data: 'aa11' })
  native.getLastNotificationResponse.mockReturnValue(null)
  const subscription = { remove: jest.fn() }
  native.addNotificationResponseReceivedListener.mockReturnValue(subscription)
  native.addPushTokenListener.mockReturnValue(subscription)
  jest.mocked(Application.getIosPushNotificationServiceEnvironmentAsync).mockResolvedValue(null)
  setInFront(null)
  useLock.setState({ locked: false })
  asked = serve({
    [`PUT ${DEVICES}`]: true,
    [`DELETE ${DEVICES}`]: true,
    'GET /api/v1/notifications/stats': { unread_count: 0, total_count: 0 },
    'DELETE /api/v1/app/sessions/current': true
  })
})

afterAll(() => stop())

test('opening the app never asks the iPhone for permission', async () => {
  await start({ status: 'undetermined' })
  expect(native.requestPermissionsAsync).not.toHaveBeenCalled()
  expect(requests()).toEqual([])
  expect(await read(usePushInvitation)).toBe(true)
})

test('who already allowed them is registered, with the service of Apple that this app uses', async () => {
  await start()
  expect(asked).toMatchObject([
    { what: `PUT ${DEVICES}`, body: { token: 'aa11', environment: 'production' } }
  ])
  expect(await statusNow()).toBe('on')
})

test('a registration that never ended for who left does not keep who comes next from theirs', async () => {
  asked = serve({ [`PUT ${DEVICES}`]: () => new Promise(() => undefined) })
  await start()
  stop()
  await endSession()
  asked = serve({ [`PUT ${DEVICES}`]: true })
  await start()
  expect(requests()).toEqual([`PUT ${DEVICES}`])
  expect(await statusNow()).toBe('on')
})

test('an app made for development uses the test service', async () => {
  jest
    .mocked(Application.getIosPushNotificationServiceEnvironmentAsync)
    .mockResolvedValue('development')
  await start()
  expect(asked[0]?.body).toMatchObject({ environment: 'sandbox' })
})

test('nothing is registered where the server does not reach phones, nor with the session of the web', async () => {
  await start({ push: false })
  expect(await statusNow()).toBe('unavailable')
  stop()
  await start()
  asked.length = 0
  useSession.setState({
    credential: { kind: 'web', server: '', session: '', csrf: '', userId: 7, email: '' }
  })
  expect(await statusNow()).toBe('unavailable')
  expect(asked).toEqual([])
})

test('what the server offers may only be known after the start', async () => {
  await start({ push: false })
  expect(requests()).toEqual([])
  useSession.setState({ appInfo: { session: true, oidc: true, push: true } })
  await waitFor(() => expect(requests()).toEqual([`PUT ${DEVICES}`]))
})

test('turning them on asks the iPhone, and a refusal is only undone in its settings', async () => {
  await start({ status: 'undetermined' })
  native.requestPermissionsAsync.mockResolvedValue(permission('denied'))
  await allowPush()
  expect(await statusNow()).toBe('blocked')
  expect(requests()).toEqual([])

  native.requestPermissionsAsync.mockResolvedValue(permission('granted'))
  await allowPush()
  expect(await statusNow()).toBe('on')
  expect(requests()).toEqual([`PUT ${DEVICES}`])
})

test('turned off here, they stay off the next time the app opens', async () => {
  await start()
  await silencePush()
  expect(requests()).toEqual([`PUT ${DEVICES}`, `DELETE ${DEVICES}`])
  stop()
  await start()
  expect(requests()).toHaveLength(2)
  expect(await statusNow()).toBe('off')
})

describe('the notice over the conversations', () => {
  const TITLE = 'Não está recebendo notificações?'
  const button = (name: string) => screen.getByRole('button', { name })
  const DAY = 24 * 60 * 60_000

  /** notice opens the app again, as it is some days later, and tells whether the notice is there. */
  async function notice(status: string, days = 0) {
    stop()
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + days * DAY)
    await start({ status })
    now.mockRestore()
    await renderUi(<MissingPush />)
    return screen.queryByText(TITLE)
  }

  test('is not there while they arrive, nor while the server could not be told about the phone', async () => {
    expect(await notice('granted')).toBeNull()
    await screen.unmount()
    await endSession()
    asked = serve({
      [`PUT ${DEVICES}`]: () => {
        throw new Refusal(500, '')
      }
    })
    expect(await notice('granted')).toBeNull()
    expect(await statusNow()).toBe('off')
  })

  test('turns them on, and leaves', async () => {
    expect(await notice('undetermined')).toBeOnTheScreen()
    native.requestPermissionsAsync.mockResolvedValue(permission('granted'))
    await userEvent.press(button('Ativar notificações'))
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull())
    expect(await statusNow()).toBe('on')
  })

  test('refused in the iPhone, leads to its settings', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue()
    expect(await notice('denied')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
    await userEvent.press(button('Abrir Ajustes'))
    expect(openSettings).toHaveBeenCalled()
  })

  test('closed, stays away for a week', async () => {
    await notice('undetermined')
    await userEvent.press(button('Fechar'))
    expect(screen.queryByText(TITLE)).toBeNull()
    await screen.unmount()
    expect(await notice('undetermined', 6)).toBeNull()
    await screen.unmount()
    expect(await notice('undetermined', 8)).toBeOnTheScreen()
  })

  test('does not insist with who has just turned them off', async () => {
    await start()
    await silencePush()
    await renderUi(<MissingPush />)
    expect(screen.queryByText(TITLE)).toBeNull()
  })
})

test('a failure to turn them on is told', async () => {
  await start({ status: 'undetermined' })
  native.requestPermissionsAsync.mockResolvedValue(permission('granted'))
  native.getDevicePushTokenAsync.mockRejectedValue(new Error('no valid aps-environment'))
  await expect(allowPush()).rejects.toThrow('O iPhone não conseguiu ativar as notificações agora')
  expect(await statusNow()).toBe('off')
})

test('a new address of this phone goes to the server, and the same one does not go again', async () => {
  await start()
  const [onToken] = native.addPushTokenListener.mock.calls.at(-1)!
  onToken({ type: 'ios', data: 'aa11' })
  onToken({ type: 'ios', data: 'bb22' })
  await waitFor(() => expect(asked).toHaveLength(2))
  expect(asked[1]?.body).toMatchObject({ token: 'bb22' })
})

test('a touch opens the conversation at the message, and a court opens its list', async () => {
  await start()
  onFirstScreen()
  const [onTouch] = native.addNotificationResponseReceivedListener.mock.calls.at(-1)!
  onTouch(touch(CONVERSATION))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conversa/[uuid]',
    params: { uuid: 'abc', mensagem: 'm1' }
  })
  onTouch(touch('/viajud/intimacoes/eproc'))
  expect(router.dismissTo).toHaveBeenCalledWith(
    expect.objectContaining({ pathname: '/intimacoes' })
  )
  expect(native.clearLastNotificationResponse).toHaveBeenCalledTimes(2)
})

test('the touch that opened the app waits for the first screen, which would come over it', async () => {
  native.getLastNotificationResponse.mockReturnValue(touch(CONVERSATION))
  await start()
  expect(router.navigate).not.toHaveBeenCalled()
  onFirstScreen()
  expect(router.navigate).toHaveBeenCalledTimes(1)
  // Going back to that screen does not open it again.
  onFirstScreen()
  expect(router.navigate).toHaveBeenCalledTimes(1)
})

test('the bell, which is on the first screen, is what tells that it is there', async () => {
  native.getLastNotificationResponse.mockReturnValue(touch(CONVERSATION))
  await start()
  await renderUi(<Bell />)
  expect(router.navigate).toHaveBeenCalledTimes(1)
})

test('nothing opens behind the lock, only once it is gone', async () => {
  useLock.setState({ locked: true })
  native.getLastNotificationResponse.mockReturnValue(touch(CONVERSATION))
  await start()
  onFirstScreen()
  expect(router.navigate).not.toHaveBeenCalled()
  useLock.setState({ locked: false })
  expect(router.navigate).toHaveBeenCalledTimes(1)
})

test('with the app open there is no alert for the conversation on the screen', async () => {
  await start()
  const handler = native.setNotificationHandler.mock.calls.at(-1)![0]!
  const shows = async (url: string, title?: string) =>
    (await handler.handleNotification(notification(url, title))).shouldShowBanner
  expect(await shows(CONVERSATION)).toBe(true)
  setInFront('abc')
  expect(await shows(CONVERSATION)).toBe(false)
  expect(await shows('/inboxes/assigned/conversation/outra')).toBe(true)
})

test('of a court, only the new notices have a message of the app itself while it is connected', async () => {
  await start()
  const handler = native.setNotificationHandler.mock.calls.at(-1)![0]!
  const shows = async (title: string) =>
    (await handler.handleNotification(notification('/viajud/intimacoes/eproc', title)))
      .shouldShowBanner
  const news = ['1 nova intimação', '2 novas intimações']
  const others = [
    '2 prazos vencem hoje e 1 amanhã',
    'eproc (TJPR): intimações sem leitura',
    'eproc (TJPR): a lista voltou a ser lida'
  ]
  useConnection.setState({ connected: true })
  for (const title of news) expect(await shows(title)).toBe(false)
  for (const title of others) expect(await shows(title)).toBe(true)
  useConnection.setState({ connected: false })
  for (const title of [...news, ...others]) expect(await shows(title)).toBe(true)
})

test('signing out tells the server, and the iPhone stops listening whatever else fails', async () => {
  await start()
  native.dismissAllNotificationsAsync.mockRejectedValueOnce(new Error('not now'))
  asked = serve({
    [`DELETE ${DEVICES}`]: () => {
      throw new Refusal(500, '')
    }
  })
  await signOut()
  expect(requests()).toEqual([`DELETE ${DEVICES}`, 'DELETE /api/v1/app/sessions/current'])
  expect(native.unregisterForNotificationsAsync).toHaveBeenCalled()
  expect(native.dismissAllNotificationsAsync).toHaveBeenCalled()
  expect(useSession.getState().status).toBe('signedOut')
})
