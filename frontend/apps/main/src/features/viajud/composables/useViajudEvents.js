import { onBeforeUnmount, onMounted } from 'vue'
import { viajudEvents } from '../lib/events'

// A case being read or written sends many events a second; the screen asks the server at most this often.
const WAIT_MS = 500
// Back from another app after this long, a phone may have missed events with its connection asleep.
const AWAY_MS = 5000

/**
 * useViajudEvents runs `reload` when something it shows changed: the server's events, a reconnection,
 * an action on another screen, or coming back to the page.
 *
 * @param {(reason: { cases: Set<number>, lists: Set<string>, all: boolean }) => void} reload
 */
export function useViajudEvents(reload) {
  let timer = null
  let hiddenAt = 0
  let pending = { cases: new Set(), lists: new Set(), all: false }

  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = null
      const reason = pending
      pending = { cases: new Set(), lists: new Set(), all: false }
      reload(reason)
    }, WAIT_MS)
  }

  const onCases = (ids) => {
    ids.forEach((id) => pending.cases.add(Number(id)))
    schedule()
  }
  const onLists = (systems) => {
    systems.forEach((system) => pending.lists.add(system))
    schedule()
  }
  const onAll = () => {
    pending.all = true
    schedule()
  }
  const onVisibility = () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) onAll()
  }

  onMounted(() => {
    viajudEvents.on('processos', onCases)
    viajudEvents.on('listas', onLists)
    viajudEvents.on('reconnect', onAll)
    viajudEvents.on('refresh', onAll)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    viajudEvents.off('processos', onCases)
    viajudEvents.off('listas', onLists)
    viajudEvents.off('reconnect', onAll)
    viajudEvents.off('refresh', onAll)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
