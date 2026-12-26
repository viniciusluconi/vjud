import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native'

import type { CalculationOptions, CalculationResult } from '@/api/types/calculo'
import { endSession } from '@/session'
import { useToasts } from '@/ui/toast'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { useCalculation } from './calculation'
import { CalculationScreen } from './CalculationScreen'
import { typedDecimal } from './DecimalInput'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const BASE = '/api/v1/viajud'
const CALCULATE = `POST ${BASE}/calculo`
const STATEMENT = `POST ${BASE}/calculo/documento`

const OPTIONS: CalculationOptions = {
  criterios: [
    {
      id: 'legal',
      nome: 'Legal: Lei 14.905/2024 e Tema 1.368/STJ',
      descricao: 'Até 29/08/2024, Selic; desde 30/08/2024, índice + taxa legal.',
      juros_anterior: 'selic',
      juros_posterior: 'taxa_legal'
    },
    {
      id: 'contratual',
      nome: 'Contratual: índice + juros fixos em todo o período',
      descricao: 'Juros convencionados no contrato.',
      juros_anterior: 'fixo',
      juros_posterior: 'fixo'
    },
    {
      id: 'correcao',
      nome: 'Somente correção monetária',
      descricao: 'Sem juros de mora.',
      juros_anterior: 'nenhum',
      juros_posterior: 'nenhum'
    }
  ],
  indices: [
    { id: 'ipca15', nome: 'IPCA-15 (IBGE)' },
    { id: 'inpc', nome: 'INPC (IBGE)' }
  ],
  metodos: [{ id: 'pro_rata', nome: 'pro rata die' }],
  marco: '2024-08-30',
  indice_padrao: 'inpc',
  metodo_padrao: 'pro_rata',
  status_indices: {
    series: [
      {
        serie: 'taxa_legal',
        nome: 'Taxa legal (BCB)',
        meses: 29,
        inicio: '2024-08',
        fim: '2026-12',
        ultimo_valor: 0.466737,
        fonte: 'BCB/SGS 29543',
        falhou: false
      },
      {
        serie: 'selic',
        nome: 'Selic mensal',
        meses: 0,
        inicio: null,
        fim: null,
        ultimo_valor: null,
        fonte: null,
        falhou: false
      }
    ],
    atualizado_em: null,
    atualizando: false
  }
}

// The server's own answer for an invented debt, and what the web writes for it.
const RESULT = {
  parametros: {
    data_calculo: '2026-12-22',
    autos: '0001234-56.2024.8.16.0021',
    credor: 'João da Silva',
    devedor: ''
  },
  parcelas: [
    {
      descricao: 'Valor da condenação',
      data: '2024-05-10',
      juros_desde: '2024-06-01',
      valor: 10000,
      valor_corrigido: 11473.09,
      juros_valor: 1938.35,
      total: 13411.44
    },
    {
      descricao: 'Custas',
      data: '2024-07-01',
      juros_desde: null,
      valor: 350.5,
      valor_corrigido: 399.55,
      juros_valor: 0,
      total: 399.55
    }
  ],
  abatimentos: [
    {
      descricao: 'Depósito judicial',
      data: '2025-03-10',
      valor: 2500,
      juros: 585.84,
      capital: 1914.16
    }
  ],
  bruto: 13810.99,
  abatido: 2967.93,
  subtotal: 10843.06,
  acrescimos: [
    { descricao: 'Multa (art. 523, § 1º, do CPC)', percentual: 10, valor: 1084.31 },
    { descricao: 'Acréscimo 2', percentual: 5.5, valor: 596.37 }
  ],
  total: 13608.05,
  avisos: ['IPCA-15 sem valor para 03/2025: considerado 0%.'],
  placeholders: {
    TOTAL_CALCULO: 'R$ 13.608,05 (treze mil seiscentos e oito reais e cinco centavos)'
  },
  criterios_texto: ['Índice de correção: IPCA-15 (IBGE)'],
  rotulo_juros: 'Juros (1,00% a.m. e Taxa Legal)',
  totais_parcelas: {
    valor: 10350.5,
    valor_corrigido: 11872.64,
    juros_valor: 1938.35,
    total: 13810.99
  }
} as unknown as CalculationResult

