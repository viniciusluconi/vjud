import { describe, expect, it } from 'vitest'
import {
  canFilePetition,
  canReconcile,
  caseActions,
  caseState,
  countNotices,
  courtDeadline,
  deadlineIsLive,
  distinctiveText,
  estimatedDeadline,
  filterById,
  isSelectable,
  listCases,
  mainNotice,
  noticeRows,
  noticeSituation,
  rowActions,
  rowMessage
} from './cases'

const ME = 7
const agent = { userId: ME, canWrite: true, canFile: true, canManage: false }
const reader = { userId: ME, canWrite: false, canFile: false, canManage: false }
const pdf = { tipo: 'peca_pdf', nome: 'Petição.pdf', caminho: 'a/Petição.pdf' }

const make = (values = {}) => ({
  id: 1,
  sistema: 'projudi',
  numero: '0001234-56.2024.8.16.0021',
  intimacoes: [{ evento: 'INTIMAÇÃO', final_prazo: '10/01/2027', situacao: 'cumprimento' }],
  status: 'nova',
  presente: true,
  versao: 0,
  arquivos: [],
  ...values
})
const ready = (values = {}) =>
  make({
    status: 'concluido',
    versao: 1,
    analise_atual: true,
    tem_coleta: true,
    arquivos: [pdf],
    ...values
  })
const eprocReady = (values = {}) => ready({ sistema: 'eproc_tjsc', ...values })

describe('caseState', () => {
  it('keeps the processing state when nothing was sent to the court', () => {
    expect(caseState(make())).toBe('nova')
    expect(caseState(make({ status: 'analisando' }))).toBe('analisando')
    expect(caseState(ready())).toBe('concluido')
  })

  it('names a receipt after the act and the system', () => {
    expect(caseState(ready({ protocolo: '123' }))).toBe('cumprido')
    expect(caseState(eprocReady({ protocolo: 'Evento 9' }))).toBe('protocolado')
    expect(caseState(eprocReady({ protocolo: 'Evento 9', renuncia_eproc: { atual: true } }))).toBe(
      'renunciado'
    )
  })

  it('puts an uncertain filing before anything else', () => {
    expect(caseState(ready({ estado_protocolo: 'incerto' }))).toBe('incerto')
    expect(
      caseState(eprocReady({ estado_protocolo: 'incerto', renuncia_eproc: { atual: true } }))
    ).toBe('renuncia_incerta')
  })

  it('tells a failed filing from a failed eproc waiver', () => {
    expect(caseState(ready({ estado_protocolo: 'falhou' }))).toBe('falhou')
    expect(
      caseState(eprocReady({ estado_protocolo: 'falhou', renuncia_eproc: { atual: true } }))
    ).toBe('renuncia_falhou')
  })

  it('follows the eproc waiver while it is sent', () => {
    expect(caseState(eprocReady({ status: 'protocolando', renuncia_eproc: { atual: true } }))).toBe(
      'renunciando'
    )
    expect(caseState(eprocReady({ status: 'protocolando' }))).toBe('protocolando')
  })

  it('shows the Projudi waiver only after the analysis, except a settled one', () => {
    expect(caseState(ready({ estado_renuncia: 'falhou' }))).toBe('renuncia_falhou')
    expect(caseState(ready({ estado_renuncia: 'parcial' }))).toBe('renuncia_parcial')
    expect(caseState(make({ status: 'analisando', estado_renuncia: 'falhou' }))).toBe('analisando')
    expect(caseState(make({ status: 'analisando', estado_renuncia: 'cumprido' }))).toBe(
      'renunciado'
    )
  })

  it('gives each notice its own state while another deadline is waived', () => {
    const item = ready({ status: 'protocolando', estado_renuncia: 'enviando' })
    expect(caseState(item, { estado: 'enviando' })).toBe('renunciando')
    expect(caseState(item, null)).toBe('concluido')
    expect(caseState({ ...item, arquivos: [] }, null)).toBe('sem_peca')
  })

  it('goes back to new when a notice arrived after the petition', () => {
    expect(caseState(ready({ nova_intimacao: true, analise_atual: false }))).toBe('nova')
    expect(caseState(ready({ nova_intimacao: true }))).toBe('concluido')
  })
})

