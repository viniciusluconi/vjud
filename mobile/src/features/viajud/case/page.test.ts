import type { CaseDetail, FilingRecord, Notice, WaiverRecord } from '@/api/types/viajud'
import { caseDetail, notice, PETITION, waiver } from '../../../../testes/viajud'
import {
  alertsOf,
  caseTabs,
  courtUnitOf,
  datesOf,
  filingsToShow,
  firstTab,
  partiesOf,
  remarkOf,
  rowToAct,
  tabToShow
} from './page'

const ME = 7
const item = (fields: Partial<CaseDetail> = {}) => caseDetail(12, fields)
const eproc = (fields: Partial<CaseDetail> = {}) => item({ sistema: 'eproc', ...fields })
const filing = (fields: Partial<FilingRecord>) =>
  ({
    id: 1,
    assinatura: 'atual',
    estado: 'cumprido',
    recibo: null,
    mensagem: '',
    ...fields
  }) as FilingRecord
const names = (value: CaseDetail) => caseTabs(value).map((tab) => tab.value)

describe('tabs', () => {
  test('only what has something to show has a tab', () => {
    expect(names(item())).toEqual(['peca', 'intimacoes'])
    const full = item({
      resultado: { providencia: 'Recorrer' },
      versoes: [
        { versao: 2, arquivos: [PETITION] },
        { versao: 1, arquivos: [] }
      ] as unknown as CaseDetail['versoes'],
      coleta: { documentos: [{}, {}, {}] } as unknown as CaseDetail['coleta']
    })
    expect(caseTabs(full).map(({ value, count }) => [value, count])).toEqual([
      ['analise', undefined],
      ['peca', undefined],
      // A version without a petition does not count.
      ['peticoes', 1],
      ['intimacoes', 1],
      ['autos', 3]
    ])
  })

  test('a case without notices shows no zero beside the tab', () => {
    expect(caseTabs(item({ intimacoes: [] }))[1]!.count).toBeUndefined()
  })

  test('it opens at what matters most now', () => {
    const ready: Partial<CaseDetail> = {
      status: 'concluido',
      arquivos: [PETITION],
      resultado: { fase: 'x' }
    }
    expect(firstTab(item({ ...ready, tem_protocolo_incerto: true }))).toBe('intimacoes')
    expect(firstTab(item({ ...ready, tem_renuncia_incerta: true }))).toBe('intimacoes')
    expect(firstTab(item(ready))).toBe('peca')
    expect(firstTab(item({ ...ready, status: 'erro' }))).toBe('analise')
    expect(firstTab(item())).toBe('intimacoes')
  })

  test('a tab that is gone gives its place to another', () => {
    expect(tabToShow(item(), 'autos')).toBe('intimacoes')
    expect(tabToShow(item({ resultado: { fase: 'x' } }), 'autos')).toBe('analise')
    expect(tabToShow(item(), 'peca')).toBe('peca')
  })

  test('checking leads to the history with the uncertain act, and waiving to the notices', () => {
    const check = { action: 'conferir', label: '' } as const
    const filed = [filing({ estado: 'incerto' })]
    expect(rowToAct(item({ protocolos: filed, tem_protocolo_incerto: true }), check)).toBe(2)
    expect(rowToAct(item({ tem_renuncia_incerta: true }), check)).toBe(2)
    expect(rowToAct(item({ protocolos: filed, tem_renuncia_incerta: true }), check)).toBe(3)
    expect(rowToAct(item(), { action: 'renunciar', label: '' })).toBe(1)
  })
})

describe('summary', () => {
  test('the parties come from the analysis; without one, only Projudi knows the client', () => {
    const resultado = { cliente: 'Móveis Exemplo', parte_contraria: 'José Exemplo' }
    expect(partiesOf(item({ resultado }))).toBe('Móveis Exemplo × José Exemplo')
    expect(partiesOf(item({ resultado: { cliente: 'Móveis Exemplo' } }))).toBe('Móveis Exemplo')
    const intimacoes = [notice({ linhas: ['Ótica Exemplo', '1ª Vara Cível'] })]
    expect(partiesOf(item({ intimacoes }))).toBe('Ótica Exemplo')
    expect(partiesOf(eproc({ intimacoes }))).toBe('')
  })

  test('the class and the court unit are written as names, with the state', () => {
    expect(courtUnitOf(item(), 'TJPR')).toBe('Execução de Título Extrajudicial · 1ª Vara Cível/PR')
    const capa = { classe: '', juizo: '', parte: '' }
    const intimacoes = [notice({ classe: 'MONITÓRIA', juizo: 'CAS17VJ01' })]
    expect(courtUnitOf(eproc({ capa, intimacoes }), 'TJPR')).toBe('Monitória · CAS17VJ01')
  })

  test('the date is of the notice due first', () => {
    const intimacoes = [
      notice({ inicio_prazo: '15/12/2026', final_prazo: '07/01/2027' }),
      notice({ inicio_prazo: '17/12/2026 00:00:00', final_prazo: '24/12/2026 23:59:59' })
    ]
    expect(datesOf(item({ intimacoes }))).toEqual([
      { label: 'Prazo', start: '17/12/2026', value: '24/12/2026', live: true }
    ])
    // Off the list, it is no longer owed.
    expect(datesOf(item({ intimacoes, presente: false }))[0]!.live).toBe(false)
  })

  test('an unread notice shows until when to read it, beside the estimate of the analysis', () => {
    const intimacoes: Notice[] = [{ ultimo_dia_ciencia: '28/12/2026', situacao: 'ciencia' }]
    const resumo = { termo: '15 de janeiro' } as CaseDetail['resumo']
    const readUntil = { label: 'Ciência até', value: '28/12/2026', live: true }
    for (const of of [item, eproc]) {
      expect(datesOf(of({ intimacoes, resumo }))).toEqual([
        { label: 'Prazo estimado', value: '15 de janeiro', live: false },
        readUntil
      ])
      expect(datesOf(of({ intimacoes }))).toEqual([readUntil])
    }
    // The app itself opened the notice: there is nothing left to read.
    expect(datesOf(item({ intimacoes, ciencia_protocolo: true }))[0]!.live).toBe(false)
  })

  test('the estimate gives way to any date the court itself gives', () => {
    const intimacoes = [notice({ ultimo_dia_ciencia: '20/12/2026', final_prazo: '' }), notice()]
    const resumo = { termo: '15 de janeiro' } as CaseDetail['resumo']
    expect(datesOf(item({ intimacoes, resumo })).map(({ label }) => label)).toEqual(['Ciência até'])
  })
})

