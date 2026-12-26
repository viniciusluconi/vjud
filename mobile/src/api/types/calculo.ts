// The judicial calculation, the official indexes and the office's rules, as the server sends them.
import type { CaseFile } from './viajud'

export type CriterionId = 'legal' | 'titulo' | 'contratual' | 'correcao'
export type IndexId = 'ipca15' | 'ipca' | 'inpc'
export type MethodId = 'pro_rata' | 'mensal'
export type SeriesId = 'ipca15' | 'selic' | 'taxa_legal' | 'ipca' | 'inpc'
/** The interest in force in a stretch. `cc1916` is 0,5% a month, before 11/01/2003. */
export type InterestKind = 'selic' | 'taxa_legal' | 'fixo' | 'cc1916' | 'nenhum'

export interface CalculationOption<Id extends string = string> {
  id: Id
  nome: string
}

export interface Criterion extends CalculationOption<CriterionId> {
  descricao: string
  /** Until 29/08/2024. */
  juros_anterior: 'selic' | 'fixo' | 'nenhum'
  /** From 30/08/2024. */
  juros_posterior: 'taxa_legal' | 'fixo' | 'nenhum'
}

export interface SeriesStatus {
  serie: SeriesId
  nome: string
  /** 0 when there is no data. */
  meses: number
  /** "2026-12" */
  inicio: string | null
  fim: string | null
  ultimo_valor: number | null
  fonte: string | null
  /** The last update did not get it: its values are the ones from before. */
  falhou: boolean
}

export interface IndexStatus {
  series: SeriesStatus[]
  atualizado_em: string | null
  /** The server is reading the official sources now. */
  atualizando: boolean
}

export interface CalculationOptions {
  criterios: Criterion[]
  indices: CalculationOption<IndexId>[]
  metodos: CalculationOption<MethodId>[]
  marco: string
  indice_padrao: IndexId
  metodo_padrao: MethodId
  status_indices: IndexStatus
}

export interface IndexTable {
  status: IndexStatus
  /** The newest first. */
  tabela: { competencia: string; valor: number; fonte: string | null }[]
}

/** What the screen keeps while it is filled in. Every number is the text that was typed. */
export interface CalculationForm {
  criterio: string
  indice: string
  /** Empty: the same. */
  indice_anterior: string
  metodo_correcao: string
  taxa_anterior: string
  taxa_posterior: string
  data_calculo: string
  autos: string
  credor: string
  devedor: string
  parcelas: {
    descricao: string
    valor: string
    data: string
    juros_desde: string
    sem_juros: boolean
  }[]
  abatimentos: { descricao: string; valor: string; data: string }[]
  multa: boolean
  honorarios: boolean
  acrescimos: { descricao: string; percentual: string }[]
}

export interface CalculationRequest {
  criterio: string
  indice: string
  indice_anterior?: string
  metodo_correcao: string
  taxa_anterior: string
  taxa_posterior: string
  data_calculo: string
  autos: string
  credor: string
  devedor: string
  parcelas: {
    descricao: string
    valor: string
    data: string
    juros_desde: string | null
    sem_juros: boolean
  }[]
  abatimentos: { descricao: string; valor: string; data: string }[]
  acrescimos: { descricao: string; percentual: string | number }[]
}

export interface CalculatedInstalment {
  descricao: string
  data: string
  /** Null: no interest. */
  juros_desde: string | null
  valor: number
  fator: number
  valor_corrigido: number
  juros_pct: number
  juros_valor: number
  total: number
  periodos: {
    inicio: string
    /** The first day after the stretch. */
    fim: string
    correcao: IndexId | null
    juros: InterestKind
    taxa: number | null
    fator: number
    juros_pct: number
  }[]
}

export interface CalculationResult {
  parametros: {
    criterio: CriterionId
    taxa_anterior: number
    taxa_posterior: number
    juros_anterior: string
    juros_posterior: string
    indice: IndexId
    indice_anterior: IndexId
    metodo_correcao: MethodId
    data_calculo: string
    autos: string
    credor: string
    devedor: string
    titulo: string
  }
  parcelas: CalculatedInstalment[]
  abatimentos: {
    descricao: string
    data: string
    valor: number
    saldo_antes: number
    juros: number
    capital: number
    saldo_depois: number
  }[]
  bruto: number
  abatido: number
  subtotal: number
  acrescimos: { descricao: string; percentual: number; valor: number }[]
  total: number
  avisos: string[]
  regras: [correcao: IndexId | null, juros: InterestKind, taxa: number | null][]
  series_usadas: SeriesId[]
  indices: ({ competencia: string } & Partial<Record<SeriesId, number | null>>)[]
  placeholders: Record<
    'TOTAL_CALCULO' | 'TOTAL_CALCULO_NUMERO' | 'SUBTOTAL_CALCULO' | 'DATA_CALCULO',
    string
  >
  criterios_texto: string[]
  rotulo_juros: string
  totais_parcelas: {
    valor: number
    valor_corrigido: number
    juros_valor: number
    total: number
  }
}

export interface StatementResult {
  arquivos: CaseFile[]
  resultado: CalculationResult
}

export interface Rule {
  id: number
  texto: string
  escopo: string
  ativo: boolean
  usuario_id: number | null
  autor: string | null
  origem: string | null
  criado_em: string | null
}

export interface RuleList {
  regras: Rule[]
  escopos: string[]
}

export type RuleChange = { texto?: string; ativo?: boolean }
