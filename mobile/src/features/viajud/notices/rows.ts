import type { Notice, NoticeWaiver, ViajudCase } from '@/api/types/viajud'
import { t, tAny } from '@/i18n'
import {
  cleanProgress,
  courtDay,
  courtUnitName,
  distinctiveText,
  isProjudi,
  rowMessage,
  titleCase
} from '@/shared/viajud'

/**
 * describeCase gives the class of a case (on Projudi, before its files are fetched, the party) and its court
 * unit, without what is not known.
 */
export function describeCase(item: ViajudCase, court: string): string[] {
  const { capa: cover, intimacoes: notices } = item
  const notice = notices[0] ?? {}
  const projudi = isProjudi(item.sistema)
  const kind = titleCase(cover?.classe || (projudi ? '' : notice.classe))
  const party = projudi ? cover?.parte || notice.linhas?.[0] || notice.parte_juizo : ''
  const unit = cover?.juizo || (projudi ? notice.linhas?.[1] : notice.juizo)
  return [kind || titleCase(party), courtUnitName(unit, court)].filter(Boolean)
}

/** describeNotice is when a notice was sent and what tells it apart from the others of its case. */
export function describeNotice(item: ViajudCase, notice: Notice): string {
  const sent = courtDay(notice.data_envio)
  return [sent && t('viajud.notice.sentOn', { date: sent }), distinctiveText(item, notice)]
    .filter(Boolean)
    .join(' · ')
}

/** stateMessage is what goes under the state of a notice: a result, an advice or how it is going. */
export function stateMessage(item: ViajudCase, act: NoticeWaiver | null | undefined): string {
  const { text = '', key, params, progress } = rowMessage(item, act)
  if (key) return tAny(key, params)
  return progress ? cleanProgress(text) : text
}

export const receiptsOf = (item: ViajudCase, act: NoticeWaiver | null | undefined): string[] =>
  act === undefined ? (item.recibos_renuncia ?? []) : act?.recibo ? [act.recibo] : []
