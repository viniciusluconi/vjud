import type { CourtList } from '@/api/types/viajud'
import { t } from '@/i18n'
import {
  automaticReading,
  cleanProgress,
  listIsBusy,
  listState,
  sortInstants
} from '@/shared/viajud'
import type { Courts } from './courts'
import { upcoming, when } from './format'

// How current the courts' lists are, in words: on the home, for each court and over a court's list.

export interface Status {
  text: string
  busy?: boolean
  color?: 'destructive' | 'warning600'
  /** Said after it, such as when the list is read next. */
  more?: string
}

/**
 * outOfReach tells that what reads the courts did not answer the server. The list is the last one known, and
 * nothing says whether the court has an access: the web takes it for one without.
 */
const outOfReach = (list: CourtList | undefined) => list?.navegador === null

const lost = (more: string): Status => ({
  color: 'warning600',
  text: t('app.viajud.outOfReach'),
  more
})

function nextReading(lists: CourtList[], today: Date) {
  const next = automaticReading(lists)
  if (next === 'off') return t('viajud.list.automaticOff')
  return next ? t('viajud.list.automaticAt', { when: upcoming(next, today) }) : ''
}

const listsOf = ({ activeDesks, originsOf, lists }: Courts) =>
  activeDesks
    .flatMap(({ id }) => originsOf(id))
    .map((id) => lists[id])
    .filter((list) => list !== undefined)

const withAccess = (courts: Courts) => listsOf(courts).filter((list) => list.navegador?.configurado)

/** everyListIsBusy: there is nothing to ask for while all of them are being read or wait their turn. */
export function everyListIsBusy(courts: Courts) {
  const lists = withAccess(courts)
  return lists.length > 0 && lists.every(listIsBusy)
}

/** homeStatus says how current the numbers of the home are. Null while nothing is known about the lists. */
export function homeStatus(courts: Courts, today: Date): Status | null {
  const { activeDesks, originsOf, nameOf, lists } = courts
  const known = listsOf(courts)
  // The oldest: the summary is only as current as the list read longest ago.
  const [oldest] = sortInstants(known.map((list) => list.atualizado_em))
  const readAt = oldest ? t('viajud.list.allReadAt', { when: when(oldest, today) }) : ''
  if (known.length && known.every(outOfReach)) return lost(readAt)

  const read = withAccess(courts)
  if (!read.length) return null
  const more = nextReading(read, today)
  const reading = activeDesks.find(({ id }) =>
    originsOf(id).some((origin) => lists[origin]?.atualizando)
  )
  if (reading) {
    return { busy: true, text: t('viajud.list.reading', { system: nameOf(reading.id) }), more }
  }
  if (read.some((list) => list.auto.na_fila)) {
    return { busy: true, text: t('viajud.list.allQueued'), more }
  }
  return { text: readAt || t('viajud.list.noneRead'), more }
}

/**
 * courtStatus says in a few words how the list of a court is, with the reason of a failure in `more`. Null
 * while it is not known.
 */
export function courtStatus(
  id: string,
  { originsOf, lists }: Courts,
  today: Date
): (Status & { next?: string }) | null {
  const list = lists[id]
  if (!list) return null
  const readAt = when(list.atualizado_em, today)
  if (outOfReach(list)) {
    const more = readAt && t('viajud.list.summary.read', { when: readAt })
    return { color: 'warning600', text: t('app.viajud.list.outOfReach'), more }
  }
  // An appeal court's reading counts for the list it comes on.
  const states = originsOf(id).map((origin) => listState(lists[origin]))
  const busy = (['reading', 'queued'] as const).find((state) => states.includes(state))
  if (busy) return { busy: true, text: t(`viajud.list.summary.${busy}`) }

  const next = upcoming(list.auto.proxima_auto, today)
  switch (states[0]) {
    case 'suspended': {
      const text = t('viajud.list.summary.suspended')
      return { color: 'destructive', text, more: list.navegador?.suspenso?.mensagem }
    }
    case 'failed': {
      // The server only says when the last good reading was, which is not when it failed.
      const text = t('viajud.list.summary.failed', { when: '' }).trim()
      return { color: 'destructive', text, more: list.avisos[0], next }
    }
    case 'read':
      return { text: t('viajud.list.summary.read', { when: readAt }), next }
    case 'missing':
      return { text: t('viajud.list.summary.missing') }
    default:
      return { text: t('viajud.list.summary.unread'), next }
  }
}

/**
 * listStatus says how current the list of a court is, when it is read next and what went wrong. `access` means
 * that the access to the court has to be registered or fixed, which is done on the web.
 */
export function listStatus(
  list: CourtList,
  system: string,
  { canWrite }: { canWrite: boolean },
  today: Date
): Status & { access?: boolean; warnings: string[] } {
  const { avisos: warnings, atualizado_em: at, navegador: browser } = list
  const readAt = at ? t('viajud.list.readAt', { system, when: when(at, today) }) : ''
  if (outOfReach(list)) return { ...lost(readAt), warnings }
  const more = nextReading([list], today)
  switch (listState(list)) {
    case 'missing':
      return { access: true, text: t('viajud.list.missing', { system }), warnings }
    case 'reading': {
      const progress = cleanProgress(browser?.mensagem)
      const text = `${t('viajud.list.reading', { system })} ${progress}`.trim()
      return { busy: true, text, warnings }
    }
    case 'suspended': {
      const text = browser?.suspenso?.mensagem ?? ''
      return { color: 'destructive', access: true, text, warnings }
    }
    case 'queued':
      return { busy: true, text: t('viajud.list.queued', { system }), warnings }
    case 'failed': {
      // The first warning is the reason of the failure.
      const reason = warnings[0] || t('viajud.list.failedTryAgain')
      const text = t('viajud.list.failed', { reason })
      return { color: 'destructive', text, more, warnings: [] }
    }
    case 'read':
      return { text: readAt, more, warnings }
    case 'unread':
      // Who only reads does not have the button this text tells to use.
      return {
        text: t(canWrite ? 'viajud.list.unread' : 'viajud.list.summary.unread'),
        warnings
      }
  }
}
