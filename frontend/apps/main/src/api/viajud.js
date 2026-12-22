import { http } from './index'

// Viajud: court notices, cases, filings and calculations. Bodies and answers keep the Portuguese names
// of the API (docs/viajud.md).
const BASE = '/api/v1/viajud'

// The robot drives the courts' own sites and the AI writes rules: a login goes through up to three
// tries, and looking a case up or writing a rule takes minutes.
const COURT_TIMEOUT = 10 * 60 * 1000
const AI_TIMEOUT = 10 * 60 * 1000
const FILE_TIMEOUT = 5 * 60 * 1000
// Answers that go through the robot's database and files, without visiting the court.
const ROBOT_TIMEOUT = 60 * 1000

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } }

/** fileUrl is the address of a file the app or the robot made. `inline` opens it instead of downloading. */
export const fileUrl = (path, { inline = false } = {}) =>
  `${BASE}/arquivos?${new URLSearchParams({ caminho: path, ...(inline ? { ver: '1' } : {}) })}`

/** documentUrl is the address of a document of the case files. */
export const documentUrl = (caseId, name) =>
  `${BASE}/processos/${caseId}/documentos?${new URLSearchParams({ nome: name })}`

export const rulesExportUrl = `${BASE}/regras/exportar`

export default {
  getState: () => http.get(`${BASE}/estado`, { timeout: ROBOT_TIMEOUT }),
  getHome: () => http.get(`${BASE}/inicio`, { timeout: ROBOT_TIMEOUT }),
  getNotices: (system) =>
    http.get(`${BASE}/fila`, { params: { sistema: system }, timeout: ROBOT_TIMEOUT }),
  refreshLists: (body) => http.post(`${BASE}/listas/atualizar`, body),

  // Cases
  processCases: (body) => http.post(`${BASE}/processar`, body),
  getCases: (params) => http.get(`${BASE}/processos`, { params, timeout: ROBOT_TIMEOUT }),
  registerCase: (body) =>
    http.post(`${BASE}/processos/cadastrar`, body, { timeout: COURT_TIMEOUT }),
  getCase: (id) => http.get(`${BASE}/processos/${id}`, { timeout: ROBOT_TIMEOUT }),
  saveOrientation: (id, text) => http.post(`${BASE}/processos/${id}/orientacao`, { texto: text }),
  adjustPetition: (id, body) => http.post(`${BASE}/processos/${id}/ajustar`, body),
  takeCase: (id, owner) =>
    http.post(`${BASE}/processos/${id}/assumir`, { responsavel_esperado: owner }),
  releaseCase: (id, owner) =>
    http.post(`${BASE}/processos/${id}/liberar`, { responsavel_esperado: owner }),
  cancelCase: (id) => http.post(`${BASE}/processos/${id}/cancelar`, {}),
  createCaseRule: (id, text) =>
    http.post(`${BASE}/processos/${id}/regra`, { texto: text }, { timeout: AI_TIMEOUT }),
  downloadZip: (body) =>
    http.post(`${BASE}/zip`, body, { responseType: 'blob', timeout: FILE_TIMEOUT }),

  // Filing on Projudi
  previewProjudiFiling: (ids) =>
    http.post(`${BASE}/protocolos/projudi/previa`, { ids }, { timeout: ROBOT_TIMEOUT }),
  getProjudiCatalog: (id) =>
    http.post(`${BASE}/protocolos/projudi/catalogo`, { id }, { timeout: COURT_TIMEOUT }),
  fileProjudi: (body) => http.post(`${BASE}/protocolos/projudi`, body, { timeout: FILE_TIMEOUT }),
  uploadFilingPdf: (id, form) =>
    http.post(`${BASE}/processos/${id}/protocolo/anexos`, form, {
      ...multipart,
      timeout: FILE_TIMEOUT
    }),
  previewProjudiWaiver: (body) =>
    http.post(`${BASE}/renuncias/projudi/previa`, body, { timeout: ROBOT_TIMEOUT }),
  waiveProjudi: (body) => http.post(`${BASE}/renuncias/projudi`, body, { timeout: FILE_TIMEOUT }),

  // Filing on eproc
  previewEprocFiling: (ids) =>
    http.post(`${BASE}/protocolos/eproc/previa`, { ids }, { timeout: ROBOT_TIMEOUT }),
  getEprocOptions: (id, body) =>
    http.post(`${BASE}/processos/${id}/eproc/opcoes`, body, { timeout: COURT_TIMEOUT }),
  fileEproc: (id, form) =>
    http.post(`${BASE}/processos/${id}/eproc/protocolar`, form, {
      ...multipart,
      timeout: FILE_TIMEOUT
    }),
  previewEprocWaiver: (id) =>
    http.post(`${BASE}/processos/${id}/eproc/renuncia/previa`, {}, { timeout: ROBOT_TIMEOUT }),
  waiveEproc: (id, body) =>
    http.post(`${BASE}/processos/${id}/eproc/renunciar`, body, { timeout: FILE_TIMEOUT }),

  // Results the court did not confirm
  reconcileFiling: (id, record, body) =>
    http.post(`${BASE}/processos/${id}/protocolos/${record}/conferir`, body),
  reconcileWaiver: (id, record, body) =>
    http.post(`${BASE}/processos/${id}/renuncias/${record}/conferir`, body),

  // Calculation
  getCalculationOptions: () => http.get(`${BASE}/calculo/opcoes`),
  calculate: (body) => http.post(`${BASE}/calculo`, body, { timeout: ROBOT_TIMEOUT }),
  createStatement: (body) =>
    http.post(`${BASE}/calculo/documento`, body, { timeout: FILE_TIMEOUT }),
  getIndexes: (series) => http.get(`${BASE}/indices`, { params: { serie: series } }),
  updateIndexes: () => http.post(`${BASE}/indices/atualizar`, {}),

  // Rules
  getRules: () => http.get(`${BASE}/regras`),
  createRule: (text) => http.post(`${BASE}/regras`, { texto: text }, { timeout: AI_TIMEOUT }),
  updateRule: (id, body) => http.put(`${BASE}/regras/${id}`, body),
  deleteRule: (id) => http.delete(`${BASE}/regras/${id}`),

  // Settings
  getConfig: () => http.get(`${BASE}/config`, { timeout: ROBOT_TIMEOUT }),
  updateConfig: (body) => http.put(`${BASE}/config`, body, { timeout: ROBOT_TIMEOUT }),
  updateSecrets: (body) => http.put(`${BASE}/config/segredos`, body, { timeout: ROBOT_TIMEOUT }),
  updateCertificate: (body) =>
    http.put(`${BASE}/config/certificado`, body, { timeout: FILE_TIMEOUT }),
  deleteCertificate: () => http.delete(`${BASE}/config/certificado`),
  getAIUsage: (days) => http.get(`${BASE}/ia/uso`, { params: { dias: days } }),

  // The court's screen in the robot's browser
  courtAction: (system, action, body = {}) =>
    http.post(`${BASE}/sistemas/${system}/${action}`, body, { timeout: COURT_TIMEOUT }),
  getCourtScreen: (system) =>
    http.get(`${BASE}/sistemas/${system}/tela`, { responseType: 'blob', timeout: 2 * 60 * 1000 }),
  getCourtCode: (system) => http.get(`${BASE}/sistemas/${system}/codigo`, { timeout: 60 * 1000 })
}
