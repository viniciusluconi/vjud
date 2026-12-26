// The orders sent to the courts: how each filing dialog starts, when it may be sent and the exact body
// the API takes. Filing and waiving cannot be undone, so every rule here has a test.

export const MAX_PROJUDI_EXTRAS = 10
const MIN_DESCRIPTION = 3

export const isPdf = (file) => Boolean(file?.size) && /\.pdf$/i.test(file.name || '')

// ---------------------------------------------------------------- Projudi

/** projudiItem starts one case of a Projudi filing from its preview and its catalogue of movements. */
export function projudiItem(preview, catalog) {
  const types = Object.entries(catalog.tipos || {}).map(([value, label]) => ({
    value: String(value),
    label: String(label)
  }))
  const suggested = types.some((type) => type.value === String(catalog.sugestao))
    ? String(catalog.sugestao)
    : ''
  return {
    id: preview.id,
    numero: preview.numero,
    versao: preview.versao,
    assinatura: preview.assinatura,
    intimacoes: preview.intimacoes,
    arquivos: preview.arquivos || [],
    tipos: types,
    tipo: suggested,
    sugerido: Boolean(suggested),
    token: catalog.token || '',
    semCiencia: Boolean(catalog.sem_ciencia),
    // Never pre-checked, whatever the petition asks for: the agent decides.
    urgente: false,
    anexos: []
  }
}

/** catalogMatches: the catalogue must be of the same version the agent is reviewing. */
export const catalogMatches = (preview, catalog) =>
  catalog.assinatura === preview.assinatura && catalog.versao === preview.versao

const describedExtra = (extra) =>
  Boolean(extra.token) && extra.descricao.trim().length >= MIN_DESCRIPTION

export const projudiItemReady = (item) => Boolean(item.tipo) && item.anexos.every(describedExtra)

export const projudiReady = (items) => items.length > 0 && items.every(projudiItemReady)

export function projudiPayload(items, digital) {
  return {
    itens: items.map((item) => ({
      id: item.id,
      versao: item.versao,
      assinatura: item.assinatura,
      tipo: item.tipo,
      catalogo_token: item.token,
      urgente: item.urgente === true,
      anexos: item.anexos.map((extra) => ({
        token: extra.token,
        descricao: extra.descricao.trim()
      }))
    })),
    digital
  }
}

// ---------------------------------------------------------------- waivers

/** waiverReady: a pending matter with the client must be confirmed before waiving. */
export const waiverReady = (preview, clientChecked) =>
  Boolean(preview) && !preview.motivo && (!preview.conferir_cliente || clientChecked === true)

export const projudiWaiverPayload = (preview, clientChecked) => ({
  id: preview.id,
  chave: preview.chave,
  versao: preview.versao,
  assinatura: preview.assinatura,
  confirmar: true,
  confirmar_pendencia_cliente: clientChecked === true
})

export const eprocWaiverPayload = (preview, { clientChecked, removeStuck }) => ({
  versao: preview.versao,
  assinatura: preview.assinatura,
  confirmar: true,
  confirmar_pendencia_cliente: clientChecked === true,
  // All the stuck PDFs of the preview, or none.
  retirar: removeStuck === true ? (preview.parados || []).map((pdf) => pdf.id) : []
})

// ---------------------------------------------------------------- eproc

export const EPROC_DEFAULT_SECRECY = 'Padrão do eproc'
const OTHERS = /^outros\b/i

/** needsDescription: eproc asks for a description only when the type is OUTROS. */
export const needsDescription = (document) => OTHERS.test(document.tipo.trim())

const othersType = (types) => types.find((type) => OTHERS.test(type.trim())) || ''

/** eprocItem starts one case of an eproc filing from the preview. */
export function eprocItem(preview, { eventos, tipos, sigilos }) {
  return {
    id: preview.id,
    numero: preview.numero,
    versao: preview.versao,
    assinatura: preview.assinatura,
    providencia: preview.providencia || '',
    abrir: Boolean(preview.abrir),
    // The receipt of a petition already filed for these notices, which left a deadline open.
    jaProtocolada: preview.ja_protocolada || '',
    previstos: preview.previstos || [],
    prazos: preview.prazos || [],
    incluido: true,
    eventos: eventos || [],
    evento: (eventos || []).includes(preview.evento) ? preview.evento : (eventos || [])[0] || '',
    tipos: tipos || [],
    sigilos: sigilos || [],
    obrigatorio: false,
    tipoExigido: '',
    elegiveis: [],
    pendentes: [],
    documentos: (preview.gerados || []).map((file) => ({
      nome: file.nome,
      caminho: file.caminho,
      sha256: file.sha256,
      tipo: (tipos || []).includes(file.tipo) ? file.tipo : '',
      sigilo: (sigilos || [])[0] || EPROC_DEFAULT_SECRECY,
      observacao: '',
      arquivo: null
    })),
    conferencia: '',
    pronto: false
  }
}

/** eprocExtra is a PDF from the agent's computer: always OUTROS, with a mandatory description. */
export const eprocExtra = (item, file) => ({
  nome: file.name,
  tipo: othersType(item.tipos),
  sigilo: item.sigilos[0] || EPROC_DEFAULT_SECRECY,
  observacao: '',
  arquivo: file
})

export const hasDocumentNamed = (item, name) =>
  item.documentos.some((document) => document.nome.toLowerCase() === name.toLowerCase())

