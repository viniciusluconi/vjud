import { queryOptions } from '@tanstack/react-query'
import { create } from 'zustand'

import type {
  CalculationForm,
  CalculationOptions,
  CalculationRequest,
  CalculationResult
} from '@/api/types/calculo'
import type { CaseFile } from '@/api/types/viajud'
import { queryClient } from '@/api/queries'
import { viajudApi } from '@/api/viajud'
import { onSignOut } from '@/session'
import { calculationPayload, ratesOf } from '@/shared/viajud'
import { toast } from '@/ui/toast'
import { viajudKeys } from '../courts'

interface Calculation {
  /** What was filled in. Null while nothing was, and the office's defaults show. */
  form: CalculationForm | null
  result: CalculationResult | null
  /** The statement's PDF and DOCX, when they were made. */
  files: CaseFile[]
}

interface CalculationState extends Calculation {
  /** What the server is doing. */
  running: 'calculate' | 'statement' | null
}

const EMPTY: CalculationState = { form: null, result: null, files: [], running: null }

/**
 * The calculation, kept while the person looks at a case and comes back. It has names and case numbers, so it
 * lives in memory only and ends with the session.
 */
export const useCalculation = create<CalculationState>(() => EMPTY)

export const clearCalculation = () => useCalculation.setState(EMPTY)

onSignOut(clearCalculation)

const INDEX_CHECK_MS = 3000

export const calculationQuery = queryOptions({
  queryKey: viajudKeys.calculation,
  queryFn: ({ signal }) => viajudApi.getCalculationOptions({ signal }),
  // Nothing tells when an update of the indexes ends: they are read again until it is over.
  refetchInterval: ({ state }) => state.data?.status_indices.atualizando && INDEX_CHECK_MS
})

/** updateIndexes asks the server to read the official sources, which it goes on doing by itself. */
export async function updateIndexes() {
  await viajudApi.updateIndexes()
  queryClient.setQueryData(
    calculationQuery.queryKey,
    (options) =>
      options && { ...options, status_indices: { ...options.status_indices, atualizando: true } }
  )
}

/** As the server reads an emptied rate. */
export const DEFAULT_RATE = '1'

/** requestOf is the web's request, without what was typed in a rate that the criterion does not show. */
function requestOf(form: CalculationForm, options: CalculationOptions): CalculationRequest {
  const rates = ratesOf(options.criterios.find(({ id }) => id === form.criterio))
  return calculationPayload({
    ...form,
    taxa_anterior: rates.before ? form.taxa_anterior : DEFAULT_RATE,
    taxa_posterior: rates.after ? form.taxa_posterior : DEFAULT_RATE
  })
}

/** run asks the server and keeps the answer, wherever the person is by then. True when there is a new result. */
async function run(
  kind: 'calculate' | 'statement',
  ask: () => Promise<Pick<Calculation, 'result' | 'files'>>
) {
  if (useCalculation.getState().running) return false
  useCalculation.setState({ running: kind })
  // The person may sign out while the server works: what it answers then is nobody's.
  const isOver = () => useCalculation.getState().running !== kind
  try {
    const answer = await ask()
    if (isOver()) return false
    useCalculation.setState({ ...answer, running: null })
    return true
  } catch (error) {
    if (isOver()) return false
    useCalculation.setState({ running: null })
    toast.error(error)
    return false
  }
}

export const calculate = (form: CalculationForm, options: CalculationOptions) =>
  run('calculate', async () => ({
    result: await viajudApi.calculate(requestOf(form, options)),
    files: []
  }))

/** createStatement calculates again and makes the PDF and the DOCX, so they always match what is shown. */
export const createStatement = (form: CalculationForm, options: CalculationOptions) =>
  run('statement', async () => {
    const { resultado, arquivos } = await viajudApi.createStatement(requestOf(form, options))
    return { result: resultado, files: arquivos ?? [] }
  })
