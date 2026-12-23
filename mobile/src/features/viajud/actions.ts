import { router } from 'expo-router'
import { Keyboard } from 'react-native'

import { isApiError, isUncertain, type ApiError } from '@/api/errors'
import { failureText } from '@/api/failure'
import type {
  FilingRecord,
  ProcessMode,
  SettleBody,
  ViajudCase,
  WaiverRecord
} from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { shareBytes } from '@/features/arquivos/files'
import { t, tAny } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import {
  hasPetition,
  isEproc,
  type CaseAction,
  type CaseActionId,
  type CaseTab
} from '@/shared/viajud'
import { confirm, confirmWithText } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { toast } from '@/ui/toast'
import { refreshViajud } from './live'

// What the screens do with a case, in one place for the lists and the case page. Which actions a case takes is
// decided by the web's own rule (caseActions).

// The lock shows how the case is now: open while nobody holds it, closed while someone does.
export const ACTION_ICONS: Record<CaseActionId, IconName> = {
  gerar: 'edit-document-outline-rounded',
  analisar: 'find-in-page-outline-rounded',
  coletar: 'note-add-outline-rounded',
  protocolar: 'draw-outline-rounded',
  renunciar: 'event-busy-outline-rounded',
  zip: 'download-outline-rounded',
  copiar: 'content-copy-outline-rounded',
  reservar: 'lock-open-right-outline-rounded',
  liberar: 'lock-outline-rounded',
  assumir: 'lock-outline-rounded',
  cancelar: 'stop-circle-outline-rounded',
  conferir: 'fact-check-outline-rounded',
  ver: 'visibility-outline-rounded'
}

const MODE_TOASTS = {
  coletar: 'viajud.toast.queuedFetch',
  gerar: 'viajud.toast.queuedGenerate',
  analisar: 'viajud.toast.queuedGenerate'
} as const

/**
 * reportFailure tells why something asked of the server was not done. Without an answer it may have been done, so
 * the person is told to look first, at the case as it is now.
 */
export function reportFailure(error: unknown, check = t('viajud.waiver.checkBeforeRetry')) {
  toast.error(failureText(error, check))
  if (isUncertain(error)) refreshViajud()
}

export function openCase(id: number, tab?: CaseTab) {
  // Found by a search, the case would open under the keyboard.
  Keyboard.dismiss()
  router.navigate(routes.case(id, tab))
}

/** fileCases opens the review of a filing. Nothing is sent before its last button. */
export function fileCases(ids: number[], system: string) {
  if (ids.length) router.navigate(isEproc(system) ? routes.fileEproc(ids) : routes.fileProjudi(ids))
}

export const downloadZip = async (ids: number[]) => {
  const { bytes } = await viajudApi.downloadZip(ids)
  await shareBytes(bytes, t('viajud.zipName'))
}

async function processOne(item: ViajudCase, mode: ProcessMode, orientation?: string) {
  const { enfileirados, bloqueados, ignorados } = await viajudApi.processCases({
    ids: [item.id],
    modo: mode,
    ...(orientation === undefined ? {} : { orientacao: orientation })
  })
  if (enfileirados.length) toast.success(t(MODE_TOASTS[mode]))
  else if (bloqueados[0]) toast.error(t('viajud.toast.lockedBy', { name: bloqueados[0].por }))
  else if (ignorados[0]?.motivo) toast.info(ignorados[0].motivo)
  else toast.info(t('viajud.toast.alreadyRunning'))
}

/** Downloading only the files takes a ready petition out of its case until another version is written. */
export async function confirmFetchOnly(items: ViajudCase[]) {
  const ready = items.filter(hasPetition).length
  return (
    !ready ||
    confirm({
      title: t('app.case.fetchOnly.title'),
      description:
        items.length === 1
          ? t('app.case.fetchOnly.description')
          : t('app.viajud.bulk.fetchOnly', { count: ready }, ready),
      action: t('viajud.action.fetchOnly')
    })
  )
}

async function copyClientMessage(item: ViajudCase & { resultado?: { mensagem_cliente?: string } }) {
  const text =
    item.resultado?.mensagem_cliente ??
    (await viajudApi.getCase(item.id)).resultado?.mensagem_cliente
  if (text) await copyText(text, t('viajud.toast.messageCopied'))
  else toast.info(t('viajud.toast.noClientMessage'))
}

