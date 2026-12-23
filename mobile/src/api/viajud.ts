// The Viajud module's requests. Bodies and answers keep the Portuguese names of the API (docs/viajud.md).
import { api, download } from './client'
import type { FormField, UploadFile } from './multipart'
import type {
  CalculationOptions,
  CalculationRequest,
  CalculationResult,
  IndexTable,
  RuleChange,
  RuleList,
  StatementResult
} from './types/calculo'
import type {
  CaseDetail,
  CasesFilter,
  CasesPage,
  CreatedRules,
  EprocFilingPreview,
  EprocOptions,
  EprocWaiverPreview,
  NoticesQueue,
  ProcessMode,
  ProcessResult,
  ProjudiCatalog,
  ProjudiFilingPreview,
  ProjudiFilingResult,
  ProjudiWaiverPreview,
  RefreshResult,
  RegisteredCase,
  SettleBody,
  UploadedPdf,
  ViajudHome,
  ViajudState
} from './types/viajud'

const BASE = '/api/v1/viajud'
const MINUTE = 60_000

// The same deadlines as the web: a login at a court goes through up to three tries, and looking a case up or
// writing a rule takes minutes.
const COURT = { timeout: 10 * MINUTE }
const AI = { timeout: 10 * MINUTE }
const FILE = { timeout: 5 * MINUTE }
// What cannot be undone tells how it ended, whoever is there by then (features/viajud/filing/order).
const ORDER = { ...FILE, outlives: true }
// Answers that go through the robot's database and files, without visiting the court.
const ROBOT = { timeout: MINUTE }
// The server waits up to 10 seconds for the robot, so the phone waits a little longer to hear the answer.
const ACTION = { timeout: 20_000 }

type Signal = { signal?: AbortSignal }

