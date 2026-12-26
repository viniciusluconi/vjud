import { courtDay, parseCourtDate } from './dates'
import { foldText } from './text'

// The rules of a case on the lists of court notices: what state it is in, what can be done with it now
// and which filters it belongs to. The server applies the same rules for the numbers on the home
// screen, so a count and the list its link opens agree. Field names are the API's.

export const IN_PROGRESS = new Set([
  'na_fila',
  'coletando',
  'analisando',
  'calculando',
  'corrigindo',
  'gerando',
  'protocolando'
])

// How each state is painted: `new`, `progress`, `done`, `attention`, `error` or `plain`.
export const STATE_TONES = {
  nova: 'new',
  na_fila: 'progress',
  coletando: 'progress',
  analisando: 'progress',
  calculando: 'progress',
  corrigindo: 'progress',
  gerando: 'progress',
  protocolando: 'progress',
  concluido: 'done',
  sem_peca: 'attention',
  coletado: 'done',
  erro: 'error',
  cancelado: 'plain',
  cumprido: 'done',
  protocolado: 'done',
  incerto: 'attention',
  falhou: 'error',
  renunciado: 'done',
  renunciando: 'progress',
  renuncia_incerta: 'attention',
  renuncia_falhou: 'error',
  renuncia_parcial: 'attention'
}

// "eproc" is TJPR's, and the other courts' are "eproc_<court>".
export const isEproc = (system) => String(system || '').startsWith('eproc')
export const isProjudi = (system) => system === 'projudi'

const ANALYSED = ['concluido', 'sem_peca']
const WAIVER_STATES = {
  cumprido: 'renunciado',
  preparando: 'renunciando',
  enviando: 'renunciando',
  incerto: 'renuncia_incerta',
  falhou: 'renuncia_falhou',
  parcial: 'renuncia_parcial'
}

const isWaiving = (item) =>
  item.status === 'protocolando' && ['preparando', 'enviando'].includes(item.estado_renuncia)

export const hasPetition = (item) =>
  (item.arquivos || []).some((file) => file.tipo === 'peca_pdf' || file.tipo === 'peca_docx')

/**
 * caseState gives the state shown for a case.
 *
 * @param {object} item a case, as the API sends it
 * @param {object | null} [act] the waiver of one notice (an entry of `renuncia_atos`), for that
 *   notice's own state; left out for the state of the whole case
 */
export function caseState(item, act) {
  // On eproc a waiver uses the filing's own record (`renuncia_eproc.atual`).
  const eprocWaiver = isEproc(item.sistema) && item.renuncia_eproc?.atual
  if (item.protocolo) {
    return eprocWaiver ? 'renunciado' : isEproc(item.sistema) ? 'protocolado' : 'cumprido'
  }
  if (item.estado_protocolo === 'incerto') return eprocWaiver ? 'renuncia_incerta' : 'incerto'
  if (eprocWaiver && item.status === 'protocolando') return 'renunciando'
  if (eprocWaiver && item.estado_protocolo === 'falhou' && ANALYSED.includes(item.status)) {
    return 'renuncia_falhou'
  }
  const waiver = act === undefined ? item.estado_renuncia : act?.estado
  const waiving = isWaiving(item)
  if (
    WAIVER_STATES[waiver] &&
    (ANALYSED.includes(item.status) || waiving || waiver === 'cumprido')
  ) {
    return WAIVER_STATES[waiver]
  }
  // The other notices keep the analysis' state while the chosen deadline is being waived.
  if (act !== undefined && waiving) return hasPetition(item) ? 'concluido' : 'sem_peca'
  if (item.estado_protocolo === 'falhou' && item.status === 'concluido') return 'falhou'
  if (item.status === 'concluido' && item.nova_intimacao && !item.analise_atual) return 'nova'
  return item.status
}

/** isSelectable tells whether the agent can act on the case: not listed only, idle and not someone else's. */
export const isSelectable = (item, userId) =>
  !item.somente_lista &&
  !IN_PROGRESS.has(item.status) &&
  (!item.bloqueado_por || item.bloqueado_por === userId)