describe('canFilePetition', () => {
  it('accepts a current petition with its PDF', () => {
    expect(canFilePetition(ready(), ME)).toBe(true)
    expect(canFilePetition(ready({ bloqueado_por: ME }), ME)).toBe(true)
    expect(canFilePetition(ready({ estado_protocolo: 'falhou' }), ME)).toBe(true)
    expect(canFilePetition(ready({ presente: false, ciencia_protocolo: true }), ME)).toBe(true)
  })

  it.each([
    ['someone else holds it', { bloqueado_por: 9 }],
    ['the analysis is old', { analise_atual: false }],
    ['it left the list', { presente: false }],
    ['it was filed', { protocolo: '1' }],
    ['the filing is uncertain', { estado_protocolo: 'incerto' }],
    ['a waiver was made', { recibos_renuncia: ['9'] }],
    ['the version covers a waived deadline', { renuncia_na_versao: true }],
    ['a waiver is under way', { estado_renuncia: 'enviando' }],
    ['there is only a Word file', { arquivos: [{ tipo: 'peca_docx' }] }],
    ['it is listed only', { somente_lista: true }]
  ])('refuses when %s', (_, values) => {
    expect(canFilePetition(ready(values), ME)).toBe(false)
  })

  it('refuses on eproc while any filing of the case is uncertain', () => {
    expect(canFilePetition(eprocReady({ tem_protocolo_incerto: true }), ME)).toBe(false)
    expect(canFilePetition(eprocReady(), ME)).toBe(true)
  })
})

describe('caseActions', () => {
  const primary = (item, options) => caseActions(item, agent, options).primary
  const other = (item, options, who = agent) =>
    caseActions(item, who, options).others.map((a) => a.action)

  it('starts by generating the petition', () => {
    expect(primary(make())).toMatchObject({
      action: 'gerar',
      hint: 'viajud.action.fetchAndGenerate'
    })
    expect(primary(make({ tem_coleta: true }))).toMatchObject({ action: 'analisar' })
    expect(primary(make({ status: 'erro', versao: 2 }))).toMatchObject({
      action: 'gerar',
      label: 'viajud.action.generateAgain'
    })
  })

  it('files a ready petition', () => {
    expect(primary(ready())).toMatchObject({
      action: 'protocolar',
      hint: 'viajud.action.fileProjudi'
    })
    expect(primary(eprocReady(), { onPage: true })).toMatchObject({
      action: 'protocolar',
      label: 'viajud.action.fileEproc'
    })
    expect(other(ready())).toEqual(['gerar', 'analisar', 'coletar', 'zip'])
  })

  it('leads to the check of an uncertain result before anything else', () => {
    expect(primary(ready({ tem_protocolo_incerto: true }))).toMatchObject({
      action: 'conferir',
      label: 'viajud.action.checkFiling',
      tab: 'intimacoes'
    })
    expect(primary(ready({ tem_renuncia_incerta: true }))).toMatchObject({
      label: 'viajud.action.checkWaiver'
    })
  })

  it('waives the notice of the row, or the only notice of the page', () => {
    const act = { chave: 'k1', pode: true }
    const item = make({ status: 'sem_peca', versao: 1, renuncia_atos: [act] })
    expect(primary(item, { act })).toMatchObject({ action: 'renunciar', chave: 'k1' })
    expect(primary(item, { onPage: true })).toMatchObject({ action: 'renunciar', chave: 'k1' })
    expect(primary(item, { act: { chave: 'k1', pode: false } })).toBeNull()
  })

  it('sends several waivable notices to the notices tab of the page', () => {
    const item = make({
      status: 'sem_peca',
      versao: 1,
      intimacoes: [{}, {}],
      renuncia_atos: [
        { chave: 'a', pode: true },
        { chave: 'b', pode: true }
      ]
    })
    const action = primary(item, { onPage: true })
    expect(action).toMatchObject({
      action: 'renunciar',
      tab: 'intimacoes',
      label: 'viajud.action.waiveAll'
    })
    expect(action.chave).toBeUndefined()
  })

  it('waives every deadline of an eproc case at once', () => {
    const item = make({
      sistema: 'eproc',
      status: 'sem_peca',
      versao: 1,
      renuncia_eproc: { pode: true }
    })
    expect(primary(item)).toMatchObject({ action: 'renunciar', hint: 'viajud.action.waiveEproc' })
    expect(primary({ ...item, intimacoes: [{}, {}] })).toMatchObject({
      hint: 'viajud.action.waiveAllEproc'
    })
  })

  it('offers only cancelling while it runs', () => {
    const item = make({ status: 'analisando', bloqueado_por: ME })
    expect(caseActions(item, agent)).toEqual({
      primary: expect.objectContaining({ action: 'cancelar' }),
      others: [],
      lock: null
    })
    expect(primary(make({ status: 'analisando', bloqueado_por: 9 }))).toBeNull()
    expect(
      caseActions(make({ status: 'analisando', bloqueado_por: 9 }), { ...agent, canManage: true })
        .primary
    ).toMatchObject({ action: 'cancelar' })
    // A filing under way is never cancelled.
    expect(primary(make({ status: 'protocolando', bloqueado_por: ME }))).toBeNull()
  })

  it('locks and releases', () => {
    const manager = { ...agent, canManage: true }
    expect(caseActions(make(), agent).lock).toMatchObject({ action: 'reservar', owner: null })
    expect(caseActions(make({ bloqueado_por: ME }), agent).lock).toMatchObject({
      action: 'liberar',
      owner: ME
    })
    expect(caseActions(make({ bloqueado_por: 9 }), agent).lock).toBeNull()
    expect(other(make({ bloqueado_por: 9 }))).toEqual([])
    expect(other(make({ bloqueado_por: 9 }), {}, manager)).toEqual(['assumir', 'liberar'])
  })

  it('hides what the agent has no permission for', () => {
    expect(caseActions(make(), reader)).toEqual({ primary: null, others: [], lock: null })
    const { primary: view, others } = caseActions(
      ready({ resumo: { tem_mensagem_cliente: true }, tem_protocolo_incerto: true }),
      reader
    )
    expect(view).toMatchObject({ action: 'ver', tab: 'peca' })
    expect(others.map((a) => a.action)).toEqual(['zip', 'copiar'])
    // Writing without filing: the petition can be made again, not sent.
    const writer = { ...agent, canFile: false }
    expect(caseActions(ready(), writer).primary).toMatchObject({ action: 'ver' })
    expect(other(ready(), {}, writer)).not.toContain('protocolar')
  })

  it('does nothing with a case that is only listed', () => {
    expect(caseActions(make({ somente_lista: true }), agent)).toEqual({
      primary: null,
      others: [],
      lock: null
    })
  })
})

