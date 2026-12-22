import { isApiError } from '@/api/errors'
import type { ProcessMode, ViajudCase } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { hasPetition } from '@/shared/viajud'
import { confirm } from '@/ui/menus'
import { toast } from '@/ui/toast'
import { downloadZip, fileCases, reportFailure } from '../actions'
import { refreshViajud } from '../live'
import { clearSelection } from './desk'

// One action on the selected cases of a list, all of one court. What asks first for one case asks once for all.

export type BulkAction = ProcessMode | 'protocolar' | 'zip' | 'reservar' | 'liberar'

/** Downloading only the files takes a ready petition out of its case until another version is written. */
function confirmFetchOnly(items: ViajudCase[]) {
  const ready = items.filter(hasPetition).length
  return (
    !ready ||
    confirm({
      title: t('app.case.fetchOnly.title'),
      description: t('app.viajud.bulk.fetchOnly', { count: ready }, ready),
      action: t('viajud.action.fetchOnly')
    })
  )
}

async function processAll(items: ViajudCase[], mode: ProcessMode) {
  if (mode === 'coletar' && !(await confirmFetchOnly(items))) return false
  const {
    enfileirados: queued,
    bloqueados: held,
    ignorados: ignored
  } = await viajudApi.processCases({ ids: items.map(({ id }) => id), modo: mode })
  const texts = [t('viajud.toast.queued', { count: queued.length }, queued.length)]
  if (held.length) texts.push(t('viajud.toast.withOthers', { count: held.length }))
  if (ignored.length) texts.push(t('viajud.toast.running', { count: ignored.length }))
  toast[queued.length ? 'success' : 'warning'](texts.join(' '))
  return true
}

function confirmRelease(items: ViajudCase[]) {
  const running = items.filter((item) => item.prazo_correndo).length
  return (
    !running ||
    confirm({
      title: t('viajud.confirm.release.title'),
      description: t('app.viajud.bulk.releaseRunning', { count: running }, running),
      action: t('viajud.action.release'),
      variant: 'destructive'
    })
  )
}

/** changeOwners goes one by one: each case may have changed hands since the list was drawn. */
async function changeOwners(items: ViajudCase[], reserving: boolean, userId: number) {
  const owner = reserving ? null : userId
  const targets = items.filter((item) => (item.bloqueado_por ?? null) === owner)
  if (!reserving && !(await confirmRelease(targets))) return false
  let done = 0
  let lost: unknown = null
  for (const { id } of targets) {
    try {
      await (reserving ? viajudApi.takeCase(id, owner) : viajudApi.releaseCase(id, owner))
      done++
    } catch (error) {
      // Refused, it counts as not done: the list, read again, shows who holds it. When the server does not
      // answer, the others would only wait in vain.
      if (isApiError(error) && error.status) continue
      lost = error
      break
    }
  }
  if (done || !lost) {
    const text = t(reserving ? 'viajud.toast.reservedMany' : 'viajud.toast.releasedMany', {
      done,
      total: targets.length
    })
    toast[done === targets.length ? 'success' : 'warning'](text)
  }
  if (lost) throw lost
  return true
}

/** runBulk does an action on the selected cases. It ends when the action has ended. */
export async function runBulk(action: BulkAction, items: ViajudCase[], userId: number) {
  const ids = items.map(({ id }) => id)
  // The review shows why each case left out is not sent.
  if (action === 'protocolar') return fileCases(ids, items[0]?.sistema ?? '')
  const changesOwner = action === 'reservar' || action === 'liberar'
  try {
    if (action === 'zip') return await downloadZip(ids)
    const done = await (changesOwner
      ? changeOwners(items, action === 'reservar', userId)
      : processAll(items, action))
    if (!done) return
    clearSelection()
    refreshViajud()
  } catch (error) {
    reportFailure(error, t('viajud.filing.checkBeforeRetry'))
    // Some of them may have changed before the failure.
    if (changesOwner) refreshViajud()
  }
}
