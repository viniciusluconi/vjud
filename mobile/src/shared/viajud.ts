// The web's own rules of the Viajud screens (frontend/apps/main/src/features/viajud/lib), with types. There
// is one version of each rule, tested in both places: change it there, never here.
import type {
  ActState,
  CaseFile,
  CaseState,
  CourtList,
  CreatedRules,
  EprocDeadline,
  EprocFilingItem,
  EprocOptions,
  EprocWaiverItem,
  FilingRecord,
  Notice,
  NoticeFilter,
  NoticeWaiver,
  ProjudiCatalog,
  ProjudiFilingItem,
  ProjudiWaiverItem,
  ViajudCase,
  WaiverRecord
} from '@/api/types/viajud'
import type { UploadFile } from '@/api/multipart'
import type {
  CalculationForm,
  CalculationOptions,
  CalculationRequest,
  Criterion
} from '@/api/types/calculo'
import type { tAny } from '@/i18n'
import * as calculation from '@web/viajud/calculation'
import * as cases from '@web/viajud/cases'
import * as courts from '@web/viajud/courts'
import * as dates from '@web/viajud/dates'
import * as files from '@web/viajud/files'
import * as filing from '@web/viajud/filing'
import * as rules from '@web/viajud/rules'
import * as text from '@web/viajud/text'

/** What the signed-in person may do in Viajud. */
export interface ViajudAgent {
  userId: number
  canWrite: boolean
  canFile: boolean
  canManage: boolean
}

/** A text of i18n/pt-BR.json chosen by a rule, with its parameters. */
export interface RuleText {
  key: string
  params?: Record<string, string | number>
}

// ---------------------------------------------------------------- dates and texts

export const officeClock = dates.officeClock as (date?: Date) => { day: string; time: string }
export const parseInstant = dates.parseInstant as (value: unknown) => Date | null
export const courtDay = dates.courtDay as (text: string | null | undefined) => string
export const parseCourtDate = dates.parseCourtDate as (
  text: string | null | undefined
) => number | null
export const daysUntil = dates.daysUntil as (day: number | null, now?: Date) => number | null
export const isoDayToBR = dates.isoDayToBR as (value: string | null | undefined) => string
export const describeWhen = dates.describeWhen as (value: unknown, now?: Date) => RuleText | null
export const describeUpcoming = dates.describeUpcoming as (
  value: unknown,
  now?: Date
) => RuleText | null
/** The instants of a list, the earliest first, without what is not one. */
export const sortInstants = dates.sortInstants as (
  values: (string | null | undefined)[]
) => string[]

export const titleCase = text.titleCase as (value: string | null | undefined) => string
export const courtUnitName = text.courtUnitName as (
  value: string | null | undefined,
  court?: string
) => string
export const cleanProgress = text.cleanProgress as (value: string | null | undefined) => string
export const templateName = text.templateName as (file: string | null | undefined) => string
export const foldText = text.foldText as (value: string | null | undefined) => string
export const fileExtension = text.fileExtension as (name: string | null | undefined) => string

// ---------------------------------------------------------------- cases and notices

export type Tone = 'new' | 'progress' | 'done' | 'attention' | 'error' | 'plain'
export type Situation = 'ciencia' | 'cumprimento'
export type CasesOrder = 'prazo' | 'situacao' | 'processo' | 'intimacao'
export type CaseTab = 'analise' | 'peca' | 'peticoes' | 'intimacoes' | 'autos'

export type CaseActionId =
  | 'gerar'
  | 'analisar'
  | 'coletar'
  | 'protocolar'
  | 'renunciar'
  | 'zip'
  | 'copiar'
  | 'reservar'
  | 'liberar'
  | 'assumir'
  | 'cancelar'
  | 'conferir'
  | 'ver'

/** Something the person can do with a case now. `label` and `hint` are texts' keys. */
export interface CaseAction {
  action: CaseActionId
  label: string
  hint?: string
  /** The notice to waive. */
  chave?: string
  /** Who holds the case now. */
  owner?: number | null
  tab?: CaseTab
}

export interface CaseActions {
  primary: CaseAction | null
  others: CaseAction[]
  lock: CaseAction | null
}

/** One notice of a case on a list. `act` is its waiver, only on Projudi. */
export interface NoticeRow {
  notice: Notice
  index: number
  act: NoticeWaiver | null | undefined
  key: string
}

export const IN_PROGRESS = cases.IN_PROGRESS as ReadonlySet<string>
export const STATE_TONES = cases.STATE_TONES as Record<CaseState, Tone>
export const SITUATIONS = cases.SITUATIONS as readonly Situation[]
export const FILTERS = cases.FILTERS as readonly {
  id: NoticeFilter
  test: (item: ViajudCase, userId?: number) => boolean
}[]
/** The filter of an id, or the one that shows everything when there is none. */
export const filterById = cases.filterById as (id: unknown) => (typeof FILTERS)[number]
export const ORDERS = cases.ORDERS as readonly CasesOrder[]