/** canFilePetition tells whether the case's current petition can be filed now. */
export function canFilePetition(item, userId) {
  return Boolean(
    isSelectable(item, userId) &&
    item.status === 'concluido' &&
    item.analise_atual &&
    !(isEproc(item.sistema) && item.tem_protocolo_incerto) &&
    (item.presente || item.ciencia_protocolo) &&
    !item.protocolo &&
    (!item.estado_protocolo || item.estado_protocolo === 'falhou') &&
    (!item.estado_renuncia || item.estado_renuncia === 'falhou') &&
    !item.recibos_renuncia?.length &&
    !item.renuncia_na_versao &&
    (item.arquivos || []).some((file) => file.tipo === 'peca_pdf')
  )
}

// ---------------------------------------------------------------- situation of a notice

/**
 * noticeSituation is 'ciencia' while the notice is unread at the court, or 'cumprimento' once its
 * deadline runs. If the app itself opened the notice and the filing did not end, the deadline runs
 * even before the list is read again.
 */
export function noticeSituation(notice, item) {
  if (isEproc(item?.sistema)) return notice.situacao === 'ciencia' ? 'ciencia' : 'cumprimento'
  return notice.situacao === 'cumprimento' || item?.prazo_correndo ? 'cumprimento' : 'ciencia'
}

export const SITUATIONS = ['ciencia', 'cumprimento']

export function inSituation(item, situations) {
  const notices = item.intimacoes || []
  if (!notices.length) {
    return isEproc(item.sistema) || situations.includes(noticeSituation({}, item))
  }
  return notices.some((notice) => situations.includes(noticeSituation(notice, item)))
}

/** noticeDue is the notice's deadline in milliseconds; while it is unread, the last day to read it. */
export const noticeDue = (notice) =>
  parseCourtDate(notice.final_prazo) ?? parseCourtDate(notice.ultimo_dia_ciencia)

/** mainNotice is the case's notice that is due first. */
export function mainNotice(item) {
  const notices = item.intimacoes || []
  if (!notices.length) return {}
  return [...notices].sort(
    (a, b) => (noticeDue(a) ?? Infinity) - (noticeDue(b) ?? Infinity)
  )[0]
}

/** courtDeadline is the nearest deadline the court itself gives for the case ("dd/mm/yyyy"), or ''. */
export const courtDeadline = (item) =>
  (item.intimacoes || [])
    .map((notice) => courtDay(notice.final_prazo))
    .filter(Boolean)
    .sort((a, b) => parseCourtDate(a) - parseCourtDate(b))[0] || ''

/** estimatedDeadline is the one the analysis worked out. It gives way to any date from the court. */
export const estimatedDeadline = (item) => (courtDeadline(item) ? '' : item.resumo?.termo || '')

/**
 * noticeRows gives the notices of a case in the chosen situations, each with its own deadline and
 * waiver. `index` is the notice's place in the case, the same as in `renuncia_atos`.
 */
export function noticeRows(item, situations = SITUATIONS) {
  const notices = item.intimacoes || []
  const actOf = (index) =>
    isProjudi(item.sistema) ? item.renuncia_atos?.[index] || null : undefined
  if (!notices.length) return [{ notice: {}, index: -1, act: undefined, key: String(item.id) }]
  const all = notices.map((_, index) => index)
  const chosen = all.filter((index) => situations.includes(noticeSituation(notices[index], item)))
  return (chosen.length ? chosen : all).map((index) => ({
    notice: notices[index],
    index,
    act: actOf(index),
    key: `${item.id}-${index}`
  }))
}

export const countNotices = (items, situations = SITUATIONS) =>
  items.reduce((total, item) => total + noticeRows(item, situations).length, 0)

/**
 * distinctiveText gives what tells a notice apart from others of its case that start with the same
 * words, such as three permits issued on one day ("Nº Alvará: 7244382026"). Empty when none.
 */
export function distinctiveText(item, notice) {
  const texts = (item.intimacoes || []).map((other) => String(other.evento || ''))
  const own = String(notice.evento || '')
  if (texts.length < 2 || new Set(texts).size < 2) return ''
  let end = 0
  while (texts.every((text) => text[end] !== undefined && text[end] === own[end])) end++
  end = own.lastIndexOf(' ', end) + 1 // back to the start of the word
  const label = own.slice(0, end).match(/(?:\S+\s)?\S+:\s*$/) // and to the number's label
  if (label) end -= label[0].length
  if (end < 15) return ''
  return own
    .slice(end)
    .replace(/^[\s.,;:–-]+/, '')
    .trim()
}

