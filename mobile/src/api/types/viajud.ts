// Viajud's API as the server sends it (docs/viajud.md). The fields keep their Portuguese names.

export type CaseStatus =
  | 'nova'
  | 'na_fila'
  | 'coletando'
  | 'analisando'
  | 'calculando'
  | 'corrigindo'
  | 'gerando'
  | 'protocolando'
  | 'concluido'
  | 'sem_peca'
  | 'coletado'
  | 'erro'
  | 'cancelado'

/** How a filing or a waiver is going at the court. */
export type ActState = 'preparando' | 'enviando' | 'cumprido' | 'falhou' | 'incerto'

/** What the screen shows for a case or a notice: the processing's state, or its filing's. */
export type CaseState =
  | CaseStatus
  | 'cumprido'
  | 'protocolado'
  | 'incerto'
  | 'falhou'
  | 'renunciado'
  | 'renunciando'
  | 'renuncia_incerta'
  | 'renuncia_falhou'
  | 'renuncia_parcial'

export interface CourtSystem {
  id: string
  /** Its name within a sentence: "eproc (TJSC)". */
  nome: string
  curto: string
  tribunal: string
  software: 'projudi' | 'eproc'
  configurado: boolean
  /** Empty when it has its own list; otherwise the system on whose list its notices come. */
  grupo: string
  grau: 1 | 2
}

export interface ViajudState {
  robo: boolean
  sistemas: CourtSystem[]
}

export interface CourtList {
  atualizando: boolean
  /** The last complete reading. */
  atualizado_em: string | null
  /** The last try, complete or not. */
  tentativa_em: string | null
  /** "erro" when the last try failed, "parcial" when the court did not show everything. */
  mensagem: string | null
  /** After a try that went wrong, the first one is the reason. */
  avisos: string[]
  total: number
  fila: number
  /** Null when what reads the courts did not answer the server. */
  navegador: {
    configurado: boolean
    suspenso: null | { tipo: string; mensagem: string; retomar_em: string | null; manual: boolean }
    mensagem: string
    logado: boolean | null
    aberto: boolean
    ocupado: boolean
  } | null
  auto: {
    intervalo: number
    janela: string
    proxima_auto: string | null
    motivo: '' | 'desligada' | 'sem_cadastro' | 'login_suspenso'
    falhas: number
    na_fila: boolean
  }
}

export type CourtLists = Record<string, CourtList>

// ---------------------------------------------------------------- home

export type NoticeFilter =
  'todas' | 'novas' | 'andamento' | 'prontas' | 'sem_peca' | 'conferir' | 'erro' | 'minhas'

export interface Periods {
  hoje: number
  ontem: number
  semana: number
  semana_anterior: number
  mes: number
  mes_anterior: number
}

export interface Count {
  total: number
  por_sistema: Record<string, number> | null
}

export interface ViajudHome {
  hoje: string
  cumpridas: Periods & {
    minhas: Periods
    serie: { dia: string; peticoes: number; renuncias: number }[]
    por_sistema: Record<string, Periods>
    /** Only for managers. */
    equipe?: (Periods & { nome: string })[]
  }
  recebidas: Periods
  pendentes: Record<NoticeFilter, Count>
  prazos: Record<'vencido' | 'hoje' | 'amanha' | 'semana', Count>
  proximas: {
    id: number
    sistema: string
    numero: string
    estado: CaseState
    evento: string
    data: string
    dias: number
    tipo: 'prazo' | 'ciencia'
    responsavel: string | null
  }[]
  erros: {
    id: number
    sistema: string
    numero: string
    estado: CaseState
    mensagem: string
    atualizado_em: string | null
  }[]
  listas: CourtLists
  sistemas: string[]
}

// ---------------------------------------------------------------- cases

export interface CaseFile {
  tipo: string
  rotulo: string
  nome: string
  caminho: string
}

/** A notice as the court's page gave it. Dates are "dd/mm/yyyy", sometimes followed by a time. */
export interface Notice {
  evento?: string
  situacao?: 'ciencia' | 'cumprimento'
  data_envio?: string
  ultimo_dia_ciencia?: string
  inicio_prazo?: string
  final_prazo?: string
  destino?: string
  parte_juizo?: string
  linhas?: string[]
  origem_ato?: string
  grau?: number
  juizo?: string
  classe?: string
  assunto?: string
  prazo?: string
}

export interface NoticeWaiver {
  chave: string
  estado: ActState | null
  recibo: string | null
  mensagem: string
  pode: boolean
  motivo: string
}

