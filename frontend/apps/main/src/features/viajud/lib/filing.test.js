import { describe, expect, it } from 'vitest'
import {
  applyEprocOptions,
  catalogMatches,
  eligibleDeadlines,
  eprocExtra,
  eprocForm,
  eprocItem,
  eprocPayload,
  eprocProblem,
  eprocReady,
  eprocWaiverPayload,
  hasDocumentNamed,
  isPdf,
  projudiItem,
  projudiPayload,
  projudiReady,
  projudiWaiverPayload,
  waiverReady
} from './filing'

const HASH = 'a'.repeat(64)

describe('Projudi filing', () => {
  const preview = {
    id: 1,
    numero: '0001',
    versao: 2,
    assinatura: 'sig',
    intimacoes: 1,
    arquivos: [{ nome: 'Petição.pdf', caminho: 'x/Petição.pdf' }]
  }
  const catalog = {
    tipos: { 10: 'PETIÇÃO - MANIFESTAÇÃO', 20: 'PETIÇÃO - ALVARÁ' },
    sugestao: '20',
    token: 'cat',
    assinatura: 'sig',
    versao: 2
  }

  it('starts with the suggested movement and never with urgency', () => {
    const item = projudiItem({ ...preview, urgente: true }, catalog)
    expect(item.tipo).toBe('20')
    expect(item.sugerido).toBe(true)
    expect(item.urgente).toBe(false)
  })

  it('leaves the movement empty when the suggestion is not in the catalogue', () => {
    const item = projudiItem(preview, { ...catalog, sugestao: 'zz' })
    expect(item.tipo).toBe('')
    expect(projudiReady([item])).toBe(false)
  })

  it('refuses a catalogue of another version', () => {
    expect(catalogMatches(preview, catalog)).toBe(true)
    expect(catalogMatches(preview, { ...catalog, versao: 3 })).toBe(false)
    expect(catalogMatches(preview, { ...catalog, assinatura: 'other' })).toBe(false)
  })

  it('needs every extra PDF uploaded and described', () => {
    const item = projudiItem(preview, catalog)
    item.anexos.push({ token: '', descricao: 'Comprovante' })
    expect(projudiReady([item])).toBe(false)
    item.anexos[0].token = 'tok'
    expect(projudiReady([item])).toBe(true)
    item.anexos[0].descricao = '  ab '
    expect(projudiReady([item])).toBe(false)
    expect(projudiReady([])).toBe(false)
  })

  it('builds the exact body', () => {
    const item = projudiItem(preview, catalog)
    item.anexos.push({ token: 'tok', descricao: ' Comprovante ', nome: 'c.pdf' })
    expect(projudiPayload([item], 'digital')).toEqual({
      itens: [
        {
          id: 1,
          versao: 2,
          assinatura: 'sig',
          tipo: '20',
          catalogo_token: 'cat',
          urgente: false,
          anexos: [{ token: 'tok', descricao: 'Comprovante' }]
        }
      ],
      digital: 'digital'
    })
  })
})

describe('waivers', () => {
  const preview = { id: 1, chave: HASH, versao: 1, assinatura: 'sig', conferir_cliente: true }

  it('asks to confirm the client’s pending matter', () => {
    expect(waiverReady(preview, false)).toBe(false)
    expect(waiverReady(preview, true)).toBe(true)
    expect(waiverReady({ ...preview, conferir_cliente: false }, false)).toBe(true)
    expect(waiverReady({ motivo: 'Já renunciado' }, true)).toBe(false)
    expect(waiverReady(null, true)).toBe(false)
  })

  it('builds the Projudi body, for one notice', () => {
    expect(projudiWaiverPayload(preview, true)).toEqual({
      id: 1,
      chave: HASH,
      versao: 1,
      assinatura: 'sig',
      confirmar: true,
      confirmar_pendencia_cliente: true
    })
  })

  it('removes the stuck PDFs from eproc only when asked', () => {
    const stuck = { ...preview, parados: [{ id: '5' }, { id: '6' }] }
    expect(eprocWaiverPayload(stuck, { clientChecked: false, removeStuck: false })).toEqual({
      versao: 1,
      assinatura: 'sig',
      confirmar: true,
      confirmar_pendencia_cliente: false,
      retirar: []
    })
    expect(eprocWaiverPayload(stuck, { removeStuck: true }).retirar).toEqual(['5', '6'])
  })
})