/** open draws the screen over a server that answers these routes. */
async function open(
  routes: Record<string, unknown> = {},
  permissions = ['viajud:read', 'viajud:write']
) {
  signInAs(permissions)
  useToasts.setState({ items: [] })
  openWith()
  const asked = serve({ [`GET ${BASE}/calculo/opcoes`]: OPTIONS, ...routes })
  await renderUi(<CalculationScreen />)
  await screen.findByText('Critérios')
  return asked
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
/** Touches what only answers later: the test does not wait for it. */
const start = (element: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(element))
const type = (label: string, text: string, at = 0) =>
  fireEvent.changeText(screen.getAllByLabelText(label)[at]!, text)
const sent = (asked: Asked[], what: string) => asked.find((request) => request.what === what)?.body
const notices = () => useToasts.getState().items.map(({ text }) => text)
/** A calendar cannot be touched here: it changes what its field changes. */
const setDate = (field: 'data' | 'juros_desde', value: string) =>
  act(async () =>
    useCalculation.setState(({ form }) => ({
      form: form && {
        ...form,
        parcelas: form.parcelas.map((row) => ({ ...row, [field]: value }))
      }
    }))
  )

beforeEach(() => endSession())

test('the form begins as the office set it up', async () => {
  await open()
  expect(screen.getByRole('button', { name: 'Índice de correção' })).toHaveAccessibilityValue({
    text: 'INPC (IBGE)'
  })
  expect(screen.getByText(/Até 29\/08\/2024, Selic/)).toBeOnTheScreen()
  expect(screen.queryByLabelText('Juros (% ao mês)')).toBeNull()
})

test('rows without an amount are not sent, and the rest goes as it was typed', async () => {
  const asked = await open({ [CALCULATE]: RESULT })
  await type('Autos (opcional)', '0001234-56.2024.8.16.0021')
  await type('Valor (R$)', 'R$ 1.234,56')
  await setDate('data', '2024-05-10')
  await press('Parcela')
  await press('Pagamento')
  await fireEvent.press(screen.getByRole('checkbox', { name: /^Multa de 10%/ }))
  await press('Calcular')
  await screen.findByText('Planilha de débitos judiciais')
  expect(sent(asked, CALCULATE)).toMatchObject({
    criterio: 'legal',
    indice: 'inpc',
    autos: '0001234-56.2024.8.16.0021',
    parcelas: [{ valor: 'R$ 1.234,56', data: '2024-05-10', juros_desde: null }],
    abatimentos: [],
    acrescimos: [{ descricao: 'Multa (art. 523, § 1º, do CPC)', percentual: 10 }]
  })
})

test('a rate that the criterion no longer shows does not go along', async () => {
  const asked = await open({ [CALCULATE]: RESULT })
  const choose = async (name: RegExp) => {
    await start(screen.getByRole('button', { name: 'Critério de juros' }))
    await fireEvent.press(await screen.findByRole('button', { name }))
  }
  await choose(/^Contratual/)
  await type('Juros (% ao mês)', '1,,5')
  await type('Juros desde 30/08/2024 (% ao mês)', '2')
  await choose(/^Legal/)
  await type('Valor (R$)', '100')
  await press('Calcular')
  await waitFor(() => expect(sent(asked, CALCULATE)).toBeTruthy())
  expect(sent(asked, CALCULATE)).toMatchObject({ taxa_anterior: '1', taxa_posterior: '1' })
})

test('an amount without the date of the interest says that it will have none', async () => {
  await open()
  const warning = /fica sem juros/
  expect(screen.queryByText(warning)).toBeNull()
  await type('Valor (R$)', '100')
  expect(screen.getByText(warning)).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('checkbox', { name: 'sem juros' }))
  expect(screen.queryByText(warning)).toBeNull()
})

test('VoiceOver, which does not reach the button inside the field, can empty the date', async () => {
  await open()
  const field = () => screen.getByRole('button', { name: 'Juros desde' })
  expect(field().props.accessibilityActions).toBeUndefined()
  await type('Valor (R$)', '100')
  await setDate('juros_desde', '2025-02-10')
  expect(field()).toHaveAccessibilityValue({ text: '10/02/2025' })
  expect(field().props.accessibilityActions).toEqual([{ name: 'clear', label: 'Limpar a data' }])
  await fireEvent(field(), 'accessibilityAction', { nativeEvent: { actionName: 'clear' } })
  expect(useCalculation.getState().form?.parcelas[0]?.juros_desde).toBe('')
})