// ---------------------------------------------------------------- filters, search and order

const inState =
  (...states) =>
  (item) =>
    states.includes(caseState(item))

export const FILTERS = [
  { id: 'todas', test: () => true },
  { id: 'novas', test: (item) => item.status === 'nova' || Boolean(item.nova_intimacao) },
  {
    id: 'andamento',
    test: (item) => IN_PROGRESS.has(caseState(item)) || caseState(item) === 'renunciando'
  },
  { id: 'prontas', test: inState('concluido') },
  { id: 'sem_peca', test: inState('sem_peca', 'coletado') },
  {
    id: 'conferir',
    test: (item) =>
      Boolean(
        item.prazo_correndo ||
          item.prazo_aberto ||
          item.tem_protocolo_incerto ||
          item.tem_renuncia_incerta
      ) ||
      inState('incerto', 'renuncia_incerta', 'renuncia_parcial')(item)
  },
  { id: 'erro', test: inState('erro', 'cancelado', 'falhou', 'renuncia_falhou') },
  { id: 'minhas', test: (item, userId) => Boolean(userId) && item.bloqueado_por === userId }
]

export const filterById = (id) => FILTERS.find((filter) => filter.id === id) || FILTERS[0]

export const ORDERS = ['prazo', 'situacao', 'processo', 'intimacao']

function matchesSearch(item, term) {
  const text = [
    item.numero,
    String(item.numero || '').replace(/\D/g, ''),
    item.bloqueado_nome,
    item.resumo?.providencia,
    item.resumo?.cliente,
    ...(item.intimacoes || []).map((notice) => Object.values(notice).flat().join(' '))
  ].join(' ')
  return foldText(text).includes(term)
}

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

// What is empty (no deadline, no text) stays last in both directions.
function compareValues(a, b, sign) {
  const missing = (value) => value === '' || value === null || value === undefined
  if (missing(a) || missing(b)) return missing(a) - missing(b)
  return sign * (typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(a, b))
}

/**
 * listCases gives the cases of a list after its filters, each with its notices: a case appears once,
 * placed by its first notice, and its notices follow the same order. Ties go by the nearest deadline.
 *
 * @param {object[]} items
 * @param {object} [options] `order` is one of ORDERS and `direction` 'asc' or 'desc'; `stateName` gives
 *   the text of a state, to order the states from A to Z as they are read.
 * @returns {{ item: object, rows: object[] }[]}
 */
export function listCases(
  items,
  {
    situations = SITUATIONS,
    filter = 'todas',
    search = '',
    order = 'prazo',
    direction = 'asc',
    stateName = (state) => state,
    userId = null
  } = {}
) {
  const { test } = filterById(filter)
  const term = foldText(search.trim())
  const sign = direction === 'desc' ? -1 : 1
  const due = (item, row) => noticeDue(row.notice)
  const valueOf = {
    prazo: due,
    processo: (item) => String(item.numero || ''),
    intimacao: (item, row) => String(row.notice.evento || '').trim(),
    situacao: (item, row) => stateName(caseState(item, row.act))
  }[order]
  const compare = (a, b) => compareValues(a.value, b.value, sign) || compareValues(a.due, b.due, 1)
  return items
    .filter((item) => inSituation(item, situations) && test(item, userId))
    .filter((item) => !term || matchesSearch(item, term))
    .map((item) => {
      const rows = noticeRows(item, situations)
        .map((row) => ({ row, value: valueOf(item, row), due: due(item, row) }))
        .sort((a, b) => compare(a, b) || a.row.index - b.row.index)
      return { item, rows: rows.map(({ row }) => row), value: rows[0]?.value, due: rows[0]?.due }
    })
    .sort((a, b) => compare(a, b) || a.item.id - b.item.id)
    .map(({ item, rows }) => ({ item, rows }))
}

// ---------------------------------------------------------------- actions

/**
 * caseActions gives what the agent can do with a case now: the next step, shown as a button, the lock
 * and the rest, for the menu. An action has `action`, an i18n `label` and, when it needs more, `hint`,
 * `chave` (the notice to waive), `owner` (who holds the case) or `tab` (the case tab it opens).
 *
 * @param {object} item
 * @param {{ userId: number, canWrite: boolean, canFile: boolean, canManage: boolean }} agent
 * @param {{ onPage?: boolean, act?: object | null }} [options] `act` is the waiver of the row's notice.
 *   On the case page, with one notice the main button waives it; with several it leads to the notices.
 */
