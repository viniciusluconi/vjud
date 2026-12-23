import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { serverNow } from '@/api/client'
import { errorMessage, isApiError } from '@/api/errors'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { isOnline } from '@/realtime/network'
import { useLock } from '@/session/lock'
import { can, useSession } from '@/session/store'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { refreshViajud } from '../live'

// The orders to a court: filing a petition and waiving a deadline. None of them can be undone, so each leaves
// the phone once, by the touch on the last button of its review. Nothing sends it again: not an error, not the
// connection coming back, not the app opening again.

const PATHS = {
  projudiFiling: '/protocolo/projudi',
  eprocFiling: '/protocolo/eproc',
  projudiWaiver: '/renuncia/projudi',
  eprocWaiver: '/renuncia/eproc'
} as const

export type OrderKind = keyof typeof PATHS

export const isWaiver = (kind: OrderKind) => kind === 'projudiWaiver' || kind === 'eprocWaiver'

/** What the web says after an order that did not end well. */
export const checkFirst = (kind: OrderKind) =>
  t(isWaiver(kind) ? 'viajud.waiver.checkBeforeRetry' : 'viajud.filing.checkBeforeRetry')

/** What is said of an order without an answer where there is no room to show its cases. */
const inDoubt = (kind: OrderKind) => `${t('app.court.unknown')} ${checkFirst(kind)}`

/**
 * wasRefused tells that nothing was done: the server said no, or the request never left the phone. After any
 * other failure the result is not known. A server error is one of them: it also comes when the order was
 * accepted and only its confirmation was lost.
 */
export const wasRefused = (error: unknown) =>
  isApiError(error) && !error.uncertain && error.kind !== 'server'

// ---------------------------------------------------------------- an order without an answer

/** A case of an order. */
export interface OrderCase {
  id: number
  numero?: string | null
  /** The notice being waived, on Projudi. */
  chave?: string
}

interface KeptOrder {
  kind: OrderKind
  ids: number[]
  chave?: string
  /** The office it was sent from. In another one the same `userId` is someone else, and the same `ids` other cases. */
  server?: string
  userId?: number
  /** When it left, by the server's clock. */
  since: number
}

// Kept on the phone while there is no answer, so that an app closed in the middle can tell when it opens again.
// It only says which cases they are, never what was being sent.
const KEY = 'vjud.pedido'

/** Whose order it is. The session may be another by the time it ends. */
type Who = Pick<KeptOrder, 'kind' | 'server' | 'userId' | 'since'>

function me() {
  const { credential, agent } = useSession.getState()
  return { server: credential?.server, userId: agent?.id }
}

function keepOrder(cases: OrderCase[], who: Who) {
  const order: KeptOrder = { ...who, ids: cases.map(({ id }) => id), chave: cases[0]?.chave }
  return AsyncStorage.setItem(KEY, JSON.stringify(order)).catch(() => undefined)
}

/** The order the app was closed in the middle of. */
let found: KeptOrder | null = null

export function forgetOrder() {
  found = null
  return AsyncStorage.removeItem(KEY).catch(() => undefined)
}

/** unansweredSince is when the order the app itself found left. A link from outside cannot say that there is one. */
export const unansweredSince = (kind: OrderKind, ids: number[]) =>
  found?.kind === kind && found.ids.join() === ids.join() ? found.since : undefined

/** showUnanswered opens the situation of an order the app was closed in the middle of. */
export async function showUnanswered() {
  const saved = await AsyncStorage.getItem(KEY)
  if (!saved) return
  const order = JSON.parse(saved) as KeptOrder
  const { server, userId } = me()
  if (order.server !== server || order.userId !== userId) return
  found = order
  const { kind, ids, chave } = order
  if (can('viajud:file')) {
    return router.navigate({
      pathname: PATHS[kind],
      params: { ids: ids.join(','), chave, semResposta: '1' }
    })
  }
  // Who may no longer file is told once, and still reads the case.
  void forgetOrder()
  toast.warning(inDoubt(kind))
  if (can('viajud:read') && ids[0]) router.navigate(routes.case(ids[0], 'intimacoes'))
}

