import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import { distinctiveText, isProjudi, rowMessage } from '../lib/cases'
import { courtDay } from '../lib/dates'
import { cleanProgress, courtUnitName, titleCase } from '../lib/text'

/** useNoticeRow writes what a list row says about a case and each of its notices. */
export function useNoticeRow() {
  const { t } = useI18n()
  const store = useViajudStore()

  /** The class of the case (on Projudi, before its files are fetched, the party) and its court unit. */
  const describeCase = (item) => {
    const notice = item.intimacoes?.[0] || {}
    const projudi = isProjudi(item.sistema)
    return {
      kind:
        titleCase(item.capa?.classe || (projudi ? '' : notice.classe)) ||
        titleCase(projudi ? item.capa?.parte || notice.linhas?.[0] || notice.parte_juizo : ''),
      unit: courtUnitName(
        item.capa?.juizo || (projudi ? notice.linhas?.[1] : notice.juizo),
        store.courtOf(item.sistema)
      )
    }
  }

  const describeNotice = (item, notice) => {
    const sent = courtDay(notice.data_envio)
    return [sent && t('viajud.notice.sentOn', { date: sent }), distinctiveText(item, notice)]
      .filter(Boolean)
      .join(' · ')
  }

  const message = (item, act) => {
    const { text = '', key, params, progress } = rowMessage(item, act)
    if (key) return t(key, params)
    return progress ? cleanProgress(text) : text
  }

  const receipts = (item, act) =>
    act !== undefined ? (act?.recibo ? [act.recibo] : []) : item.recibos_renuncia || []

  return { describeCase, describeNotice, message, receipts }
}