describe('eproc filing', () => {
  const lists = {
    eventos: ['PETIÇÃO', 'CONTESTAÇÃO'],
    tipos: ['PETIÇÃO', 'OUTROS'],
    sigilos: ['Padrão do eproc']
  }
  const preview = {
    id: 3,
    numero: '5001',
    versao: 2,
    assinatura: 'sig',
    evento: 'PETIÇÃO',
    prazos: [{ seq: 12, ato: 'Intimação', pendente: false }],
    previstos: [],
    gerados: [{ nome: 'Petição.pdf', caminho: 'x/Petição.pdf', sha256: HASH, tipo: 'PETIÇÃO' }]
  }
  const answer = {
    eventos: ['PETIÇÃO'],
    prazos: [12],
    tipos: ['PETIÇÃO', 'CÁLCULOS', 'OUTROS'],
    sigilos: ['Sem Sigilo (Nível 0)'],
    pendentes: [],
    obrigatorio: true
  }
  const start = (values = {}) => eprocItem({ ...preview, ...values }, lists)
  const queried = (values = {}, options = {}) =>
    applyEprocOptions(start(values), { ...answer, ...options })
  const upload = new File(['%PDF'], 'Comprovante.pdf', { type: 'application/pdf' })

  it('waits for eproc’s answer before it can be sent', () => {
    expect(eprocReady([start()])).toBe(false)
    expect(eprocReady([queried()])).toBe(true)
    expect(eprocReady([{ ...queried(), incluido: false }])).toBe(false)
    expect(eprocReady([queried(), { ...start(), incluido: false }])).toBe(true)
  })

  it('remembers a petition already filed for the same notices', () => {
    expect(start().jaProtocolada).toBe('')
    expect(start({ ja_protocolada: 'Evento 9' }).jaProtocolada).toBe('Evento 9')
  })

  it('checks the only deadline and leaves several for the agent to choose', () => {
    expect(queried().elegiveis).toEqual([{ ...preview.prazos[0], marcado: true }])
    const several = queried({ prazos: [{ seq: 12 }, { seq: 15 }] }, { prazos: [12, 15] })
    expect(several.elegiveis.map((deadline) => deadline.marcado)).toEqual([false, false])
    expect(eprocProblem(several)).toMatchObject({ field: 'prazos' })
  })

  it('takes deadlines the form lists once, and those still to be opened', () => {
    const deadlines = [
      { seq: 1 },
      { seq: 2 },
      { seq: 3, pendente: true },
      { seq: null },
      { seq: 4 }
    ]
    expect(eligibleDeadlines(deadlines, [1, 2, 2]).map((deadline) => deadline.seq)).toEqual([1, 3])
  })

  it('stops when the event is not offered, takes no documents or has no deadline to close', () => {
    const missing = applyEprocOptions(start(), { ...answer, eventos: ['OUTRO'] })
    expect(missing).toMatchObject({ evento: '', pronto: false })
    expect(queried({}, { tipos: [] }).pronto).toBe(false)
    expect(queried({}, { prazos: [] }).pronto).toBe(false)
    expect(queried({}, { prazos: [], obrigatorio: false }).pronto).toBe(true)
  })

  it('asks to replace the PDF of an earlier version', () => {
    const pending = { id: '9', nome: 'v1.pdf', sha256: HASH, versao: 1 }
    const item = queried(
      {},
      { pendentes: [pending, { id: '10', nome: 'x.pdf', sha256: HASH, versao: null }] }
    )
    expect(item.pendentes.map((pdf) => pdf.situacao)).toEqual(['anterior', 'avulso'])
    expect(eprocProblem(item)).toMatchObject({ field: 'pendentes' })
    item.pendentes[0].substituir = true
    expect(eprocProblem(item)).toBeNull()
    expect(eprocPayload(item).substituir).toEqual([pending])
  })

  it('sends extra PDFs as OUTROS with a description', () => {
    const item = queried()
    item.documentos.push(eprocExtra(item, upload))
    expect(eprocProblem(item)).toMatchObject({ key: 'viajud.filing.eproc.problem.description' })
    item.documentos[1].observacao = ' Comprovante de pagamento '
    expect(eprocProblem(item)).toBeNull()
    expect(eprocPayload(item).anexos).toEqual([
      {
        nome: 'Comprovante.pdf',
        tipo: 'OUTROS',
        sigilo: 'Padrão do eproc',
        observacao: 'Comprovante de pagamento'
      }
    ])
    expect(hasDocumentNamed(item, 'comprovante.PDF')).toBe(true)
  })

  it('refuses an extra PDF when the event has no OUTROS type', () => {
    const item = queried({}, { tipos: ['PETIÇÃO'] })
    item.documentos.push(eprocExtra(item, upload))
    expect(eprocProblem(item)).toMatchObject({ key: 'viajud.filing.eproc.problem.type' })
  })

  it('gives the petition the type the event requires, and stops when it is changed', () => {
    const embargos = {
      eventos: ['PETIÇÃO', 'EMBARGOS DE DECLARAÇÃO'],
      tipos: ['PETIÇÃO', 'EMBARGOS DE DECLARAÇÃO', 'OUTROS'],
      tipo_peca: 'EMBARGOS DE DECLARAÇÃO',
      tipo_exigido: 'EMBARGOS DE DECLARAÇÃO'
    }
    const item = applyEprocOptions(
      { ...start(), evento: 'EMBARGOS DE DECLARAÇÃO' },
      { ...answer, ...embargos }
    )
    expect(item.documentos[0].tipo).toBe('EMBARGOS DE DECLARAÇÃO')
    expect(eprocProblem(item)).toBeNull()
    item.documentos[0].tipo = 'PETIÇÃO'
    expect(eprocProblem(item)).toEqual({
      field: 'documentos',
      key: 'viajud.filing.eproc.problem.requiredType',
      params: { type: 'EMBARGOS DE DECLARAÇÃO' }
    })
    // Back to an event without that type.
    const back = applyEprocOptions(
      { ...item, evento: 'PETIÇÃO' },
      { ...answer, tipo_peca: 'PETIÇÃO', tipo_exigido: '' }
    )
    expect(back.documentos[0].tipo).toBe('PETIÇÃO')
    expect(eprocProblem(back)).toBeNull()
  })

  it('asks how the documents named in the petition go', () => {
    const item = queried({ previstos: ['Procuração'] })
    expect(eprocProblem(item)).toMatchObject({ field: 'conferencia' })
    item.conferencia = 'incluidos'
    expect(eprocProblem(item)).toMatchObject({ key: 'viajud.filing.eproc.problem.attachments' })
    item.conferencia = 'nos_autos'
    expect(eprocProblem(item)).toBeNull()
  })

  it('builds the exact order, with nothing the API does not know', () => {
    expect(eprocPayload(queried())).toEqual({
      confirmar: true,
      assinatura: 'sig',
      versao: 2,
      evento: 'PETIÇÃO',
      prazos: [12],
      substituir: [],
      gerados: [
        {
          nome: 'Petição.pdf',
          tipo: 'PETIÇÃO',
          sigilo: 'Padrão do eproc',
          observacao: '',
          sha256: HASH
        }
      ],
      anexos: [],
      conferencia_anexos: null
    })
  })

  it('puts the order and its PDFs in one form', () => {
    const item = queried()
    item.documentos.push({ ...eprocExtra(item, upload), observacao: 'Comprovante' })
    const form = eprocForm(item)
    expect(JSON.parse(form.get('pedido')).anexos).toHaveLength(1)
    expect(form.getAll('anexos').map((file) => file.name)).toEqual(['Comprovante.pdf'])
  })
})

describe('isPdf', () => {
  it('accepts only PDFs with content', () => {
    expect(isPdf({ name: 'a.PDF', size: 1 })).toBe(true)
    expect(isPdf({ name: 'a.pdf', size: 0 })).toBe(false)
    expect(isPdf({ name: 'a.docx', size: 9 })).toBe(false)
  })
})
