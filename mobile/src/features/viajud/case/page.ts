import type { CaseDetail, FilingRecord } from '@/api/types/viajud'
import { t } from '@/i18n'
import {
  cleanProgress,
  courtDay,
  courtUnitName,
  deadlineIsLive,
  estimatedDeadline,
  hasPetition,
  IN_PROGRESS,
  isEproc,
  isProjudi,
  mainNotice,
  petitionPdf,
  titleCase,
  type CaseAction,
  type CaseTab
} from '@/shared/viajud'
import type { NoteTone } from '@/ui/Card'
import type { TabItem } from '@/ui/controls'

// What the case page shows of a case, as the web's page decides it (views/viajud/CaseView.vue and
// features/viajud/cases/CaseHeader.vue and CaseAlerts.vue).

export const hasAnalysis = (item: CaseDetail) => Object.keys(item.resultado ?? {}).length > 0

/** caseTabs gives the tabs that have something to show, with how much there is in each. */
export function caseTabs(item: CaseDetail): TabItem<CaseTab>[] {
  const tabs: [tab: CaseTab, present: boolean, count?: number][] = [
    ['analise', hasAnalysis(item)],
    ['peca', true],
    ['peticoes', item.versoes?.length > 0, item.versoes?.filter(hasPetition).length],
    ['intimacoes', true, item.intimacoes?.length],
    ['autos', Boolean(item.coleta), item.coleta?.documentos?.length]
  ]
  return tabs
    .filter(([, present]) => present)
    .map(([value, , count]) => ({
      value,
      label: t(`viajud.case.tab.${value}`),
      count: count || undefined
    }))
}

const fallbackTab = (item: CaseDetail): CaseTab => (hasAnalysis(item) ? 'analise' : 'intimacoes')

/** firstTab is where a case opens: an uncertain result first, then a ready petition, then the analysis. */
export function firstTab(item: CaseDetail): CaseTab {
  if (item.tem_protocolo_incerto || item.tem_renuncia_incerta) return 'intimacoes'
  if (item.status === 'concluido' && petitionPdf(item.arquivos)) return 'peca'
  return fallbackTab(item)
}

/** tabToShow is the chosen tab, or another when it is no longer there. */
export const tabToShow = (item: CaseDetail, chosen: string | undefined): CaseTab =>
  caseTabs(item).find(({ value }) => value === chosen)?.value ?? fallbackTab(item)

/** partiesOf names the client and the other party. Without an analysis only Projudi's list tells the party. */
export function partiesOf(item: CaseDetail) {
  const { cliente, parte_contraria: other } = item.resultado ?? {}
  if (cliente) return other ? `${cliente} × ${other}` : cliente
  if (!isProjudi(item.sistema)) return ''
  const notice = mainNotice(item)
  return item.capa?.parte || notice.linhas?.[0] || notice.parte_juizo || ''
}

/** courtUnitOf is the case's class and where it runs. `court` is the court's acronym. */
export function courtUnitOf(item: CaseDetail, court: string) {
  const notice = mainNotice(item)
  const projudi = isProjudi(item.sistema)
  return [
    titleCase(item.capa?.classe || (projudi ? '' : notice.classe)),
    courtUnitName(item.capa?.juizo || (projudi ? notice.linhas?.[1] : notice.juizo), court)
  ]
    .filter(Boolean)
    .join(' · ')
}

export interface CaseDate {
  label: string
  /** When the deadline began, if it is known. */
  start?: string
  /** "dd/mm/yyyy", or what the AI wrote as an estimate. */
  value: string
  /** Still owed, so it is highlighted when it is near. An estimate never is. */
  live: boolean
}