export const isEproc = cases.isEproc as (system: string) => boolean
export const isProjudi = cases.isProjudi as (system: string) => boolean
export const hasPetition = cases.hasPetition as (item: Pick<ViajudCase, 'arquivos'>) => boolean
export const caseState = cases.caseState as (
  item: ViajudCase,
  act?: NoticeWaiver | null
) => CaseState
export const isSelectable = cases.isSelectable as (item: ViajudCase, userId: number) => boolean
export const canFilePetition = cases.canFilePetition as (
  item: ViajudCase,
  userId: number
) => boolean
export const noticeSituation = cases.noticeSituation as (
  notice: Notice,
  item: Pick<ViajudCase, 'sistema'> & Partial<ViajudCase>
) => Situation
export const inSituation = cases.inSituation as (
  item: ViajudCase,
  situations: readonly Situation[]
) => boolean
export const noticeDue = cases.noticeDue as (notice: Notice, system: string) => number | null
export const mainNotice = cases.mainNotice as (item: ViajudCase) => Notice
export const noticeRows = cases.noticeRows as (
  item: ViajudCase,
  situations?: readonly Situation[]
) => NoticeRow[]
export const countNotices = cases.countNotices as (
  items: ViajudCase[],
  situations?: readonly Situation[]
) => number
export const distinctiveText = cases.distinctiveText as (item: ViajudCase, notice: Notice) => string
export const listCases = cases.listCases as (
  items: ViajudCase[],
  options?: {
    situations?: readonly Situation[]
    filter?: NoticeFilter
    search?: string
    order?: CasesOrder
    direction?: 'asc' | 'desc'
    stateName?: (state: CaseState) => string
    userId?: number | null
  }
) => { item: ViajudCase; rows: NoticeRow[] }[]
export const caseActions = cases.caseActions as (
  item: ViajudCase,
  agent: ViajudAgent,
  options?: { onPage?: boolean; act?: NoticeWaiver | null }
) => CaseActions
export const rowActions = cases.rowActions as (
  item: ViajudCase,
  row: NoticeRow,
  agent: ViajudAgent,
  isFirst: boolean
) => Pick<CaseActions, 'primary' | 'others'>
export const canReconcile = cases.canReconcile as (
  record: FilingRecord | WaiverRecord,
  agent: ViajudAgent
) => boolean
export const rowMessage = cases.rowMessage as (
  item: ViajudCase,
  act?: NoticeWaiver | null
) => Partial<RuleText> & { text?: string; progress?: boolean }
export const deadlineIsLive = cases.deadlineIsLive as (
  item: ViajudCase,
  act?: NoticeWaiver | null
) => boolean

// ---------------------------------------------------------------- courts' lists

export type ListState =
  'missing' | 'reading' | 'suspended' | 'queued' | 'failed' | 'read' | 'unread'

export const listState = courts.listState as (list: CourtList | undefined) => ListState
export const listIsBusy = courts.listIsBusy as (list: CourtList | undefined) => boolean
export const automaticReading = courts.automaticReading as (
  lists: (CourtList | undefined)[]
) => 'off' | string | null

// ---------------------------------------------------------------- files

export const fileLabelKey = files.fileLabelKey as (file: Pick<CaseFile, 'tipo'>) => string | null
export const canPreview = files.canPreview as (name: string) => boolean
export const petitionPdf = files.petitionPdf as (
  files: CaseFile[] | null | undefined
) => CaseFile | undefined
export const petitionDocx = files.petitionDocx as (
  files: CaseFile[] | null | undefined
) => CaseFile | undefined

// ---------------------------------------------------------------- filing and waiving

/** A PDF added by the person to a Projudi filing. */
export interface ProjudiExtra {
  token: string
  nome: string
  descricao: string
  [field: string]: unknown
}

/** One case under review in a Projudi filing. */
export interface ProjudiDraft {
  id: number
  numero: string
  versao: number
  assinatura: string
  intimacoes: number
  arquivos: { nome: string; caminho: string }[]
  tipos: { value: string; label: string }[]
  tipo: string
  sugerido: boolean
  token: string
  semCiencia: boolean
  urgente: boolean
  anexos: ProjudiExtra[]
}

export interface EprocDocument {
  nome: string
  tipo: string
  sigilo: string
  observacao: string
  /** From the petition: where it is in the server, and its content's hash. */
  caminho?: string
  sha256?: string
  /** From the phone. */
  arquivo: (UploadFile & { name: string }) | null
}

