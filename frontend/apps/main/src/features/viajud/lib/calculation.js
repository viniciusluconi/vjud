import { officeClock } from './dates'

export const emptyInstalment = () => ({
  descricao: '',
  valor: '',
  data: '',
  juros_desde: '',
  sem_juros: false
})
export const emptyPayment = () => ({ descricao: '', valor: '', data: '' })
export const emptyAddition = () => ({ descricao: '', percentual: '' })

// Art. 523, § 1º, of the Code of Civil Procedure: 10% fine and 10% fees. The descriptions are
// printed on the statement, so they are in Portuguese in every language.
export const FINE = { descricao: 'Multa (art. 523, § 1º, do CPC)', percentual: 10 }
export const FEES = {
  descricao: 'Honorários advocatícios (art. 523, § 1º, do CPC)',
  percentual: 10
}

/** newCalculation starts a calculation with the office's defaults. */
export function newCalculation(options, now = new Date()) {
  return {
    criterio: options?.criterios?.[0]?.id || 'legal',
    indice: options?.indice_padrao || 'ipca15',
    indice_anterior: '',
    metodo_correcao: options?.metodo_padrao || 'pro_rata',
    taxa_anterior: '1',
    taxa_posterior: '1',
    data_calculo: officeClock(now).day,
    autos: '',
    credor: '',
    devedor: '',
    parcelas: [emptyInstalment()],
    abatimentos: [],
    multa: false,
    honorarios: false,
    acrescimos: []
  }
}

/** ratesOf tells which fixed interest rates the criterion asks for. */
export const ratesOf = (criterion) => ({
  before: criterion?.juros_anterior === 'fixo',
  after: criterion?.juros_posterior === 'fixo'
})

const filled = (value) => String(value ?? '').trim() !== ''

/** calculationPayload is the body of POST /calculo: rows without a value are left out. */
export function calculationPayload(form) {
  return {
    criterio: form.criterio,
    indice: form.indice,
    indice_anterior: form.indice_anterior || undefined,
    metodo_correcao: form.metodo_correcao,
    taxa_anterior: form.taxa_anterior,
    taxa_posterior: form.taxa_posterior,
    data_calculo: form.data_calculo,
    autos: form.autos,
    credor: form.credor,
    devedor: form.devedor,
    parcelas: form.parcelas
      .filter((row) => filled(row.valor))
      .map((row) => ({
        descricao: row.descricao,
        valor: row.valor,
        data: row.data,
        juros_desde: row.sem_juros ? null : row.juros_desde || null,
        sem_juros: row.sem_juros
      })),
    abatimentos: form.abatimentos.filter((row) => filled(row.valor)),
    acrescimos: [
      ...(form.multa ? [FINE] : []),
      ...(form.honorarios ? [FEES] : []),
      ...form.acrescimos.filter((row) => filled(row.percentual))
    ]
  }
}

/** splitCriterion turns "Correção monetária: IPCA-15" into its label and value. */
export function splitCriterion(text) {
  const at = text.indexOf(': ')
  return at < 0
    ? { label: '', value: text }
    : { label: text.slice(0, at), value: text.slice(at + 2) }
}

// Decimal places the official tables publish for each series.
export const indexDecimals = (series) => (series === 'taxa_legal' ? 6 : series === 'selic' ? 4 : 2)