export const viajudApi = {
  getState: (options?: Signal) => api.get<ViajudState>(`${BASE}/estado`, { ...ROBOT, ...options }),
  getHome: (options?: Signal) => api.get<ViajudHome>(`${BASE}/inicio`, { ...ROBOT, ...options }),
  getNotices: (system: string, options?: Signal) =>
    api.get<NoticesQueue>(`${BASE}/fila`, { query: { sistema: system }, ...ROBOT, ...options }),
  refreshLists: (body: { sistemas: string[] } | { todas: true }) =>
    api.post<RefreshResult>(`${BASE}/listas/atualizar`, body, ACTION),

  // Cases
  processCases: (body: { ids: number[]; modo: ProcessMode; orientacao?: string }) =>
    api.post<ProcessResult>(`${BASE}/processar`, body, ACTION),
  getCases: (query: { q?: string; filtro?: CasesFilter; pagina?: number }, options?: Signal) =>
    api.get<CasesPage>(`${BASE}/processos`, { query, ...ROBOT, ...options }),
  registerCase: (body: { numero: string }) =>
    api.post<RegisteredCase>(`${BASE}/processos/cadastrar`, body, COURT),
  getCase: (id: number, options?: Signal) =>
    api.get<CaseDetail>(`${BASE}/processos/${id}`, { ...ROBOT, ...options }),
  saveOrientation: (id: number, text: string) =>
    api.post<unknown>(`${BASE}/processos/${id}/orientacao`, { texto: text }, ACTION),
  adjustPetition: (
    id: number,
    body: { adendo: string; recoletar?: boolean; salvar_regra?: boolean }
  ) => api.post<ProcessResult>(`${BASE}/processos/${id}/ajustar`, body, ACTION),
  takeCase: (id: number, owner: number | null) =>
    api.post<unknown>(`${BASE}/processos/${id}/assumir`, { responsavel_esperado: owner }, ACTION),
  releaseCase: (id: number, owner: number | null) =>
    api.post<unknown>(`${BASE}/processos/${id}/liberar`, { responsavel_esperado: owner }, ACTION),
  cancelCase: (id: number) => api.post<unknown>(`${BASE}/processos/${id}/cancelar`, {}, ACTION),
  createCaseRule: (id: number, text: string) =>
    api.post<CreatedRules>(`${BASE}/processos/${id}/regra`, { texto: text }, AI),
  downloadZip: (ids: number[]) => download(`${BASE}/zip`, { ids }, FILE.timeout),

  // Filing and waiving on Projudi. None of these is ever sent twice by the app itself.
  previewProjudiFiling: (ids: number[]) =>
    api.post<ProjudiFilingPreview>(`${BASE}/protocolos/projudi/previa`, { ids }, ROBOT),
  getProjudiCatalog: (id: number, options?: Signal) =>
    api.post<ProjudiCatalog>(
      `${BASE}/protocolos/projudi/catalogo`,
      { id },
      { ...COURT, ...options }
    ),
  fileProjudi: (body: object) =>
    api.post<ProjudiFilingResult>(`${BASE}/protocolos/projudi`, body, ORDER),
  uploadFilingPdf: (id: number, file: UploadFile) =>
    api.post<UploadedPdf>(`${BASE}/processos/${id}/protocolo/anexos`, undefined, {
      form: [['arquivo', file]],
      ...FILE
    }),
  previewProjudiWaiver: (body: { id: number; chave: string }) =>
    api.post<ProjudiWaiverPreview>(`${BASE}/renuncias/projudi/previa`, body, ROBOT),
  waiveProjudi: (body: object) => api.post<unknown>(`${BASE}/renuncias/projudi`, body, ORDER),

  // Filing and waiving on eproc
  previewEprocFiling: (ids: number[]) =>
    api.post<EprocFilingPreview>(`${BASE}/protocolos/eproc/previa`, { ids }, ROBOT),
  getEprocOptions: (id: number, body: object, options?: Signal) =>
    api.post<EprocOptions>(`${BASE}/processos/${id}/eproc/opcoes`, body, { ...COURT, ...options }),
  fileEproc: (id: number, form: FormField[]) =>
    api.post<unknown>(`${BASE}/processos/${id}/eproc/protocolar`, undefined, { form, ...ORDER }),
  previewEprocWaiver: (id: number) =>
    api.post<EprocWaiverPreview>(`${BASE}/processos/${id}/eproc/renuncia/previa`, {}, ROBOT),
  waiveEproc: (id: number, body: object) =>
    api.post<unknown>(`${BASE}/processos/${id}/eproc/renunciar`, body, ORDER),

  // What the court did not confirm
  settleFiling: (id: number, record: number, body: SettleBody) =>
    api.post<unknown>(`${BASE}/processos/${id}/protocolos/${record}/conferir`, body, ACTION),
  settleWaiver: (id: number, record: number, body: SettleBody) =>
    api.post<unknown>(`${BASE}/processos/${id}/renuncias/${record}/conferir`, body, ACTION),

  // Calculation
  getCalculationOptions: (options?: Signal) =>
    api.get<CalculationOptions>(`${BASE}/calculo/opcoes`, options),
  calculate: (body: CalculationRequest) =>
    api.post<CalculationResult>(`${BASE}/calculo`, body, ROBOT),
  createStatement: (body: CalculationRequest) =>
    api.post<StatementResult>(`${BASE}/calculo/documento`, body, FILE),
  getIndexes: (series: string, options?: Signal) =>
    api.get<IndexTable>(`${BASE}/indices`, { query: { serie: series }, ...options }),
  updateIndexes: () => api.post<true>(`${BASE}/indices/atualizar`, {}, ROBOT),

  // The office's rules
  getRules: (options?: Signal) => api.get<RuleList>(`${BASE}/regras`, options),
  createRule: (text: string) => api.post<CreatedRules>(`${BASE}/regras`, { texto: text }, AI),
  updateRule: (id: number, body: RuleChange) => api.put<true>(`${BASE}/regras/${id}`, body),
  deleteRule: (id: number) => api.delete<true>(`${BASE}/regras/${id}`)
}

export const RULES_EXPORT_PATH = `${BASE}/regras/exportar`