test('the result has the numbers and the texts of the web', async () => {
  await open({ [CALCULATE]: RESULT })
  await press('Calcular')
  await screen.findByText('Planilha de débitos judiciais')
  for (const line of [
    'Data: 10/05/2024',
    'Valor original: 10.000,00',
    'Valor corrigido: 11.473,09',
    'Período dos juros: 01/06/2024 a 22/12/2026',
    'Total: 13.411,44',
    'Valor original: 350,50',
    'Juros (1,00% a.m. e Taxa Legal): 0,00',
    'Período dos juros: sem juros',
    'Valor original: 10.350,50',
    'Total: 13.810,99',
    'Valor pago: 2.500,00',
    'Imputado nos juros: 585,84',
    'Imputado no capital: 1.914,16',
    'Total das parcelas atualizadas: R$ 13.810,99',
    '(-) Abatimentos atualizados: -R$ 2.967,93',
    'Subtotal: R$ 10.843,06',
    'Multa (art. 523, § 1º, do CPC) (10,00%): R$ 1.084,31',
    'Acréscimo 2 (5,50%): R$ 596,37'
  ]) {
    // The space after "R$" does not break.
    expect(screen.getAllByLabelText(line.replaceAll('R$ ', 'R$\u00a0'))[0]).toBeOnTheScreen()
  }
  expect(screen.getByText('R$\u00a013.608,05')).toBeOnTheScreen()
  expect(
    screen.getByText(
      'R$ 13.608,05 (treze mil seiscentos e oito reais e cinco centavos), atualizado até 22/12/2026.'
    )
  ).toBeOnTheScreen()
  expect(screen.getByText('IPCA-15 sem valor para 03/2025: considerado 0%.')).toBeOnTheScreen()
  // The debtor was not given, so there is no line for them.
  expect(screen.getByText('Credor')).toBeOnTheScreen()
  expect(screen.queryByText('Devedor')).toBeNull()
})

test('the statement lists its files, also when only the DOCX could be made', async () => {
  await open({
    [STATEMENT]: {
      arquivos: [
        { tipo: 'calculo_docx', rotulo: 'DOCX', nome: 'Demonstrativo.docx', caminho: 'a/b.docx' }
      ],
      resultado: RESULT
    }
  })
  await press('Gerar demonstrativo (PDF e DOCX)')
  await screen.findByText('Demonstrativo · Word')
  expect(button('Abrir · Demonstrativo · Word')).toBeOnTheScreen()
  expect(screen.queryByText('Demonstrativo · PDF')).toBeNull()
})

test('a refusal says why and keeps the form and the last result', async () => {
  let refuse = false
  await open({
    [CALCULATE]: () => {
      if (refuse) throw new Refusal(400, 'Informe ao menos uma parcela.')
      return RESULT
    }
  })
  await type('Credor (opcional)', 'Maria')
  await press('Calcular')
  await screen.findByText('Planilha de débitos judiciais')
  refuse = true
  await press('Calcular')
  await waitFor(() => expect(notices()).toEqual(['Informe ao menos uma parcela.']))
  expect(screen.getByText('Planilha de débitos judiciais')).toBeOnTheScreen()
  expect(screen.getByLabelText('Credor (opcional)')).toHaveDisplayValue('Maria')
  expect(button('Calcular')).toBeEnabled()
})

test('what was filled in is there on coming back, and clearing it can be undone', async () => {
  await open()
  await type('Credor (opcional)', 'Maria')
  await screen.unmount()
  await renderUi(<CalculationScreen />)
  expect(await screen.findByLabelText('Credor (opcional)')).toHaveDisplayValue('Maria')
  await press('Limpar')
  expect(screen.getByLabelText('Credor (opcional)')).toHaveDisplayValue('')
  await act(async () => useToasts.getState().items[0]?.action?.onPress())
  expect(screen.getByLabelText('Credor (opcional)')).toHaveDisplayValue('Maria')
})

test('nothing of the calculation is left for the next person', async () => {
  let answer: (result: CalculationResult) => void = () => undefined
  await open({ [CALCULATE]: () => new Promise((resolve) => (answer = resolve)) })
  await type('Credor (opcional)', 'Maria')
  await start(button('Calcular'))
  await waitFor(() => expect(button('Calcular')).toBeDisabled())
  await act(() => endSession())
  await act(async () => answer(RESULT))
  expect(useCalculation.getState()).toEqual({ form: null, result: null, files: [], running: null })
  expect(notices()).toEqual([])
})

test('there is always one instalment, and the others can be removed', async () => {
  await open()
  await press('Parcela')
  await type('Descrição', 'Primeira', 0)
  await type('Descrição', 'Segunda', 1)
  await press('Remover parcela 1')
  expect(screen.getByLabelText('Descrição')).toHaveDisplayValue('Segunda')
  await press('Remover parcela 1')
  expect(screen.getByLabelText('Descrição')).toHaveDisplayValue('')
})