export interface CaseSummary {
  providencia: string
  cliente: string
  gerar_peca: boolean | null
  depende_do_cliente: boolean | null
  tem_mensagem_cliente: boolean
  tem_regra_sugerida: boolean
  termo: string
}

/** A case on a court's list, and the part of its page that is the same. */
export interface ViajudCase {
  id: number
  sistema: string
  numero: string
  presente: boolean
  status: CaseStatus
  mensagem: string
  bloqueado_por: number | null
  bloqueado_nome: string | null
  bloqueado_em: string | null
  visto_em: string | null
  atualizado_em: string | null
  versao: number

  estado_protocolo: ActState | null
  protocolo: string | null
  mensagem_protocolo: string | null
  ciencia_protocolo: boolean
  tem_protocolo_incerto: boolean
  /** The server opened the notice, and what was filed or waived did not get to its end. */
  prazo_correndo: boolean
  /** A petition was filed, and the court still shows the notice. */
  prazo_aberto: boolean

  intimacoes: Notice[]
  somente_lista: boolean
  somente_leitura: boolean
  capa: { classe: string; juizo: string; parte: string }
  nova_intimacao: boolean
  analise_atual: boolean
  tem_coleta: boolean
  resumo: CaseSummary | null
  arquivos: CaseFile[] | null
  tem_orientacao: boolean

  pode_renunciar: boolean
  estado_renuncia: ActState | 'parcial' | null
  mensagem_renuncia: string
  recibos_renuncia: string[]
  renuncia_atos: NoticeWaiver[]
  renuncia_na_versao: boolean
  tem_renuncia_incerta: boolean
  renuncia_eproc?: { pode: boolean; motivo: string; atual: boolean }
}

export interface NoticesQueue {
  itens: ViajudCase[]
  listas: CourtLists
}

export interface CaseAnalysis {
  numero?: string
  cliente?: string
  polo_cliente?: string
  parte_contraria?: string
  fase?: string
  ato_pendente?: string
  providencia?: string
  justificativa?: string
  gerar_peca?: boolean
  motivo_sem_peca?: string
  situacao_sem_peca?: string
  depende_do_cliente?: boolean
  nome_arquivo?: string
  modelo_utilizado?: string
  tipo_peticao_projudi?: string
  prazo?: {
    base_legal?: string
    contagem?: string
    termo_final_estimado?: string
    observacao?: string
  }
  calculo?: { necessario?: boolean; fontes?: string[]; [field: string]: unknown }
  documentos_anexar?: string[]
  riscos?: string[]
  observacoes?: string[]
  mensagem_cliente?: string
  regra_sugerida?: string
  _calculo?: {
    parametros: { data_calculo: string; [field: string]: unknown }
    total: number
    criterios_texto: string[]
    avisos: string[] | null
    [field: string]: unknown
  }
  _versao?: number
  _gerado_em?: string
  _demonstrativo_separado?: boolean
}

export interface CaseVersion {
  versao: number
  adendo: string | null
  criado_em: string | null
  usuario: string | null
  nome: string | null
  providencia: string
  modelo: string | null
  sem_peca: boolean
  arquivos: CaseFile[]
  protocolo: { recibo: string | null; em: string; sistema: 'Projudi' | 'eproc' } | null
}

export interface EprocDeadline {
  seq: number | null
  ato?: string | null
  data?: string | null
  fim?: string | null
  pendente: boolean
}

/** A filing. On eproc it may be a waiver (`renuncia`). */
export interface FilingRecord {
  id: number
  assinatura: string
  versao: number
  renuncia: boolean
  estado: ActState
  ciencia: boolean
  recibo: string | null
  mensagem: string
  atualizado_em: string
  usuario_id: number
  usuario: string | null
  urgente: boolean
  tipo?: string
  titular?: string
  evento?: string
  prazos?: EprocDeadline[]
  documentos?: {
    nome: string
    tipo: string
    sigilo: string
    observacao: string
    sha256: string
    bytes: number
  }[]
}

/** A waiver of one notice, on Projudi. */
export interface WaiverRecord {
  id: number
  processo_id: number
  chave: string
  versao: number
  ato: Notice
  usuario_id: number
  usuario: string | null
  estado: ActState
  ciencia: boolean
  recibo: string | null
  mensagem: string
  atualizado_em: string
}

export interface CaseDocument {
  ref: string
  rotulo: string
  data: string
  motivo: string | null
  sem_texto: boolean | null
  ocr: boolean | null
  integra: boolean
  arquivo: string
}

export interface CaseCollection {
  coletado_em: string | null
  eventos: number
  origem: 'exportacao' | 'documentos'
  paginas: number | null
  documentos: CaseDocument[]
  avisos: string[]
}

