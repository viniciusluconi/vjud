import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import { errorMessage, isApiError } from '@/api/errors'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { isOnline } from '@/realtime/network'
import { useSession } from '@/session/store'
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
  userId?: number
}

// Kept on the phone while there is no answer, so that an app closed in the middle can tell when it opens again.
// It only says which cases they are, never what was being sent.
const KEY = 'vjud.pedido'

function keepOrder(kind: OrderKind, cases: OrderCase[]) {
  const order: KeptOrder = {
    kind,
    ids: cases.map(({ id }) => id),
    chave: cases[0]?.chave,
    userId: useSession.getState().agent?.id
  }
  return AsyncStorage.setItem(KEY, JSON.stringify(order)).catch(() => undefined)
}

export const forgetOrder = () => AsyncStorage.removeItem(KEY).catch(() => undefined)

/** showUnanswered opens the situation of an order the app was closed in the middle of. */
export async function showUnanswered() {
  const saved = await AsyncStorage.getItem(KEY)
  if (!saved) return
  const { kind, ids, chave, userId } = JSON.parse(saved) as KeptOrder
  if (userId !== useSession.getState().agent?.id) return
  router.push({ pathname: PATHS[kind], params: { ids: ids.join(','), chave, semResposta: '1' } })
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
export type Failure = { refused: string } | { unanswered: OrderCase[] }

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

  const fail = (error: unknown, cases: OrderCase[]) => {
    const refused = wasRefused(error)
    if (refused) void forgetOrder()
    const text = `${refused ? errorMessage(error) : t('app.court.unknown')} ${checkFirst(kind)}`
    // The session ended meanwhile, and the screen with it.
    if (gone.current) return toast.error(text)
    settle()
    setFailure(refused ? { refused: text } : { unanswered: cases })
    haptics.error()
  }

  const finish = ({ tone, notice, stay, unanswered = [] }: Ending) => {
    if (unanswered.length) void keepOrder(kind, unanswered)
    else void forgetOrder()
    if (stay && !gone.current) {
      settle()
      stay()
      haptics.warning()
      return
    }
    toast[tone](notice)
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
    /** Sends the order of these cases. Only the first call does anything. */
    send: async (cases: OrderCase[], request: () => Promise<Ending>) => {
      if (sent.current) return
      if (!isOnline()) return toast.error(t('app.error.offline'))
      // Set at once, not at the next drawing: a second touch in the same instant finds it sent.
      sent.current = true
      setSending(true)
      await keepOrder(kind, cases)
      const ending = await request().catch((error: unknown) => fail(error, cases))
      if (ending) finish(ending)
      refreshViajud()
    }
  }
}