describe('rowActions', () => {
  const item = ready({
    intimacoes: [{ evento: 'A' }, { evento: 'B' }],
    renuncia_atos: [
      { chave: 'a', pode: true },
      { chave: 'b', pode: true }
    ]
  })
  const [first, second] = noticeRows(item, ['ciencia', 'cumprimento'])

  it('puts the case actions on the first notice and leaves the others their own waiver', () => {
    expect(rowActions(item, first, agent, true).primary).toMatchObject({ action: 'protocolar' })
    expect(rowActions(item, second, agent, false)).toMatchObject({
      primary: { action: 'renunciar', chave: 'b' },
      others: []
    })
  })
})

describe('notices', () => {
  it('reads the situation with each court’s own rule', () => {
    expect(noticeSituation({}, { sistema: 'eproc' })).toBe('cumprimento')
    expect(noticeSituation({ situacao: 'ciencia' }, { sistema: 'eproc' })).toBe('ciencia')
    expect(noticeSituation({}, { sistema: 'projudi' })).toBe('ciencia')
    expect(noticeSituation({}, { sistema: 'projudi', prazo_correndo: true })).toBe('cumprimento')
  })

  it('keeps each notice’s place, which is the place of its waiver', () => {
    const item = make({
      intimacoes: [{ situacao: 'ciencia' }, { situacao: 'cumprimento' }],
      renuncia_atos: [{ chave: 'a' }, { chave: 'b' }]
    })
    expect(noticeRows(item, ['cumprimento'])).toEqual([
      { notice: { situacao: 'cumprimento' }, index: 1, act: { chave: 'b' }, key: '1-1' }
    ])
    expect(countNotices([item, make({ id: 2 })])).toBe(3)
  })

  it('takes the notice due first, by its last day to be read while it is unread', () => {
    const early = { ultimo_dia_ciencia: '02/01/2027' }
    const item = make({ intimacoes: [{ final_prazo: '10/01/2027' }, early] })
    expect(mainNotice(item)).toBe(early)
    expect(mainNotice({ ...item, sistema: 'eproc' })).toBe(early)
  })

  it('lets the estimate of the analysis give way to a date from the court', () => {
    const resumo = { providencia: 'Recorrer', termo: '12/01/2027' }
    const item = make({
      resumo,
      intimacoes: [
        { ultimo_dia_ciencia: '02/01/2027' },
        { final_prazo: '03/02/2027 23:59:59' },
        { final_prazo: '10/01/2027 23:59:59' }
      ]
    })
    expect(courtDeadline(item)).toBe('10/01/2027')
    expect(estimatedDeadline(item)).toBe('')
    const unread = make({ resumo, intimacoes: [{ ultimo_dia_ciencia: '02/01/2027' }] })
    expect(courtDeadline(unread)).toBe('')
    expect(estimatedDeadline(unread)).toBe('12/01/2027')
    expect(estimatedDeadline(make({ intimacoes: undefined }))).toBe('')
  })

  it('finds what tells look-alike notices apart', () => {
    const evento = (n) => `EXPEDIÇÃO DE ALVARÁ ELETRÔNICO DE PAGAMENTO Nº Alvará: ${n}`
    const item = make({
      intimacoes: [{ evento: evento('7244382026') }, { evento: evento('7244392026') }]
    })
    expect(distinctiveText(item, item.intimacoes[0])).toBe('Nº Alvará: 7244382026')
    expect(distinctiveText(make(), make().intimacoes[0])).toBe('')
  })

  it('stops highlighting a deadline once it is met', () => {
    expect(deadlineIsLive(make())).toBe(true)
    expect(deadlineIsLive(make({ presente: false }))).toBe(false)
    expect(deadlineIsLive(make(), { estado: 'cumprido' })).toBe(false)
    expect(deadlineIsLive(make({ protocolo: '1' }))).toBe(false)
    // The court still lists the notice after the petition: some deadline is open.
    expect(deadlineIsLive(make({ protocolo: '1', prazo_aberto: true }))).toBe(true)
  })
})