export interface CaseDetail extends ViajudCase {
  orientacao: string
  /** Empty while there is no analysis. */
  resultado: CaseAnalysis
  assinatura: string
  protocolos: FilingRecord[]
  renuncias: WaiverRecord[]
  versoes: CaseVersion[]
  coleta?: CaseCollection
  certificado: Certificate | null
  tipos_documento: Record<string, string> | null
}

export type CasesFilter = 'todos' | 'na_lista' | 'fora' | 'pecas'

export interface CaseRow {
  id: number
  numero: string
  sistema: string
  sistema_nome: string
  autor: string
  reu: string
  classe: string
  juizo: string
  ultimo_evento: string
  ultimo_evento_data: string
  versao: number
  na_lista: boolean
  status: CaseStatus
  origem: 'lista' | 'cadastro'
  atualizado_em: string | null
}

export interface CasesPage {
  processos: CaseRow[]
  total: number
  pagina: number
  paginas: number
  por_pagina: number
  contagem: Record<CasesFilter, number>
}

// ---------------------------------------------------------------- actions

export type ProcessMode = 'gerar' | 'coletar' | 'analisar'

export interface ProcessResult {
  enfileirados: string[]
  bloqueados: { numero: string; por?: string }[]
  ignorados: { numero: string; motivo?: string }[]
}

export interface RegisteredCase {
  id: number
  numero: string
  /** False when the case was already here. */
  novo: boolean
}

export interface RefreshResult {
  iniciados: string[]
  situacao: Record<string, 'atualizando' | 'na_fila' | 'login_suspenso'>
}

export interface CreatedRules {
  regras: { id: number; texto: string; escopo: string }[]
  substituidas: number[]
  resumo: string
}

export type SettleBody = { confirmacao: string } | { sem_movimento: true }

// ---------------------------------------------------------------- filing and waiving

export interface Certificate {
  titular: string
  validade: string
  digital: string
}

/** A case that cannot go now, and why. */
export interface ExcludedCase {
  id: number
  numero: string | null
  motivo: string
}

export interface ProjudiFilingItem {
  id: number
  numero: string
  motivo?: undefined
  versao: number
  assinatura: string
  intimacoes: number
  arquivos: { nome: string; caminho: string }[]
}

export interface ProjudiFilingPreview {
  itens: (ExcludedCase | ProjudiFilingItem)[]
  certificado: Certificate | null
}

export interface ProjudiCatalog {
  tipos: Record<string, string>
  sugestao: string
  token: string
  sem_ciencia?: boolean
  assinatura: string
  versao: number
}

export interface UploadedPdf {
  token: string
  nome: string
  bytes: number
}

export interface ProjudiFilingResult {
  enfileirados: number[]
  recusados: { id: number; motivo: string }[]
}

export interface EprocFilingItem {
  id: number
  numero: string
  motivo?: undefined
  versao: number
  assinatura: string
  evento: string
  gerados: { nome: string; caminho: string; sha256: string; tipo: string }[]
  prazos: EprocDeadline[]
  providencia: string
  abrir: boolean
  /** The receipt of a petition already filed for these notices, which left a deadline open. */
  ja_protocolada: string
  previstos: string[]
}

export interface EprocFilingPreview {
  itens: (ExcludedCase | EprocFilingItem)[]
  eventos: string[]
  tipos: string[]
  sigilos: string[]
}

export interface EprocOptions {
  eventos: string[]
  prazos: number[]
  tipos: string[]
  sigilos: string[]
  pendentes: { id: string; nome: string; sha256: string; versao: number | null }[]
  obrigatorio: boolean
  tipo_peca: string
  tipo_exigido: string
}

export interface ProjudiWaiverItem {
  id: number
  numero: string
  motivo?: undefined
  versao: number
  assinatura: string
  chave: string
  ato: Notice
  tem_peca: boolean
  depende_do_cliente: boolean
  conferir_cliente: boolean
  outras_sem_ciencia: number
  restantes: number
  justificativa: string
}

export type ProjudiWaiverPreview = ExcludedCase | ProjudiWaiverItem

export interface EprocWaiverItem {
  id: number
  numero: string
  motivo?: undefined
  versao: number
  assinatura: string
  prazos: EprocDeadline[]
  abrir: boolean
  tem_peca: boolean
  depende_do_cliente: boolean
  conferir_cliente: boolean
  justificativa: string
  parados: { id: string; nome: string; tamanho: string; enviado: string; processo: string }[]
}

export type EprocWaiverPreview = ExcludedCase | EprocWaiverItem