describe('alerts', () => {
  const keys = (fields: Partial<CaseDetail>) =>
    alertsOf(item(fields), ME, 'Projudi (TJPR)').map(({ key }) => key)

  test('a case with nothing to tell has none', () => {
    expect(keys({})).toEqual([])
    expect(keys({ bloqueado_por: ME })).toEqual([])
    // The badge already says it.
    expect(keys({ status: 'cancelado' })).toEqual([])
  })

  test('they come in the order of what matters most', () => {
    expect(
      keys({
        bloqueado_por: 9,
        status: 'erro',
        prazo_correndo: true,
        nova_intimacao: true,
        arquivos: [PETITION],
        renuncia_na_versao: true
      })
    ).toEqual(['owner', 'running', 'waived', 'error', 'new'])
    expect(keys({ status: 'coletando', presente: false })).toEqual(['progress', 'gone'])
  })

  test('a petition that left the notice on the list says what to look for at the court', () => {
    const filed = { prazo_aberto: true, protocolo: 'Evento 9' }
    const textOf = (value: CaseDetail) => {
      const [alert] = alertsOf(value, ME, 'eproc (TJPR)')
      expect(alert).toMatchObject({
        key: 'open',
        tone: 'warning',
        title: 'O tribunal ainda mostra esta intimação.'
      })
      return alert!.text
    }
    const again = /gere a peça de novo/
    expect(textOf(eproc(filed))).toMatch(/continua na lista do eproc \(TJPR\)/)
    expect(textOf(eproc(filed))).toMatch(again)
    // There is another version already, and on Projudi the same one may be filed.
    expect(textOf(eproc({ ...filed, protocolo: null }))).not.toMatch(again)
    expect(textOf(item(filed))).not.toMatch(again)
  })

  test('the progress comes without the name of the court and of the case', () => {
    const [alert] = alertsOf(
      item({ status: 'coletando', mensagem: 'Projudi (TJPR) 0001-1: baixando o processo…' }),
      ME,
      ''
    )
    expect(alert!.text).toBe('baixando o processo…')
    expect(alertsOf(item({ status: 'analisando' }), ME, '')[0]!.text).toBe('Processando…')
  })

  test('a petition over a waived deadline only matters while another is still owed', () => {
    const waived = { renuncia_na_versao: true, arquivos: [PETITION] }
    const done = waiver({ estado: 'cumprido', recibo: '1' })
    expect(keys({ ...waived, renuncia_atos: [done, waiver()] })).toEqual(['waived'])
    expect(keys({ ...waived, renuncia_atos: [done] })).toEqual([])
  })

  test('a case registered by its number never left a list', () => {
    const textOf = (fields: Partial<CaseDetail>) =>
      alertsOf(item({ presente: false, ...fields }), ME, '')[0]!.text
    expect(textOf({})).toBe('Este processo saiu da lista de intimações do tribunal.')
    expect(textOf({ intimacoes: [] })).toMatch(/cadastrado pelo número/)
  })
})

describe('histories', () => {
  test('on Projudi an old try that opened nothing is left out', () => {
    const old = { assinatura: 'antiga' }
    const protocolos = [
      filing({ id: 1, estado: 'falhou' }),
      filing({ id: 2, estado: 'falhou', ...old }),
      filing({ id: 3, estado: 'falhou', ciencia: true, ...old }),
      filing({ id: 4, estado: 'incerto', ...old }),
      filing({ id: 5, recibo: '123', ...old })
    ]
    const ids = (value: CaseDetail) => filingsToShow(value).map(({ id }) => id)
    expect(ids(item({ protocolos }))).toEqual([1, 3, 4, 5])
    expect(ids(eproc({ protocolos }))).toEqual([1, 2, 3, 4, 5])
  })

  test('what the court left to say of a petition that went through is not lost', () => {
    const recibo = 'Evento 15'
    const mensagem =
      'Petição protocolada no eproc. O formulário não mostrou o prazo do evento 12, que continua sem encerrar no eproc.'
    expect(remarkOf(filing({ recibo, mensagem }))).toBe(
      'O formulário não mostrou o prazo do evento 12, que continua sem encerrar no eproc.'
    )
    expect(remarkOf(filing({ recibo, mensagem: 'Petição protocolada no eproc.' }))).toBe('')
    // Without a receipt the whole message is already on the screen.
    expect(remarkOf(filing({ estado: 'falhou', mensagem }))).toBe('')
  })
})

test('the records of a waiver are not mistaken for filings', () => {
  const renuncias = [{ id: 1, estado: 'incerto' }] as WaiverRecord[]
  expect(filingsToShow(item({ renuncias }))).toEqual([])
})