/** One case under review in an eproc filing. */
export interface EprocDraft {
  id: number
  numero: string
  versao: number
  assinatura: string
  providencia: string
  abrir: boolean
  previstos: string[]
  prazos: EprocDeadline[]
  incluido: boolean
  eventos: string[]
  evento: string
  tipos: string[]
  sigilos: string[]
  obrigatorio: boolean
  tipoExigido: string
  elegiveis: (EprocDeadline & { marcado: boolean })[]
  pendentes: {
    documento: EprocOptions['pendentes'][number]
    situacao: 'avulso' | 'anterior' | 'atual'
    substituir: boolean
  }[]
  documentos: EprocDocument[]
  conferencia: '' | 'incluidos' | 'dispensados' | string
  pronto: boolean
}

export interface FilingProblem extends RuleText {
  field: 'prazos' | 'pendentes' | 'documentos' | 'conferencia'
}

export const MAX_PROJUDI_EXTRAS = filing.MAX_PROJUDI_EXTRAS as number
export const EPROC_DEFAULT_SECRECY = filing.EPROC_DEFAULT_SECRECY as string

export const isPdf = filing.isPdf as (file: { name: string; size?: number } | null) => boolean
export const projudiItem = filing.projudiItem as (
  preview: ProjudiFilingItem,
  catalog: ProjudiCatalog
) => ProjudiDraft
export const catalogMatches = filing.catalogMatches as (
  preview: ProjudiFilingItem,
  catalog: ProjudiCatalog
) => boolean
export const projudiItemReady = filing.projudiItemReady as (item: ProjudiDraft) => boolean
export const projudiReady = filing.projudiReady as (items: ProjudiDraft[]) => boolean
export const projudiPayload = filing.projudiPayload as (
  items: ProjudiDraft[],
  digital: string
) => object

export const waiverReady = filing.waiverReady as (
  preview: ProjudiWaiverItem | EprocWaiverItem | { motivo: string } | null,
  clientChecked: boolean
) => boolean
export const projudiWaiverPayload = filing.projudiWaiverPayload as (
  preview: ProjudiWaiverItem,
  clientChecked: boolean
) => object
export const eprocWaiverPayload = filing.eprocWaiverPayload as (
  preview: EprocWaiverItem,
  options: { clientChecked: boolean; removeStuck: boolean }
) => object

export const needsDescription = filing.needsDescription as (
  document: Pick<EprocDocument, 'tipo'>
) => boolean
export const eprocItem = filing.eprocItem as (
  preview: EprocFilingItem,
  options: { eventos: string[]; tipos: string[]; sigilos: string[] }
) => EprocDraft
export const eprocExtra = filing.eprocExtra as (item: EprocDraft, file: UploadFile) => EprocDocument
export const hasDocumentNamed = filing.hasDocumentNamed as (
  item: EprocDraft,
  name: string
) => boolean
export const resetEprocOptions = filing.resetEprocOptions as (item: EprocDraft) => EprocDraft
export const applyEprocOptions = filing.applyEprocOptions as (
  item: EprocDraft,
  options: EprocOptions
) => EprocDraft
export const eprocReady = filing.eprocReady as (items: EprocDraft[]) => boolean
export const eprocProblem = filing.eprocProblem as (item: EprocDraft) => FilingProblem | null
export const eprocPayload = filing.eprocPayload as (item: EprocDraft) => object

/** Whether an order to a court is still on its way. */
export const isSending = (state: ActState | null) => state === 'preparando' || state === 'enviando'

// ---------------------------------------------------------------- calculation

export const emptyInstalment =
  calculation.emptyInstalment as () => CalculationForm['parcelas'][number]
export const emptyPayment = calculation.emptyPayment as () => CalculationForm['abatimentos'][number]
export const emptyAddition =
  calculation.emptyAddition as () => CalculationForm['acrescimos'][number]
export const FINE = calculation.FINE as { descricao: string; percentual: number }
export const FEES = calculation.FEES as { descricao: string; percentual: number }
export const newCalculation = calculation.newCalculation as (
  options: CalculationOptions | null | undefined,
  now?: Date
) => CalculationForm
export const ratesOf = calculation.ratesOf as (criterion: Criterion | undefined) => {
  before: boolean
  after: boolean
}
export const calculationPayload = calculation.calculationPayload as (
  form: CalculationForm
) => CalculationRequest
export const splitCriterion = calculation.splitCriterion as (text: string) => {
  label: string
  value: string
}
export const indexDecimals = calculation.indexDecimals as (series: string) => number

// ---------------------------------------------------------------- the office's rules

/** Says how many rules the AI wrote, how many they replaced and, when there is one, its own summary. */
export const generatedRulesSummary = rules.generatedRulesSummary as (
  t: typeof tAny,
  created: CreatedRules
) => string
