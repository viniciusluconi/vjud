import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import * as Notifications from 'expo-notifications'
import { AppState, Platform } from 'react-native'
import { create } from 'zustand'

import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import { t } from '@/i18n'
import { openFromAnywhere } from '@/navigation/open'
import { routeOfWebPath } from '@/navigation/routes'
import { useConnection } from '@/realtime/socket'
import { onSignOut, useSession } from '@/session'
import { useLock } from '@/session/lock'
import type { SessionState } from '@/session/store'
import { conversationInFront } from '../atendimento/conversa/inFront'

// The notices on the iPhone itself. Apple gives this phone an address, which the server keeps with the session
// and uses for the kinds the person left on in the "push" channel. What comes says only the kind of notice.

interface PushState {
  /** What the person told the iPhone about the app's notifications. */
  permission: 'undetermined' | 'denied' | 'granted'
  /** The server knows this phone. */
  registered: boolean
  /** Turned off here, in the app. */
  muted: boolean
  /** The invitation to turn them on was already answered. */
  answered: boolean
  /** The iPhone already said what it allows, since the app was opened. */
  asked: boolean
  /** The notice over the conversations was closed, not long ago. */
  closed: boolean
}

const INITIAL: PushState = {
  permission: 'undetermined',
  registered: false,
  muted: false,
  answered: false,
  asked: false,
  closed: false
}

const MUTED_KEY = 'vjud.avisos.desligados'
const ANSWERED_KEY = 'vjud.avisos.convite'
const CLOSED_KEY = 'vjud.avisos.lembrete'
/** Closed, the notice over the conversations stays away for a week, as in the web. */
const CLOSED_FOR = 7 * 24 * 60 * 60_000
const DEVICES = '/api/v1/notifications/devices'

export const usePush = create<PushState>(() => INITIAL)

/** Only the app's own session has a phone, and only a server with Apple's key can reach it. */
const isAvailable = ({ appInfo, credential }: SessionState) =>
  appInfo?.push === true && credential?.kind === 'app'

export type PushStatus =
  /** The server does not send them to phones. */
  | 'unavailable'
  /** Refused in the iPhone's settings, the only place to change it. */
  | 'blocked'
  | 'off'
  | 'on'

export function usePushStatus(): PushStatus {
  const available = useSession(isAvailable)
  const { permission, registered } = usePush()
  if (!available) return 'unavailable'
  if (permission === 'denied') return 'blocked'
  return registered ? 'on' : 'off'
}

/** usePushInvitation tells whether to offer the notices to who was never asked. */
export function usePushInvitation() {
  const status = usePushStatus()
  const { permission, answered } = usePush()
  return status === 'off' && permission === 'undetermined' && !answered
}

/**
 * useMissingPush tells whether to say, over the conversations, that nothing arrives with the app closed. A phone the
 * server could not be told about right now is not one of these: it is tried again by itself.
 */
export function useMissingPush() {
  const available = useSession(isAvailable)
  const { asked, permission, muted, closed } = usePush()
  return available && asked && !closed && (permission !== 'granted' || muted)
}

// ---------------------------------------------------------------- this phone's address

/** The address the server has. */
let known = ''

// Without a connection to Apple the iPhone gives no answer at all.
const APPLE_MS = 20_000

async function register() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(reject, APPLE_MS)
  })
  let token: string
  try {
    token = String((await Promise.race([Notifications.getDevicePushTokenAsync(), late])).data)
  } catch {
    throw new ApiError('server', t('app.push.failed'))
  } finally {
    clearTimeout(timer)
  }
  await send(token)
}

async function send(token: string) {
  const environment = await Application.getIosPushNotificationServiceEnvironmentAsync()
  await api.put(DEVICES, {
    token,
    // Null in what comes from the App Store and from TestFlight, which use Apple's real service.
    environment: environment === 'development' ? 'sandbox' : 'production'
  })
  known = token
  usePush.setState({ registered: true })
}

let syncing: Promise<void> | null = null

/** sync tells the server about this phone when the person allows it and the server does not know yet. */
const sync = () =>
  (syncing ??= (async () => {
    const { status } = await Notifications.getPermissionsAsync()
    usePush.setState({ permission: status, asked: true })
    const { muted, registered } = usePush.getState()
    if (status !== 'granted' || muted || registered || !isAvailable(useSession.getState())) return
    await register()
  })()
    // It is done again when the app comes back.
    .catch(() => undefined)
    .finally(() => (syncing = null)))

/** allowPush asks the iPhone, the first time, and turns the notices on. */
export async function allowPush() {
  const { status } = await Notifications.requestPermissionsAsync()
  usePush.setState({ permission: status })
  answerInvitation()
  if (status !== 'granted') return
  await AsyncStorage.removeItem(MUTED_KEY)
  usePush.setState({ muted: false })
  await syncing
  if (!usePush.getState().registered) await register()
}