/**
 * eligibleDeadlines are the deadlines of the petition's notices the event can close: those the form
 * lists once, and those not opened yet, which eproc only lists after the filing opens them.
 */
export const eligibleDeadlines = (deadlines, offered) =>
  deadlines.filter(
    (deadline) =>
      deadline.seq &&
      (offered.filter((seq) => seq === deadline.seq).length === 1 ||
        (deadline.pendente && !offered.includes(deadline.seq)))
  )

/** resetEprocOptions clears what the last query gave, before a new one. */
export const resetEprocOptions = (item) => ({
  ...item,
  elegiveis: [],
  pendentes: [],
  pronto: false
})

/**
 * applyEprocOptions puts eproc's answer for the chosen event into the case: the events, the deadlines
 * it can close, the document types and the PDFs left in the court's selection.
 */
export function applyEprocOptions(item, options) {
  const events = options.eventos || []
  const event = events.includes(item.evento) ? item.evento : ''
  if (!event) return { ...resetEprocOptions(item), eventos: events, evento: '' }
  const eligible = eligibleDeadlines(item.prazos, options.prazos || [])
  const types = options.tipos || []
  const secrecy = [EPROC_DEFAULT_SECRECY, ...(options.sigilos || [])]
  return {
    ...item,
    eventos: events,
    evento: event,
    obrigatorio: Boolean(options.obrigatorio),
    tipoExigido: options.tipo_exigido || '',
    // The only deadline comes checked; among several the agent chooses.
    elegiveis: eligible.map((deadline) => ({ ...deadline, marcado: eligible.length === 1 })),
    pendentes: (options.pendentes || []).map((pdf) => ({
      documento: pdf,
      situacao:
        !pdf.versao || pdf.versao > item.versao
          ? 'avulso'
          : pdf.versao < item.versao
            ? 'anterior'
            : 'atual',
      substituir: false
    })),
    tipos: types,
    sigilos: secrecy,
    documentos: item.documentos.map((document, index) => ({
      ...document,
      tipo: document.arquivo
        ? othersType(types)
        : // The petition goes with the type eproc expects for the event.
          index === 0 && options.tipo_peca
          ? options.tipo_peca
          : types.includes(document.tipo)
            ? document.tipo
            : '',
      sigilo: secrecy.includes(document.sigilo) ? document.sigilo : secrecy[0]
    })),
    pronto: types.length > 0 && (!options.obrigatorio || eligible.length > 0)
  }
}

export const eprocReady = (items) => {
  const included = items.filter((item) => item.incluido)
  return included.length > 0 && included.every((item) => item.pronto)
}

/**
 * eprocProblem names what is missing in one case before sending: the field and an i18n key (with its
 * params), or null.
 */
export function eprocProblem(item) {
  if (item.obrigatorio && !item.elegiveis.some((deadline) => deadline.marcado)) {
    return { field: 'prazos', key: 'viajud.filing.eproc.problem.deadline' }
  }
  if (item.pendentes.some((pdf) => pdf.situacao === 'anterior' && !pdf.substituir)) {
    return { field: 'pendentes', key: 'viajud.filing.eproc.problem.replace' }
  }
  if (item.documentos.some((document) => !document.tipo)) {
    return { field: 'documentos', key: 'viajud.filing.eproc.problem.type' }
  }
  // eproc refuses the filing when no document has the type named after the event.
  if (
    item.tipoExigido &&
    !item.documentos.some((document) => document.tipo.trim() === item.tipoExigido)
  ) {
    return {
      field: 'documentos',
      key: 'viajud.filing.eproc.problem.requiredType',
      params: { type: item.tipoExigido }
    }
  }
  if (
    item.documentos.some((document) => needsDescription(document) && !document.observacao.trim())
  ) {
    return { field: 'documentos', key: 'viajud.filing.eproc.problem.description' }
  }
  if (item.previstos.length && !item.conferencia) {
    return { field: 'conferencia', key: 'viajud.filing.eproc.problem.conference' }
  }
  if (item.conferencia === 'incluidos' && item.documentos.length < 2) {
    return { field: 'documentos', key: 'viajud.filing.eproc.problem.attachments' }
  }
  return null
}

const eprocDocument = (document) => ({
  nome: document.nome,
  tipo: document.tipo.trim(),
  sigilo: document.sigilo,
  observacao: needsDescription(document) ? document.observacao.trim() : '',
  ...(document.sha256 ? { sha256: document.sha256 } : {})
})

export function eprocPayload(item) {
  return {
    confirmar: true,
    assinatura: item.assinatura,
    versao: item.versao,
    evento: item.evento,
    prazos: item.elegiveis.filter((deadline) => deadline.marcado).map((deadline) => deadline.seq),
    substituir: item.pendentes
      .filter((pdf) => pdf.substituir)
      .map(({ documento: { id, sha256, nome, versao } }) => ({ id, sha256, nome, versao })),
    gerados: item.documentos.filter((document) => !document.arquivo).map(eprocDocument),
    anexos: item.documentos.filter((document) => document.arquivo).map(eprocDocument),
    conferencia_anexos: item.conferencia || null
  }
}

/** eprocForm is the multipart body: the order in `pedido` and its PDFs, in the same order, in `anexos`. */
export function eprocForm(item) {
  const form = new FormData()
  form.append('pedido', JSON.stringify(eprocPayload(item)))
  for (const document of item.documentos) {
    if (document.arquivo) form.append('anexos', document.arquivo, document.arquivo.name)
  }
  return form
}