async function changeOwner(item: ViajudCase, { action, owner = null }: CaseAction) {
  if (action === 'assumir') {
    const sure = await confirm({
      title: t('viajud.confirm.takeOver.title'),
      description: t('viajud.confirm.takeOver.description'),
      action: t('viajud.action.takeOver')
    })
    if (!sure) return false
  }
  if (action === 'liberar' && item.prazo_correndo) {
    const sure = await confirm({
      title: t('viajud.confirm.release.title'),
      description: t('viajud.confirm.release.description'),
      action: t('viajud.action.release'),
      variant: 'destructive'
    })
    if (!sure) return false
  }
  if (action === 'liberar') await viajudApi.releaseCase(item.id, owner)
  else await viajudApi.takeCase(item.id, owner)
  toast.success(t(action === 'liberar' ? 'viajud.toast.released' : 'viajud.toast.reserved'))
  return true
}

async function cancelProcessing(item: ViajudCase) {
  const sure = await confirm({
    title: t('viajud.confirm.cancel.title'),
    description: t('viajud.confirm.cancel.description'),
    action: t('viajud.action.cancel'),
    variant: 'destructive'
  })
  if (sure) await viajudApi.cancelCase(item.id)
  return sure
}

/**
 * runCaseAction does one action of `caseActions` on a case. `orientation` is what is being typed on the case
 * page, for the actions that write the petition. It ends when the action has ended.
 */
export async function runCaseAction(
  action: CaseAction,
  item: ViajudCase,
  { orientation }: { orientation?: string } = {}
) {
  const { action: id } = action
  try {
    switch (id) {
      case 'ver':
      case 'conferir':
        return openCase(item.id, action.tab)
      case 'protocolar':
        return fileCases([item.id], item.sistema)
      case 'renunciar':
        if (action.chave) router.navigate(routes.waiveProjudi(item.id, action.chave))
        else if (isEproc(item.sistema)) router.navigate(routes.waiveEproc(item.id))
        else openCase(item.id, 'intimacoes')
        return
      case 'zip':
        return await downloadZip([item.id])
      case 'copiar':
        return await copyClientMessage(item)
      case 'gerar':
      case 'coletar':
      case 'analisar':
        if (id === 'coletar' && !(await confirmFetchOnly([item]))) return
        await processOne(item, id, orientation)
        break
      case 'reservar':
      case 'assumir':
      case 'liberar':
        if (!(await changeOwner(item, action))) return
        break
      case 'cancelar':
        if (!(await cancelProcessing(item))) return
        break
    }
    refreshViajud()
  } catch (error) {
    reportFailure(error)
    // Someone may have changed the owner first: show who has it now.
    if (['reservar', 'assumir', 'liberar'].includes(id)) refreshViajud()
  }
}

/**
 * settleRecord writes down how a filing or a waiver without confirmation ended, after the person looked at
 * the court. It sends nothing to the court.
 */
export async function settleRecord(
  item: ViajudCase,
  record: FilingRecord | WaiverRecord,
  { waiver, happened }: { waiver: boolean; happened: boolean }
) {
  const eproc = isEproc(item.sistema)
  const eprocWaiver = eproc && 'renuncia' in record && record.renuncia
  const settle = async (body: SettleBody) => {
    if (waiver) await viajudApi.settleWaiver(item.id, record.id, body)
    else await viajudApi.settleFiling(item.id, record.id, body)
    toast.success(t('viajud.toast.reconciled'))
  }
  const askReceipt = (initial?: string, error?: string) =>
    confirmWithText({
      title: t('viajud.confirm.receipt.title'),
      description: t(
        eprocWaiver
          ? 'viajud.confirm.receipt.eprocWaiver'
          : eproc
            ? 'viajud.confirm.receipt.eprocPetition'
            : 'viajud.confirm.receipt.projudi'
      ),
      field: { label: t('viajud.confirm.receipt.field'), numeric: eproc, initial, error },
      action: t('viajud.confirm.receipt.action')
    })

  try {
    if (happened) {
      let receipt = await askReceipt()
      if (!receipt) return
      while (receipt) {
        try {
          await settle({ confirmacao: receipt })
          break
        } catch (error) {
          if (!isRefusal(error)) throw error
          // What was typed comes back, with the reason, to be corrected.
          receipt = await askReceipt(receipt, error.message)
        }
      }
    } else {
      const sure = await confirm({
        title: t('viajud.confirm.resend.title'),
        description: t(
          waiver || eprocWaiver ? 'viajud.confirm.resend.waiver' : 'viajud.confirm.resend.filing'
        ),
        action: t('viajud.confirm.resend.action')
      })
      if (!sure) return
      await settle({ sem_movimento: true })
    }
  } catch (error) {
    reportFailure(error)
  }
  refreshViajud()
}

const isRefusal = (error: unknown): error is ApiError => isApiError(error) && error.kind === 'input'

/** actionName is an action's full name for who does not see the screen: "Protocolar no Projudi · 000…". */
export const actionName = (action: CaseAction, caseNumber: string) =>
  `${tAny(action.hint ?? action.label)} · ${caseNumber}`
