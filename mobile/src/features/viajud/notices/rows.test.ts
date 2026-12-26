import type { Notice } from '@/api/types/viajud'
import { courtCase, notice, waiver } from '../../../../testes/viajud'
import { describeCase, describeNotice, receiptsOf, stateMessage } from './rows'

const NO_COVER = { classe: '', juizo: '', parte: '' }

test('a case is described by its class and its court unit', () => {
  expect(describeCase(courtCase(1), 'TJPR')).toEqual([
    'Execução de Título Extrajudicial',
    '1ª Vara Cível/PR'
  ])
})

test('before its files are fetched, a case of Projudi is described by the party', () => {
  const item = courtCase(1, {
    capa: NO_COVER,
    intimacoes: [notice({ linhas: ['BELTRANA DE TAL', '2ª VARA CÍVEL DE CASCAVEL'] })]
  })
  expect(describeCase(item, 'TJPR')).toEqual(['Beltrana de Tal', '2ª Vara Cível de Cascavel/PR'])
})

test('on eproc the notice has the class, and the unit may only be a code', () => {
  const item = courtCase(1, {
    sistema: 'eproc_tjsc',
    capa: NO_COVER,
    intimacoes: [notice({ classe: 'CUMPRIMENTO DE SENTENÇA', juizo: 'JVE01CV01' })]
  })
  expect(describeCase(item, 'TJSC')).toEqual(['Cumprimento de Sentença', 'JVE01CV01'])
  expect(describeCase(courtCase(1, { capa: NO_COVER, intimacoes: [] }), 'TJPR')).toEqual([])
})

test('notices that start alike say what tells them apart', () => {
  const permit = (number: string) =>
    notice({ evento: `JUNTADA DE ALVARÁ DE LEVANTAMENTO Nº Alvará: ${number}` })
  const item = courtCase(1, { intimacoes: [permit('111'), permit('222')] })
  expect(describeNotice(item, item.intimacoes[1]!)).toBe('Enviada em 14/12/2026 · Nº Alvará: 222')
  expect(describeNotice(courtCase(1), notice({ data_envio: '' }))).toBe('')
})

test('under the state goes the advice, or how the case is going', () => {
  const resumo = {
    providencia: 'Juntar procuração',
    cliente: '',
    gerar_peca: true,
    depende_do_cliente: false,
    tem_mensagem_cliente: false,
    tem_regra_sugerida: false,
    termo: '24/12/2026'
  }
  const advised = (intimacoes: Notice[]) =>
    stateMessage(courtCase(1, { status: 'concluido', resumo, intimacoes }), waiver())
  // The court's own date shows beside it, and comes before the estimate.
  expect(advised([notice()])).toBe('Juntar procuração')
  expect(advised([notice({ final_prazo: '' })])).toBe(
    'Juntar procuração · prazo estimado 24/12/2026'
  )
  const running = courtCase(1, {
    status: 'coletando',
    mensagem: 'Projudi 0001201-00.2026.8.16.0999: documento 3 de 20…'
  })
  expect(stateMessage(running, waiver())).toBe('documento 3 de 20…')
})

test('a receipt belongs to its notice on Projudi, and to the case on eproc', () => {
  const item = courtCase(1, { recibos_renuncia: ['1', '2'] })
  expect(receiptsOf(item, waiver({ recibo: '9' }))).toEqual(['9'])
  expect(receiptsOf(item, null)).toEqual([])
  expect(receiptsOf(item, undefined)).toEqual(['1', '2'])
})