test('an index opens its last months, and one without data opens nothing', async () => {
  await open({
    [`GET ${BASE}/indices`]: ({ query }: Asked) => ({
      tabela: [{ competencia: '2026-12', valor: 0.466737, fonte: `de ${query.serie}` }]
    })
  })
  expect(screen.getByText('29 meses desde 2024')).toBeOnTheScreen()
  expect(screen.getByText(/Ainda não atualizados\./)).toBeOnTheScreen()
  expect(button(/Selic mensal/)).toBeDisabled()
  await press(/Taxa legal/)
  const table = within(await screen.findByText('de taxa_legal').then((cell) => cell.parent!))
  expect(table.getByText('0,466737%')).toBeOnTheScreen()
})

test('only who may write asks for new indexes', async () => {
  const asked = await open({ [`POST ${BASE}/indices/atualizar`]: true })
  await press('Atualizar')
  await waitFor(() => expect(notices()).toEqual(['Atualizando os índices…']))
  expect(button('Atualizar')).toBeDisabled()
  expect(asked.at(-1)?.what).toBe(`POST ${BASE}/indices/atualizar`)
  await screen.unmount()

  await open({}, ['viajud:read'])
  expect(screen.queryByRole('button', { name: 'Atualizar' })).toBeNull()
  expect(button('Calcular')).toBeEnabled()
})

test('the indexes are read until their update is over, and the ones left behind say so', async () => {
  jest.useFakeTimers()
  const [rate, selic] = OPTIONS.status_indices.series
  let status = OPTIONS.status_indices
  const asked = await open({
    [`GET ${BASE}/calculo/opcoes`]: () => ({ ...OPTIONS, status_indices: status }),
    [`POST ${BASE}/indices/atualizar`]: () => {
      status = { ...status, atualizando: true }
      return true
    }
  })
  const reads = () => asked.filter(({ what }) => what.endsWith('/calculo/opcoes')).length
  const wait = (time: number) => act(() => jest.advanceTimersByTimeAsync(time))
  // With what the answer takes to arrive.
  const CHECK = 3100
  const before = reads()
  await press('Atualizar')
  await wait(CHECK)
  expect(reads()).toBe(before + 1)
  expect(button('Atualizar')).toBeDisabled()

  status = { ...status, atualizando: false, series: [{ ...rate!, falhou: true }, selic!] }
  await wait(CHECK)
  expect(button('Atualizar')).toBeEnabled()
  expect(notices()).toContain('Nem todos os índices foram atualizados. Veja quais na lista.')
  const failed = 'A última atualização falhou. O Viajud tenta de novo sozinho.'
  expect(screen.getAllByText(failed)).toHaveLength(1)
  expect(button(/^Ver a tabela: Taxa legal .* A última atualização falhou/)).toBeEnabled()
  await wait(60_000)
  expect(reads()).toBe(before + 2)
  jest.useRealTimers()
})

test('without the options there is a way to try again', async () => {
  signInAs(['viajud:read'])
  let failing = true
  serve({
    [`GET ${BASE}/calculo/opcoes`]: () => {
      if (failing) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud.')
      return OPTIONS
    }
  })
  await renderUi(<CalculationScreen />)
  expect(await screen.findByText('Não foi possível acessar os dados do Viajud.')).toBeOnTheScreen()
  failing = false
  await press('Tentar novamente')
  expect(await screen.findByText('Critérios')).toBeOnTheScreen()
})

test('a lost connection is told, and nothing is sent again by itself', async () => {
  const asked = await open({
    [CALCULATE]: () => {
      throw new Dropped()
    }
  })
  await press('Calcular')
  await waitFor(() => expect(notices()).toEqual(['Sem resposta do VJud. Confira a sua conexão.']))
  expect(asked.filter(({ what }) => what === CALCULATE)).toHaveLength(1)
})

test('the number keyboard of another region still writes a decimal comma', () => {
  expect(typedDecimal('10', '10.', '.')).toBe('10,')
  expect(typedDecimal('10,5', '10,5.', '.')).toBe('10,5.')
  // Pasted, the points are of thousands.
  expect(typedDecimal('', '1.234,56', '.')).toBe('1.234,56')
  // In Brazil the point is only typed on purpose.
  expect(typedDecimal('10', '10.', ',')).toBe('10.')
})
