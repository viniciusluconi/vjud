import { inject, provide, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { downloadBlobResponse, parseBlobError } from '@shared-ui/utils/file'
import { copyText } from '../lib/clipboard'
import { isEproc } from '../lib/cases'
import { viajudEvents } from '../lib/events'
import { useViajudToast } from './useViajudToast'

const KEY = Symbol('viajudActions')

const MODE_TOASTS = {
  coletar: 'viajud.toast.queuedFetch',
  gerar: 'viajud.toast.queuedGenerate',
  analisar: 'viajud.toast.queuedGenerate'
}

/** useViajudActions gives the actions and dialogs of the Viajud screens. */
export const useViajudActions = () => inject(KEY)

/**
 * provideViajudActions sets up what the screens do with a case, in one place for the lists and the case
 * page, and the state of the dialogs drawn by ViajudDialogs.vue.
 */
export function provideViajudActions() {
  const router = useRouter()
  const { t } = useI18n()
  const toast = useViajudToast()

  const dialogs = reactive({
    confirm: null, // { title, description, action, destructive, field, placeholder, resolve }
    file: null, // { url, name, downloadUrl }
    filing: null, // { ids, eproc }
    waiver: null // { id, chave } on Projudi, or { id, eproc: true }
  })

  /** ask opens a confirmation. It resolves to true, or to the typed text when it has a `field`. */
  const ask = (options) =>
    new Promise((resolve) => {
      dialogs.confirm = { ...options, resolve }
    })

  const openFile = (file) => (dialogs.file = file)
  const refresh = () => viajudEvents.emit('refresh')

  const openCase = (id, tab) => router.push({ name: 'viajud-case', params: { id, tab } })

  const file = (ids, system) => {
    if (ids.length) dialogs.filing = { ids, eproc: isEproc(system) }
  }

  const processCases = async (ids, mode, orientation) => {
    const body = { ids, modo: mode }
    if (orientation !== undefined) body.orientacao = orientation
    const { data } = await api.processCases(body)
    return data.data
  }

  const processOne = async (item, mode, orientation) => {
    const result = await processCases([item.id], mode, orientation)
    if (result.enfileirados.length) toast.success(t(MODE_TOASTS[mode]))
    else if (result.bloqueados.length) {
      toast.error(t('viajud.toast.lockedBy', { name: result.bloqueados[0].por }))
    } else if (result.ignorados[0]?.motivo) toast.info(result.ignorados[0].motivo)
    else toast.info(t('viajud.toast.alreadyRunning'))
  }

  const downloadZip = async (ids) => {
    try {
      downloadBlobResponse(await api.downloadZip({ ids }), t('viajud.zipName'))
    } catch (error) {
      throw await parseBlobError(error)
    }
  }

  const copyClientMessage = async (item) => {
    const text =
      item.resultado?.mensagem_cliente ??
      (await api.getCase(item.id)).data.data.resultado?.mensagem_cliente
    if (!text) toast.info(t('viajud.toast.noClientMessage'))
    else if (await copyText(text)) toast.success(t('viajud.toast.messageCopied'))
    else toast.error(t('viajud.toast.copyFailed'))
  }

  const changeOwner = async (item, { action, owner }) => {
    if (action === 'assumir') {
      const sure = await ask({
        title: t('viajud.confirm.takeOver.title'),
        description: t('viajud.confirm.takeOver.description'),
        action: t('viajud.action.takeOver')
      })
      if (!sure) return false
    }
    if (action === 'liberar' && item.prazo_correndo) {
      const sure = await ask({
        title: t('viajud.confirm.release.title'),
        description: t('viajud.confirm.release.description'),
        action: t('viajud.action.release'),
        destructive: true
      })
      if (!sure) return false
    }
    if (action === 'liberar') await api.releaseCase(item.id, owner)
    else await api.takeCase(item.id, owner)
    toast.success(t(action === 'liberar' ? 'viajud.toast.released' : 'viajud.toast.reserved'))
    return true
  }

  const cancel = async (item) => {
    const sure = await ask({
      title: t('viajud.confirm.cancel.title'),
      description: t('viajud.confirm.cancel.description'),
      action: t('viajud.action.cancel'),
      destructive: true
    })
    if (!sure) return false
    await api.cancelCase(item.id)
    return true
  }

  /**
   * run does one action of `caseActions` on a case.
   *
   * @param {object} action
   * @param {object} item the case
   * @param {{ orientation?: string }} [options] the orientation being typed on the case page
   */
  const run = async (action, item, { orientation } = {}) => {
    try {
      switch (action.action) {
        case 'ver':
        case 'conferir':
          openCase(item.id, action.tab)
          return
        case 'protocolar':
          file([item.id], item.sistema)
          return
        case 'renunciar':
          if (action.chave) dialogs.waiver = { id: item.id, chave: action.chave }
          else if (isEproc(item.sistema)) dialogs.waiver = { id: item.id, eproc: true }
          else openCase(item.id, 'intimacoes')
          return
        case 'zip':
          await downloadZip([item.id])
          return
        case 'copiar':
          await copyClientMessage(item)
          return
        case 'gerar':
        case 'coletar':
        case 'analisar':
          await processOne(item, action.action, orientation)
          break
        case 'reservar':
        case 'assumir':
        case 'liberar':
          if (!(await changeOwner(item, action))) return
          break
        case 'cancelar':
          if (!(await cancel(item))) return
          break
        default:
          return
      }
      refresh()
    } catch (error) {
      toast.error(error)
      // Someone may have changed the owner first: show who has it now.
      if (['reservar', 'assumir', 'liberar'].includes(action.action)) refresh()
    }
  }

  /** settleFiling records how an uncertain filing or waiver ended, after checking at the court. */
  const settle = async (item, record, { waiver = false, happened }) => {
    const eproc = isEproc(item.sistema)
    const eprocWaiver = eproc && Boolean(record.renuncia)
    let body = { sem_movimento: true }
    if (happened) {
      const typed = await ask({
        title: t('viajud.confirm.receipt.title'),
        description: t(
          eproc
            ? eprocWaiver
              ? 'viajud.confirm.receipt.eprocWaiver'
              : 'viajud.confirm.receipt.eprocPetition'
            : 'viajud.confirm.receipt.projudi'
        ),
        field: t('viajud.confirm.receipt.field'),
        action: t('viajud.confirm.receipt.action')
      })
      if (!typed) return
      body = { confirmacao: typed }
    } else {
      const sure = await ask({
        title: t('viajud.confirm.resend.title'),
        description: t(
          waiver || eprocWaiver ? 'viajud.confirm.resend.waiver' : 'viajud.confirm.resend.filing'
        ),
        action: t('viajud.confirm.resend.action')
      })
      if (!sure) return
    }
    try {
      if (waiver) await api.reconcileWaiver(item.id, record.id, body)
      else await api.reconcileFiling(item.id, record.id, body)
      toast.success(t('viajud.toast.reconciled'))
      refresh()
    } catch (error) {
      toast.error(error)
    }
  }

  const actions = {
    dialogs,
    ask,
    openFile,
    refresh,
    openCase,
    file,
    processCases,
    downloadZip,
    run,
    settle
  }
  provide(KEY, actions)
  return actions
}
