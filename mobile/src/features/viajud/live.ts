import { AppState } from 'react-native'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { openFromAnywhere } from '@/navigation/open'
import { routes } from '@/navigation/routes'
import { events, type ServerEvents } from '@/realtime/events'
import { can } from '@/session/store'
import { toast } from '@/ui/toast'
import { viajudKeys } from './courts'

// A case being read or written sends many events a second; the screens ask the server at most this often.
const WAIT_MS = 500
// Back from another app after this long, the phone may have missed events with its connection asleep.
const AWAY_MS = 5000
const NEWS_MS = 12_000

let timer: ReturnType<typeof setTimeout> | undefined
const pending = new Map<string, readonly unknown[]>()

function reload(...keys: (readonly unknown[])[]) {
  keys.forEach((key) => pending.set(key.join('/'), key))
  timer ??= setTimeout(flush, WAIT_MS)
}

function flush() {
  timer = undefined
  for (const [name, queryKey] of pending) {
    // An answer already on its way may have left before the change: it is asked for again when it arrives.
    if (queryClient.isFetching({ queryKey })) continue
    pending.delete(name)
    void queryClient.invalidateQueries({ queryKey })
  }
  if (pending.size) reload()
}

const { state, home, queues, casePages, openCases } = viajudKeys

/**
 * refreshViajud reads again what the open screens show, after an action. Only the screen in view asks; the
 * others do it when they come back.
 */
export const refreshViajud = () => reload(state, home, queues, casePages, openCases)

// New court notices are told on any screen, with a way to see them.
function onNews({ sistema: system, nome: name, quantidade: count }: ServerEvents['viajud_novas']) {
  if (!count || !can('viajud:read')) return
  toast.success(t('viajud.newNotices', { count, court: name || system }, count), {
    label: t('viajud.action.see'),
    duration: NEWS_MS,
    onPress: () => openFromAnywhere(routes.notices(system, 'novas'))
  })
}

/** watchViajud keeps the Viajud screens up to date while the person is signed in. */
export function watchViajud() {
  const onCases = ({ ids }: { ids: number[] }) =>
    reload(home, queues, casePages, ...ids.map((id) => viajudKeys.case(Number(id))))
  // New notices of a case are only announced by the list they came on.
  const onLists = () => reload(home, queues, casePages, openCases)

  let leftAt = 0
  const app = AppState.addEventListener('change', (next) => {
    if (next === 'background') leftAt = Date.now()
    else if (next === 'active' && leftAt) {
      if (Date.now() - leftAt > AWAY_MS) refreshViajud()
      leftAt = 0
    }
  })
  events.on('viajud_processos', onCases)
  events.on('viajud_listas', onLists)
  events.on('viajud_novas', onNews)
  events.on('reconnected', refreshViajud)
  return () => {
    clearTimeout(timer)
    timer = undefined
    pending.clear()
    app.remove()
    events.off('viajud_processos', onCases)
    events.off('viajud_listas', onLists)
    events.off('viajud_novas', onNews)
    events.off('reconnected', refreshViajud)
  }
}