describe('filters', () => {
  const inFilter = (id, item) => filterById(id).test(item, ME)

  it('matches the filters the server counts', () => {
    expect(inFilter('novas', ready({ nova_intimacao: true }))).toBe(true)
    expect(inFilter('andamento', make({ status: 'gerando' }))).toBe(true)
    expect(
      inFilter('andamento', eprocReady({ status: 'protocolando', renuncia_eproc: { atual: true } }))
    ).toBe(true)
    expect(inFilter('prontas', ready())).toBe(true)
    expect(inFilter('sem_peca', make({ status: 'coletado' }))).toBe(true)
    expect(inFilter('conferir', make({ prazo_correndo: true }))).toBe(true)
    expect(inFilter('conferir', eprocReady({ protocolo: 'Evento 9' }))).toBe(false)
    expect(inFilter('conferir', eprocReady({ protocolo: 'Evento 9', prazo_aberto: true }))).toBe(true)
    expect(inFilter('erro', ready({ estado_protocolo: 'falhou' }))).toBe(true)
    expect(inFilter('erro', make({ status: 'cancelado' }))).toBe(true)
    expect(inFilter('minhas', make({ bloqueado_por: ME }))).toBe(true)
    expect(inFilter('minhas', make({ bloqueado_por: 8 }))).toBe(false)
    expect(inFilter('unknown', make())).toBe(true)
  })
})