/** silencePush turns them off on this phone only. */
export async function silencePush() {
  await api.delete(DEVICES)
  await AsyncStorage.setItem(MUTED_KEY, '1')
  known = ''
  usePush.setState({ registered: false, muted: true })
  closeMissingPush()
}

/** closeMissingPush puts the notice over the conversations away for some time. */
export function closeMissingPush() {
  usePush.setState({ closed: true })
  void AsyncStorage.setItem(CLOSED_KEY, String(Date.now()))
}

export function answerInvitation() {
  usePush.setState({ answered: true })
  void AsyncStorage.setItem(ANSWERED_KEY, '1')
}

// ---------------------------------------------------------------- what arrives and what is touched

/** The web's address of what it is about, which the server puts beside Apple's own fields. */
function urlOf({ request: { trigger } }: Notifications.Notification) {
  const payload =
    trigger && 'type' in trigger && trigger.type === 'push' ? trigger.payload : undefined
  return typeof payload?.url === 'string' ? payload.url : ''
}

/** How the server writes that court notices arrived ("2 novas intimações"). */
const NEW_NOTICES = /^\d+ novas? intimaç/

/** isTold says whether the app, open, already shows what a notice is about. */
function isTold(notification: Notifications.Notification) {
  const open = conversationInFront()
  if (open && urlOf(notification).includes(open)) return true
  // They have their own message inside the app, while it is connected. What else is said of a court has not: the
  // deadlines of the day, or a list that stopped being read.
  const { title } = notification.request.content
  return NEW_NOTICES.test(title ?? '') && useConnection.getState().connected
}

const handleNotification = async (notification: Notifications.Notification) => {
  const show = !isTold(notification)
  return {
    shouldShowBanner: show,
    shouldShowList: show,
    shouldPlaySound: show,
    shouldSetBadge: true
  }
}

/** What was touched, until it can be opened. */
let waiting = ''
/** The app is past its opening, on a screen of its own. */
let started = false

function openWaiting() {
  // Nothing opens behind the lock. And while the app is on its way to the first screen, that one would take the
  // place of this.
  if (!waiting || !started || AppState.currentState !== 'active' || useLock.getState().locked)
    return
  const route = routeOfWebPath(waiting)
  waiting = ''
  if (route) openFromAnywhere(route)
}

/** onFirstScreen opens what was touched to open the app. Every tab calls it when it is the one on the screen. */
export function onFirstScreen() {
  started = true
  openWaiting()
}

function touch({ notification }: Notifications.NotificationResponse) {
  // It would open again the next time someone signs in.
  Notifications.clearLastNotificationResponse()
  waiting = urlOf(notification)
  openWaiting()
}

/**
 * watchPush keeps this phone's address with the server and opens what is touched, also when the touch is what
 * opened the app. It must start after the lock, which decides first when the app comes back.
 */
export function watchPush() {
  if (Platform.OS !== 'ios') return () => {}
  Notifications.setNotificationHandler({ handleNotification })
  const subscriptions = [
    Notifications.addNotificationResponseReceivedListener(touch),
    // Apple may change the address while the app is open.
    Notifications.addPushTokenListener(({ data }) => {
      if (known && data !== known) void send(String(data)).catch(() => undefined)
    }),
    AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      openWaiting()
      void sync()
    })
  ]
  const stops = [
    useLock.subscribe(openWaiting),
    // What the server offers is only known a little after the start.
    useSession.subscribe(({ appInfo }, before) => {
      if (appInfo !== before.appInfo) void sync()
    })
  ]
  const opened = Notifications.getLastNotificationResponse()
  if (opened) touch(opened)
  void AsyncStorage.multiGet([MUTED_KEY, ANSWERED_KEY, CLOSED_KEY]).then(
    ([muted, answered, closed]) => {
      usePush.setState({
        muted: Boolean(muted?.[1]),
        answered: Boolean(answered?.[1]),
        closed: Date.now() - Number(closed?.[1] ?? 0) < CLOSED_FOR
      })
      return sync()
    }
  )
  return () => {
    subscriptions.forEach((subscription) => subscription.remove())
    stops.forEach((stop) => stop())
  }
}

onSignOut(async () => {
  if (known) await api.delete(DEVICES, undefined, { timeout: 5000 })
}, 'before')

onSignOut(async () => {
  known = ''
  waiting = ''
  started = false
  syncing = null
  usePush.setState(INITIAL, true)
  if (Platform.OS !== 'ios') return
  // Each one is done even when another fails.
  await Promise.allSettled([
    // Without a connection the server was not told, and would go on: the iPhone itself stops listening.
    Notifications.unregisterForNotificationsAsync(),
    // What is on the iPhone's own list is about the work of who left.
    Notifications.dismissAllNotificationsAsync()
  ])
})