/** datesOf gives the dates of the notice that is due first, or the deadline the analysis estimated. */
export function datesOf(item: CaseDetail): CaseDate[] {
  const notice = mainNotice(item)
  const live = deadlineIsLive(item)
  const estimated = estimatedDeadline(item)
  const dates: CaseDate[] = []
  if (notice.final_prazo) {
    dates.push({
      label: t('viajud.notice.deadline'),
      start: courtDay(notice.inicio_prazo),
      value: courtDay(notice.final_prazo),
      live
    })
  } else if (estimated) {
    dates.push({ label: t('viajud.case.estimatedDeadline'), value: estimated, live: false })
  }
  if (notice.ultimo_dia_ciencia && !notice.final_prazo) {
    dates.push({
      label: t('viajud.notice.readUntil'),
      value: courtDay(notice.ultimo_dia_ciencia),
      live: live && !item.ciencia_protocolo
    })
  }
  return dates
}

export interface CaseAlert {
  key: string
  tone: NoteTone
  title?: string
  text: string
}

/** alertsOf gives what the person must know before acting, the most important first. `system` is its court. */
export function alertsOf(item: CaseDetail, userId: number, system: string): CaseAlert[] {
  const { bloqueado_por: owner, bloqueado_nome: name } = item
  const waivedInVersion =
    item.renuncia_na_versao &&
    item.presente &&
    hasPetition(item) &&
    item.renuncia_atos?.some((act) => act.estado !== 'cumprido')
  const alerts: (CaseAlert | false | null)[] = [
    Boolean(owner) &&
      owner !== userId && {
        key: 'owner',
        tone: 'warning',
        text: t('viajud.case.alert.owner', { name: name || t('viajud.owner.other') })
      },
    IN_PROGRESS.has(item.status) && {
      key: 'progress',
      tone: 'progress',
      text: cleanProgress(item.mensagem) || t('viajud.case.alert.processing')
    },
    item.prazo_correndo && {
      key: 'running',
      tone: 'error',
      title: t('viajud.case.alert.runningTitle'),
      text: t('viajud.case.alert.running', { system })
    },
    item.prazo_aberto && {
      key: 'open',
      tone: 'warning',
      title: t('viajud.case.alert.openTitle'),
      text: [
        t('viajud.case.alert.open', { system }),
        // Until there is another version to file.
        isEproc(item.sistema) && item.protocolo && t('viajud.case.alert.openAgain')
      ]
        .filter(Boolean)
        .join(' ')
    },
    waivedInVersion && {
      key: 'waived',
      tone: 'warning',
      text: t('viajud.case.alert.waivedVersion')
    },
    item.status === 'erro' && {
      key: 'error',
      tone: 'error',
      text: item.mensagem || t('viajud.case.alert.failed')
    },
    item.nova_intimacao && { key: 'new', tone: 'warning', text: t('viajud.case.alert.newNotice') },
    !item.presente && {
      key: 'gone',
      tone: 'info',
      // A case registered by its number may never have been on the list.
      text: t(item.intimacoes?.length ? 'viajud.case.alert.offList' : 'app.case.alert.neverListed')
    }
  ]
  return alerts.filter((alert) => Boolean(alert)) as CaseAlert[]
}

/**
 * filingsToShow leaves out the old tries on Projudi that failed without opening a notice, which no longer matter.
 * On eproc every record counts.
 */
export const filingsToShow = (item: CaseDetail) =>
  (item.protocolos ?? []).filter(
    (record) =>
      isEproc(item.sistema) ||
      record.assinatura === item.assinatura ||
      record.recibo ||
      record.estado === 'incerto' ||
      (record.estado === 'falhou' && record.ciencia)
  )

/**
 * rowToAct is where an action continues in the tab of the notices, whose rows are the notices, the filings and the
 * waivers: what waits for a check is in the histories, and what may be waived is in the notices.
 */
export function rowToAct(item: CaseDetail, { action }: CaseAction) {
  if (action !== 'conferir') return 1
  return item.tem_protocolo_incerto || !filingsToShow(item).length ? 2 : 3
}

/**
 * remarkOf is what the court left to say of a filing that went through, such as a deadline that stayed open. It
 * comes after "Petição protocolada no eproc.", and the web does not show it.
 */
export const remarkOf = (record: FilingRecord) =>
  record.recibo ? (/^[^.]*\.\s+(.+)$/s.exec(record.mensagem)?.[1] ?? '') : ''
