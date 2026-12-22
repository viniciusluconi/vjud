import { describe, expect, it } from 'vitest'
import { calculationPayload, newCalculation, ratesOf, splitCriterion } from './calculation'

describe('calculation', () => {
  const options = { criterios: [{ id: 'legal' }], indice_padrao: 'inpc', metodo_padrao: 'mensal' }
  const now = new Date('2026-12-22T12:00:00Z')

  it('starts with the office’s defaults', () => {
    expect(newCalculation(options, now)).toMatchObject({
      criterio: 'legal',
      indice: 'inpc',
      metodo_correcao: 'mensal',
      data_calculo: '2026-12-22'
    })
  })

  it('leaves out rows without a value and the interest of rows without interest', () => {
    const form = newCalculation(options, now)
    form.parcelas = [
      {
        descricao: 'A',
        valor: '100,00',
        data: '2024-01-01',
        juros_desde: '2024-02-01',
        sem_juros: false
      },
      {
        descricao: 'Custas',
        valor: '50',
        data: '2024-01-01',
        juros_desde: '2024-02-01',
        sem_juros: true
      },
      { descricao: 'Vazia', valor: ' ', data: '', juros_desde: '', sem_juros: false }
    ]
    form.abatimentos = [{ descricao: 'x', valor: '', data: '' }]
    form.multa = true
    form.acrescimos = [
      { descricao: 'Honorários', percentual: '20' },
      { descricao: 'z', percentual: '' }
    ]
    const body = calculationPayload(form)
    expect(body.parcelas.map((row) => row.juros_desde)).toEqual(['2024-02-01', null])
    expect(body.abatimentos).toEqual([])
    expect(body.acrescimos.map((row) => row.percentual)).toEqual([10, '20'])
    expect(body.indice_anterior).toBeUndefined()
  })

  it('asks only for the rates of the criterion', () => {
    expect(ratesOf({ juros_anterior: 'fixo', juros_posterior: 'taxa_legal' })).toEqual({
      before: true,
      after: false
    })
    expect(splitCriterion('Juros: taxa legal')).toEqual({ label: 'Juros', value: 'taxa legal' })
    expect(splitCriterion('Sem rótulo')).toEqual({ label: '', value: 'Sem rótulo' })
  })
})
