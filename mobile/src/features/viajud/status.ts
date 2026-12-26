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

// How current the courts' lists are, in words: on the home and over a court's list.

export interface Status {
  text: string
  busy?: boolean
  color?: 'destructive' | 'warningText'
  /** Said after it, such as when the list is read next. */
  more?: string
}

const sentences = (...texts: string[]) => texts.filter(Boolean).join(' · ')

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
  const isSilent = known.length > 0 && known.every((list) => listState(list) === 'silent')
  const read = isSilent ? known : withAccess(courts)
  if (!read.length) return null
  // The oldest: the summary is only as current as the list read longest ago.
  const [oldest] = sortInstants(read.map((list) => list.atualizado_em))
  const readAt = oldest ? t('viajud.list.allReadAt', { when: when(oldest, today) }) : ''
  if (isSilent) return { color: 'warningText', text: t('viajud.list.silent'), more: readAt }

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
 * listStatus says how current the list of a court is, when it is read next and what went wrong. `access` means
 * that the access to the court has to be registered or fixed, which is done on the web.
 */
export function listStatus(
  list: CourtList,
  system: string,
  { canWrite }: { canWrite: boolean },
  today: Date
): Status & { access?: boolean; warnings: string[] } {
  const { avisos: warnings, atualizado_em: at, tentativa_em: tried, navegador: browser } = list
  const next = nextReading([list], today)
  // What went wrong leaves the list as it was then.
  const lastRead = at ? t('viajud.list.summary.lastRead', { when: when(at, today) }) : ''
  // The first warning is the reason of a reading that failed or came incomplete.
  const [reason, ...others] = warnings
  switch (listState(list)) {
    case 'silent':
      return { color: 'warningText', text: t('viajud.list.silent'), more: lastRead, warnings }
    case 'missing':
      return { access: true, text: t('viajud.list.missing', { system }), warnings }
    case 'reading': {
      const progress = cleanProgress(browser?.mensagem)
      const text = `${t('viajud.list.reading', { system })} ${progress}`.trim()
      return { busy: true, text, warnings }
    }
    case 'suspended': {
      const text = browser?.suspenso?.mensagem ?? ''
      return { color: 'destructive', access: true, text, more: lastRead, warnings }
    }
    case 'queued':
      return { busy: true, text: t('viajud.list.queued', { system }), warnings }
    case 'failed': {
      const text = t('viajud.list.failed', { reason: reason || t('viajud.list.failedTryAgain') })
      return { color: 'destructive', text, more: sentences(lastRead, next), warnings: [] }
    }
    case 'partial': {
      const text = t('viajud.list.partial', {
        when: when(tried, today),
        reason: reason || t('viajud.list.partialUnknown')
      })
      return { color: 'warningText', text, more: sentences(lastRead, next), warnings: others }
    }
    case 'unread':
      // Who only reads does not have the button this text tells to use.
      return {
        text: t(canWrite ? 'viajud.list.unread' : 'viajud.list.summary.unread'),
        warnings
      }
    // A state the web got after this screen was written also comes here: how old the list is remains true.
    case 'read':
    default: {
      const text = at
        ? t('viajud.list.readAt', { system, when: when(at, today) })
        : t('viajud.list.summary.unread')
      return { text, more: next, warnings }
    }
  }
}