describe('listCases', () => {
  const list = [
    make({
      id: 1,
      numero: '0003',
      intimacoes: [{ final_prazo: '20/01/2027', situacao: 'cumprimento' }]
    }),
    make({
      id: 2,
      numero: '0002',
      status: 'erro',
      intimacoes: [
        { final_prazo: '30/01/2027', situacao: 'cumprimento' },
        { final_prazo: '05/01/2027', situacao: 'cumprimento', evento: 'SENTENÇA' }
      ]
    }),
    make({ id: 3, numero: '0001', intimacoes: [{ situacao: 'ciencia' }], bloqueado_nome: 'Márcia' })
  ]
  const ids = (options) => listCases(list, options).map(({ item }) => item.id)

  it('shows a case once, at its nearest deadline, with its notices in order', () => {
    expect(ids()).toEqual([2, 1, 3])
    expect(listCases(list)[0].rows.map((row) => row.index)).toEqual([1, 0])
  })

  it('places an unread notice of any court by the last day to read it', () => {
    const unread = make({
      id: 4,
      sistema: 'eproc',
      intimacoes: [{ situacao: 'ciencia', ultimo_dia_ciencia: '02/01/2027' }]
    })
    expect(listCases([...list, unread]).map(({ item }) => item.id)).toEqual([4, 2, 1, 3])
  })

  it('orders by number and by state', () => {
    expect(ids({ order: 'processo' })).toEqual([3, 2, 1])
    expect(ids({ order: 'situacao' })).toEqual([2, 1, 3])
  })

  it('turns the order around, keeping what has no deadline last', () => {
    expect(ids({ direction: 'desc' })).toEqual([2, 1, 3])
    expect(listCases(list, { direction: 'desc' })[0].rows.map((row) => row.index)).toEqual([0, 1])
    expect(ids({ order: 'processo', direction: 'desc' })).toEqual([1, 2, 3])
  })

  it('orders by the text of the notice and by the name of the state, without minding accents', () => {
    const notices = [
      make({ id: 1, intimacoes: [{ evento: 'Sentença' }] }),
      make({ id: 2, intimacoes: [{ evento: '' }] }),
      make({ id: 3, status: 'erro', intimacoes: [{ evento: 'Édito' }] }),
      make({ id: 4, intimacoes: [{ evento: 'despacho' }] })
    ]
    const order = (options) => listCases(notices, options).map(({ item }) => item.id)
    expect(order({ order: 'intimacao' })).toEqual([4, 3, 1, 2])
    expect(order({ order: 'intimacao', direction: 'desc' })).toEqual([1, 3, 4, 2])
    const stateName = (state) => ({ nova: 'Aguardando', erro: 'Erro' })[state]
    expect(order({ order: 'situacao', stateName })).toEqual([1, 2, 4, 3])
    expect(order({ order: 'situacao', direction: 'desc', stateName })).toEqual([3, 1, 2, 4])
  })

  it('filters by situation, state and text', () => {
    expect(ids({ situations: ['ciencia'] })).toEqual([3])
    expect(ids({ filter: 'erro' })).toEqual([2])
    expect(ids({ search: 'marcia' })).toEqual([3])
    expect(ids({ search: 'sentenca' })).toEqual([2])
  })
})

describe('rowMessage', () => {
  it('says the receipt with the system’s words', () => {
    expect(rowMessage(ready({ protocolo: '55' }))).toEqual({
      key: 'viajud.message.receipt',
      params: { receipt: '55' }
    })
    expect(rowMessage(eprocReady({ protocolo: 'Evento 9' })).key).toBe('viajud.message.filedEproc')
  })

  it('prefers the waiver of the row, then the filing, then the advice', () => {
    expect(rowMessage(ready(), { estado: 'falhou', mensagem: 'Não entrou' })).toEqual({
      text: 'Não entrou'
    })
    expect(rowMessage(ready({ mensagem_protocolo: 'Falhou' }))).toEqual({ text: 'Falhou' })
    const resumo = { providencia: 'Recorrer', termo: '12/01/2027' }
    expect(rowMessage(ready({ resumo, intimacoes: [{ evento: 'INTIMAÇÃO' }] }))).toEqual({
      key: 'viajud.message.adviceDue',
      params: { advice: 'Recorrer', date: '12/01/2027' }
    })
    // The row already shows the court's date.
    expect(rowMessage(ready({ resumo }))).toEqual({ text: 'Recorrer' })
    expect(rowMessage(make({ status: 'coletando', mensagem: 'Lendo' }))).toEqual({
      text: 'Lendo',
      progress: true
    })
  })

  it('explains the wait for another waiver', () => {
    const item = ready({ status: 'protocolando', estado_renuncia: 'enviando' })
    expect(rowMessage(item, null)).toEqual({ key: 'viajud.message.waitingWaiver' })
  })
})

describe('who can act', () => {
  it('selects only idle cases that are free or mine', () => {
    expect(isSelectable(make(), ME)).toBe(true)
    expect(isSelectable(make({ status: 'na_fila' }), ME)).toBe(false)
    expect(isSelectable(make({ bloqueado_por: 9 }), ME)).toBe(false)
  })

  it('lets who filed, or a manager, settle an uncertain result', () => {
    const record = { estado: 'incerto', usuario_id: 9 }
    expect(canReconcile(record, agent)).toBe(false)
    expect(canReconcile({ ...record, usuario_id: ME }, agent)).toBe(true)
    expect(canReconcile(record, { ...agent, canManage: true })).toBe(true)
    expect(canReconcile({ ...record, usuario_id: ME, estado: 'cumprido' }, agent)).toBe(false)
    expect(canReconcile({ ...record, usuario_id: ME }, { ...agent, canFile: false })).toBe(false)
  })
})