export function caseActions(item, agent, { onPage = false, act } = {}) {
  if (item.somente_lista) return { primary: null, others: [], lock: null }
  const free = isSelectable(item, agent.userId)
  const write = free && agent.canWrite
  const file = free && agent.canFile
  const eproc = isEproc(item.sistema)
  const state = caseState(item, act)
  const several = (item.intimacoes || []).length > 1
  const waivable = (item.renuncia_atos || []).filter((other) => other.pode)
  const waiverTarget =
    act !== undefined
      ? act?.pode
        ? act
        : null
      : !several && waivable.length === 1
        ? waivable[0]
        : null
  const waiveFromTab = onPage && act === undefined && several && waivable.length > 0
  // One waiver on eproc closes every deadline of the case.
  const eprocWaiver = eproc && item.renuncia_eproc?.pode
  const running = IN_PROGRESS.has(item.status)
  const canCancel =
    running &&
    item.status !== 'protocolando' &&
    ((agent.canWrite && item.bloqueado_por === agent.userId) || agent.canManage)
  const canFile = agent.canFile && canFilePetition(item, agent.userId)
  const fileLabel = eproc ? 'viajud.action.fileEproc' : 'viajud.action.fileProjudi'
  const eprocWaiverLabel = several ? 'viajud.action.waiveAllEproc' : 'viajud.action.waiveEproc'

  let primary = null
  if (item.tem_protocolo_incerto && agent.canFile) {
    const waiver = eproc && item.renuncia_eproc?.atual && item.estado_protocolo === 'incerto'
    primary = {
      action: 'conferir',
      label: waiver ? 'viajud.action.checkWaiver' : 'viajud.action.checkFiling',
      tab: 'intimacoes'
    }
  } else if (item.tem_renuncia_incerta && agent.canFile) {
    primary = { action: 'conferir', label: 'viajud.action.checkWaiver', tab: 'intimacoes' }
  } else if (canCancel) {
    primary = { action: 'cancelar', label: 'globals.messages.cancel', hint: 'viajud.action.cancel' }
  } else if (canFile) {
    primary = {
      action: 'protocolar',
      label: onPage ? fileLabel : 'viajud.action.file',
      hint: fileLabel
    }
  } else if (file && waiverTarget) {
    primary = { action: 'renunciar', label: 'viajud.action.waive', chave: waiverTarget.chave }
  } else if (file && eprocWaiver) {
    primary = {
      action: 'renunciar',
      label: several ? 'viajud.action.waiveAll' : 'viajud.action.waive',
      hint: eprocWaiverLabel
    }
  } else if (file && waiveFromTab) {
    primary = {
      action: 'renunciar',
      label: waivable.length > 1 ? 'viajud.action.waiveAll' : 'viajud.action.waive',
      hint: 'viajud.action.waiveFromTab',
      tab: 'intimacoes'
    }
  } else if (write && !item.versao && item.tem_coleta) {
    primary = {
      action: 'analisar',
      label: 'viajud.action.generate',
      hint: 'viajud.action.generateFromFiles'
    }
  } else if (write && (!item.versao || ['nova', 'erro', 'cancelado'].includes(state))) {
    primary = {
      action: 'gerar',
      label: item.versao ? 'viajud.action.generateAgain' : 'viajud.action.generate',
      hint: item.versao ? 'viajud.action.fetchAndGenerateAgain' : 'viajud.action.fetchAndGenerate'
    }
  } else if (!onPage && hasPetition(item)) {
    primary = { action: 'ver', label: 'viajud.action.viewPetition', tab: 'peca' }
  }

  const others = []
  const include = (action, label, extra = {}) => {
    if (primary?.action !== action) others.push({ action, label, ...extra })
  }
  if (write) {
    include(
      'gerar',
      item.versao ? 'viajud.action.generateAgainFetching' : 'viajud.action.fetchAndGenerate'
    )
    if (item.tem_coleta) {
      include(
        'analisar',
        item.versao ? 'viajud.action.generateAgainFromFiles' : 'viajud.action.generateFromFiles'
      )
    }
    include('coletar', 'viajud.action.fetchOnly')
  }
  if (canFile) include('protocolar', fileLabel)
  if (file && waiverTarget)
    include('renunciar', 'viajud.action.waive', { chave: waiverTarget.chave })
  if (file && waiveFromTab)
    include('renunciar', 'viajud.action.chooseWaiver', { tab: 'intimacoes' })
  if (file && eprocWaiver) include('renunciar', eprocWaiverLabel)
  if (!onPage && (item.arquivos || []).length) include('zip', 'viajud.action.downloadZip')
  if (!onPage && item.resumo?.tem_mensagem_cliente) include('copiar', 'viajud.action.copyMessage')

  let lock = null
  if (!running) {
    if (!item.bloqueado_por) {
      if (agent.canWrite) lock = { action: 'reservar', label: 'viajud.action.reserve', owner: null }
    } else if (item.bloqueado_por === agent.userId) {
      if (agent.canWrite) {
        lock = { action: 'liberar', label: 'viajud.action.release', owner: item.bloqueado_por }
      }
    } else if (agent.canManage) {
      include('assumir', 'viajud.action.takeOver', { owner: item.bloqueado_por })
      include('liberar', 'viajud.action.release', { owner: item.bloqueado_por })
    }
  }
  if (canCancel) include('cancelar', 'viajud.action.cancel')
  return { primary, others, lock }
}