// ---------------------------------------------------------------- sending

/** How an order that got its answers ended. */
export interface Ending {
  tone: 'success' | 'warning' | 'error'
  notice: string
  /** Shows on the screen what the notice cannot say: the cases that did not go. */
  stay?: () => void
  /** The cases whose request had no answer. */
  unanswered?: OrderCase[]
}

/** How an order ended when its only request failed. */
export type Failure = { refused: string } | { unanswered: OrderCase[]; since: number }

/** useClose closes the screen it is called from, even with another one over it. */
export function useClose() {
  const navigation = useNavigation()
  return () =>
    navigation.dispatch({
      type: 'POP',
      payload: { count: 1 },
      target: navigation.getState()?.key
    })
}

/** useOrder sends the order of one review, once, and tells how it ended. */
export function useOrder(kind: OrderKind) {
  const closeScreen = useClose()
  const sent = useRef(false)
  const gone = useRef(false)
  const [sending, setSending] = useState(false)
  const [changes, setChanges] = useState(0)
  const [failure, setFailure] = useState<Failure | null>(null)

  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])

  // While the order is on its way the screen stays, and what was filled in is not lost without asking.
  const allowLeaving = usePreventRemove(sending || changes > 0, ({ repeat }) => {
    if (sending) return
    void confirm({
      title: t('app.court.leaveTitle'),
      description: t('app.court.leaveDescription'),
      action: t('app.court.leave'),
      cancel: t('app.court.stay'),
      variant: 'destructive'
    }).then((sure) => {
      if (!sure) return
      setChanges(0)
      repeat()
    })
  })

  const settle = () => {
    setSending(false)
    setChanges(0)
  }

  const fail = (error: unknown, cases: OrderCase[], since: number) => {
    const refused = wasRefused(error)
    if (refused) void forgetOrder()
    const text = refused ? `${errorMessage(error)} ${checkFirst(kind)}` : inDoubt(kind)
    // The session ended, and the screen goes with it: only a notice is still read over the sign-in.
    if (gone.current || (isApiError(error) && error.kind === 'unauthorized')) toast.error(text)
    if (gone.current) return
    settle()
    setFailure(refused ? { refused: text } : { unanswered: cases, since })
    haptics.error()
  }

  const finish = ({ tone, notice, stay, unanswered = [] }: Ending, who: Who) => {
    if (unanswered.length) void keepOrder(unanswered, who)
    else void forgetOrder()
    if (stay && !gone.current) {
      settle()
      stay()
      haptics.warning()
      return
    }
    if (unanswered.length) toast.error(inDoubt(kind))
    else toast[tone](notice)
    if (gone.current) return
    settle()
    allowLeaving()
    closeScreen()
  }

  return {
    sending,
    failure,
    /** How many times something was filled in. */
    changes,
    touch: () => setChanges((count) => count + 1),
    close: closeScreen,
    /**
     * Sends the order of these cases. Only the first call does anything. An order made of several requests asks
     * `isWatched` before each one after the first: whoever touched the button is still there to see it leave.
     */
    send: async (
      cases: OrderCase[],
      request: (order: { since: number; isWatched: () => boolean }) => Promise<Ending>
    ) => {
      if (sent.current) return
      if (!isOnline()) return toast.error(t('app.error.offline'))
      // Set at once, not at the next drawing: a second touch in the same instant finds it sent.
      sent.current = true
      setSending(true)
      const since = serverNow()
      const { credential } = useSession.getState()
      const who = { kind, ...me(), since }
      let left = false
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'background') left = true
      })
      const isWatched = () =>
        !gone.current &&
        !left &&
        !useLock.getState().locked &&
        useSession.getState().credential === credential
      await keepOrder(cases, who)
      const ending = await request({ since, isWatched }).catch((error: unknown) =>
        fail(error, cases, since)
      )
      app.remove()
      if (ending) finish(ending, who)
      refreshViajud()
    }
  }
}