/**
 * rowActions is caseActions for one notice of a list. Actions on the whole case go with its first
 * notice only; the others keep what is about them alone, waiving their own deadline.
 */
export function rowActions(item, row, agent, isFirst) {
  const { primary, others } = caseActions(item, agent, { act: row.act })
  if (isFirst) return { primary, others }
  const ofNotice = (action) => action?.action === 'renunciar' && Boolean(action.chave)
  return {
    primary: ofNotice(primary) ? primary : others.find(ofNotice) || null,
    others: []
  }
}

/** canReconcile: only who filed, or a manager, says how an uncertain filing or waiver ended. */
export const canReconcile = (record, agent) =>
  record.estado === 'incerto' &&
  agent.canFile &&
  (agent.canManage || record.usuario_id === agent.userId)

/**
 * rowMessage picks what to say under the state of a notice: the filing's result, the waiver's, the
 * analysis' advice or the progress. Returns a text from the server, or an i18n key with parameters.
 *
 * @returns {{ text?: string, key?: string, params?: object }}
 */
export function rowMessage(item, act) {
  if (item.protocolo) {
    return isEproc(item.sistema)
      ? { key: 'viajud.message.filedEproc', params: { receipt: item.protocolo } }
      : { key: 'viajud.message.receipt', params: { receipt: item.protocolo } }
  }
  if (item.estado_protocolo === 'incerto') return { text: item.mensagem_protocolo || '' }
  const waiving = isWaiving(item)
  const showWaiver = waiving || ANALYSED.includes(item.status)
  if (act?.estado === 'cumprido') return {}
  if (act?.estado && showWaiver) return { text: act.mensagem || '' }
  if (act !== undefined && waiving) return { key: 'viajud.message.waitingWaiver' }
  if (act === undefined && item.estado_renuncia === 'cumprido') return {}
  if (act === undefined && item.mensagem_renuncia && showWaiver)
    return { text: item.mensagem_renuncia }
  if (item.status === 'concluido' && item.mensagem_protocolo)
    return { text: item.mensagem_protocolo }
  const { providencia } = item.resumo || {}
  const termo = estimatedDeadline(item)
  if (
    !IN_PROGRESS.has(item.status) &&
    !['erro', 'cancelado'].includes(item.status) &&
    providencia
  ) {
    return termo
      ? { key: 'viajud.message.adviceDue', params: { advice: providencia, date: termo } }
      : { text: providencia }
  }
  return { text: item.mensagem || '', progress: true }
}

/** deadlineIsLive: a deadline is highlighted while the case is on the list and it is still owed. */
export const deadlineIsLive = (item, act) =>
  Boolean(
    item.presente &&
    (!isProjudi(item.sistema) ||
      ((!item.protocolo || item.prazo_aberto) &&
        (act === undefined ? item.estado_renuncia : act?.estado) !== 'cumprido'))
  )
