#!/usr/bin/env node
// Checks that the environment has what the screens and the tests count on. Run it on a new environment:
// opening conversations or filing cases changes what it looks at.
import fs from 'node:fs'
import path from 'node:path'

import { addDays, Api, businessDay, isoDay, officeDay, readArgs, sleep, waitFor } from './comum.mjs'
import {
  AGENTS,
  CONTACTS,
  CONVERSATIONS,
  EMAIL_DOMAIN,
  JUNO,
  MACROS,
  NOTIFICATIONS,
  THREAD
} from './dados-atendimento.mjs'
import { CASES, RULES, YEAR } from './dados-viajud.mjs'

const HELP = `Uso: node verificar.mjs --pasta <pasta de trabalho> [--cenarios]

  --cenarios   também protocola, renuncia e lê listas com o robô fictício (cerca de 3 minutos).
               Muda os dados: depois disso, recrie o ambiente.`

const args = readArgs(process.argv.slice(2), { flags: ['cenarios', 'ajuda'], known: ['pasta'] })
if (args.ajuda || !args.pasta) {
  console.error(HELP)
  process.exit(args.ajuda ? 0 : 2)
}
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(path.resolve(args.pasta), name), 'utf8'))
const environment = read('ambiente.json')
const ids = read('ids.json')
const VIAJUD = '/api/v1/viajud'

let passed = 0
const failures = []
function check(name, actual, expected = true) {
  const same = JSON.stringify(actual) === JSON.stringify(expected)
  if (same) passed++
  else {
    failures.push(name)
    console.log(
      `FALHA  ${name}\n       esperado ${JSON.stringify(expected)}\n       recebido ${JSON.stringify(actual)}`
    )
  }
}

/** refused gives the status the server answers to what a person may not do. */
const refused = async (promise) => {
  try {
    await promise
    return 200
  } catch (error) {
    return error.status
  }
}

const count = (rows, test) => rows.filter(test).length
const tally = (values) =>
  Object.fromEntries(
    [...new Set(values)]
      .sort()
      .map((value) => [value, values.filter((other) => other === value).length])
  )

/** caseState is the state the web shows for a case (features/viajud/lib/cases.js). */
function caseState(item) {
  const eproc = item.sistema.startsWith('eproc')
  const waived = eproc && item.renuncia_eproc?.atual
  const analysed = ['concluido', 'sem_peca'].includes(item.status)
  if (item.protocolo) return waived ? 'renunciado' : eproc ? 'protocolado' : 'cumprido'
  if (item.estado_protocolo === 'incerto') return waived ? 'renuncia_incerta' : 'incerto'
  if (waived && item.status === 'protocolando') return 'renunciando'
  if (waived && item.estado_protocolo === 'falhou' && analysed) return 'renuncia_falhou'
  const waiver = {
    cumprido: 'renunciado',
    preparando: 'renunciando',
    enviando: 'renunciando',
    incerto: 'renuncia_incerta',
    falhou: 'renuncia_falhou',
    parcial: 'renuncia_parcial'
  }[item.estado_renuncia]
  if (waiver && (analysed || waiver === 'renunciado' || waiver === 'renunciando')) return waiver
  if (item.estado_protocolo === 'falhou' && item.status === 'concluido') return 'falhou'
  if (item.status === 'concluido' && item.nova_intimacao && !item.analise_atual) return 'nova'
  return item.status
}

const STATES = {
  'projudi-nova': 'nova',
  'projudi-duas-intimacoes': 'nova',
  'projudi-nova-depois-da-analise': 'nova',
  'projudi-na-fila': 'na_fila',
  'projudi-completo': 'concluido',
  'projudi-concluido-sem-ciencia': 'concluido',
  'projudi-sem-peca': 'sem_peca',
  'projudi-coletado': 'coletado',
  'projudi-erro': 'erro',
  'projudi-cancelado': 'cancelado',
  'projudi-coletando': 'coletando',
  'projudi-analisando': 'analisando',
  'projudi-protocolando': 'protocolando',
  'projudi-cumprido': 'cumprido',
  'projudi-incerto': 'incerto',
  'projudi-falhou': 'falhou',
  'projudi-renunciado': 'renunciado',
  'projudi-renunciando': 'renunciando',
  'projudi-renuncia-incerta': 'renuncia_incerta',
  'projudi-renuncia-falhou': 'renuncia_falhou',
  'projudi-renuncia-parcial': 'renuncia_parcial',
  'projudi-recurso-so-lista': 'nova',
  'projudi-recurso-coletavel': 'nova',
  'projudi-vencido': 'concluido',
  'eproc-nova': 'nova',
  'eproc-completo': 'concluido',
  'eproc-protocolado': 'protocolado',
  'eproc-incerto': 'incerto',
  'eproc-falhou': 'falhou',
  'eproc-renunciado': 'renunciado',
  'eproc-renunciando': 'renunciando',
  'eproc-renuncia-incerta': 'renuncia_incerta',
  'eproc-renuncia-falhou': 'renuncia_falhou',
  'eproc-calculando': 'calculando',
  'eproc-corrigindo': 'corrigindo',
  'eproc-gerando': 'gerando',
  'eproc-depende-do-cliente': 'sem_peca',
  'eproc-cadastrado': 'coletado',
  'tjsc-nova': 'nova',
  'tjsc-concluido': 'concluido',
  'tjsc-coletado': 'coletado',
  'tjrs-concluido': 'concluido',
  'tjrs-nova': 'nova',
  'jfpr-nova': 'nova',
  'jfpr-sem-peca': 'sem_peca',
  'tjpr-segundo-grau': 'nova',
  'trf4-segundo-grau': 'nova'
}

// -------------------------------------------------------------------------------------- the checks

const people = {}

async function agents() {
  for (const { key } of AGENTS) {
    people[key] = await new Api(environment.servidor).login(`${key}@${EMAIL_DOMAIN}`)
  }
  const { helena, rafael, camila, bruno } = people
  const permissions = async (person) =>
    (await person.get('/api/v1/agents/me')).permissions
      .filter((name) => name.startsWith('viajud:'))
      .sort()
  check('Helena tem as quatro permissões do Viajud', await permissions(helena), [
    'viajud:file',
    'viajud:manage',
    'viajud:read',
    'viajud:write'
  ])
  check('Rafael lê e escreve no Viajud', await permissions(rafael), ['viajud:read', 'viajud:write'])
  check('Camila não tem o Viajud', await permissions(camila), [])
  check('Bruno só lê o Viajud', await permissions(bruno), ['viajud:read'])
  check('Camila é recusada no Viajud', await refused(camila.get(`${VIAJUD}/estado`)), 403)
  check(
    'Bruno é recusado nas conversas',
    await refused(bruno.get('/api/v1/conversations/all')),
    403
  )
  check(
    'Rafael não protocola',
    await refused(rafael.post(`${VIAJUD}/protocolos/projudi/previa`, { ids: [1] })),
    403
  )
  check(
    'Bruno vê o Início do Viajud',
    (await bruno.get(`${VIAJUD}/inicio`)).hoje,
    isoDay(officeDay())
  )
  check(
    'senha errada é recusada',
    (await refused(new Api(environment.servidor).login(`helena@${EMAIL_DOMAIN}`, 'errada'))) >= 400
  )
  const refusal = await helena.post(`${VIAJUD}/regras`, { texto: 'Sem IA' }).catch((error) => error)
  check('as mensagens do servidor vêm em português', /chave de API/.test(refusal.body?.message))
  const settings = await helena.get('/api/v1/config')
  check('nome do site', settings['app.site_name'], 'Vjud')
  check('idioma', settings['app.lang'], 'pt-BR')
}

const page = (person, route) => person.get(`${route}?page=1&page_size=100`)

async function conversations() {
  const { helena, camila } = people
  const all = await page(helena, '/api/v1/conversations/all')
  check('total de conversas', all.total, CONVERSATIONS.length)
  check(
    'conversas por situação',
    tally(all.results.map((row) => row.status)),
    tally(CONVERSATIONS.map((item) => item.status))
  )
  const find = (key) => all.results.find((row) => row.uuid === ids.conversas[key].uuid)
  // Only what the contact wrote counts as unread.
  const unread = ({ messages, unread: last = 0 }) =>
    count(
      messages.slice(messages.length - last),
      ([, who, , options]) => who === 'c' && !options?.act
    )
  for (const item of CONVERSATIONS) {
    check(`não lidas em ${item.key}`, find(item.key).unread_message_count, unread(item))
  }
  check('a conversa longa está fixada', find('whatsapp-longa').pinned)
  const mine = (key) => (item) =>
    item.agent === key && item.status !== 'Resolved' && item.status !== 'Closed'
  const list = async (person, name) => (await page(person, `/api/v1/conversations/${name}`)).results
  check(
    'atribuídas à Helena, em aberto',
    count(await list(helena, 'assigned'), (row) => !['Resolved', 'Closed'].includes(row.status)),
    count(CONVERSATIONS, mine('helena'))
  )
  check('menções à Helena', (await list(helena, 'mentioned')).length, 2)
  check(
    'sem responsável',
    count(await list(helena, 'unassigned'), (row) => row.status === 'Open'),
    count(CONVERSATIONS, (item) => !item.agent && !item.team && item.status === 'Open')
  )
  const team = await page(camila, `/api/v1/teams/${ids.equipes.cobranca}/conversations/unassigned`)
  check(
    'fila da equipe Cobrança',
    count(team.results, (row) => row.status === 'Open'),
    count(
      CONVERSATIONS,
      (item) => !item.agent && item.team === 'cobranca' && item.status === 'Open'
    )
  )
  check('rascunho da Helena', (await helena.get('/api/v1/drafts')).length, 1)
  await longChat()

  const mail = await page(
    helena,
    `/api/v1/conversations/${ids.conversas['email-contrato'].uuid}/messages`
  )
  const html = mail.results.filter((row) => row.type === 'incoming')
  check(
    'e-mails com cópia',
    html.every((row) => row.meta.cc?.length === 1)
  )
  check(
    'o e-mail guarda o script, para o app provar que não o executa',
    count(html, (row) => /<script/i.test(row.content)),
    1
  )
  check('avaliação do cliente', await csat(helena), 5)
}

const csat = async (person) => {
  const { results } = await page(
    person,
    `/api/v1/conversations/${ids.conversas.avaliada.uuid}/messages`
  )
  return results.find((row) => row.meta.is_csat)?.meta.submitted_rating
}

/** longChat looks at the conversation that has one message of each kind. */
async function longChat() {
  const { helena } = people
  const route = `/api/v1/conversations/${ids.conversas['whatsapp-longa'].uuid}/messages`
  const { results, total } = await page(helena, route)
  const { messages } = CONVERSATIONS.find((item) => item.key === 'whatsapp-longa')
  const option = (name) => count(messages, ([, , , options]) => options?.[name])
  check('mensagens da conversa longa', total, messages.length)
  check('a conversa longa tem 60 mensagens ou mais', total >= 60)
  check(
    'atividades',
    count(results, (row) => row.type === 'activity'),
    option('act')
  )
  check(
    'notas privadas',
    count(results, (row) => row.private && row.type !== 'activity'),
    option('note')
  )
  check(
    'citações',
    count(results, (row) => row.meta.reply_to?.uuid),
    option('quote')
  )
  check(
    'reações',
    count(results, (row) => row.meta.reactions?.length),
    option('react')
  )
  check(
    'falhas',
    count(results, (row) => row.status === 'failed'),
    1
  )
  check(
    'pendentes',
    count(results, (row) => row.status === 'pending'),
    1
  )
  check(
    'apagadas',
    count(results, (row) => row.meta.deleted_at),
    2
  )
  check(
    'editadas',
    count(results, (row) => row.meta.edited_at),
    1
  )
  check(
    'encaminhadas',
    count(results, (row) => row.meta.forwarded),
    1
  )
  check(
    'não suportadas',
    count(results, (row) => row.meta.wa_unsupported),
    1
  )
  check(
    'transcritas',
    count(results, (row) => row.meta.transcript),
    1
  )
  const files = results.flatMap((row) => row.attachments)
  check('anexos por tipo', tally(files.map((file) => file.name.split('.').pop())), {
    docx: 1,
    ogg: 1,
    pdf: 3,
    png: 2
  })
  const signatures = { docx: 'PK', ogg: 'OggS', pdf: '%PDF', png: '\x89PNG' }
  for (const file of files) {
    const url = file.url.startsWith('http') ? file.url.replace(environment.servidor, '') : file.url
    const response = await helena.request('GET', url, { raw: true })
    const start = Buffer.from(await response.arrayBuffer()).toString('latin1', 0, 4)
    const kind = file.name.split('.').pop()
    check(`o anexo ${file.name} abre`, start.startsWith(signatures[kind]))
  }
}

async function shortcutsAndContacts() {
  const { helena, camila, rafael } = people
  const visible = (key, teams) =>
    count(
      MACROS,
      (macro) =>
        macro.visibility === 'all' ||
        macro.owner === key ||
        (macro.visibility === 'team' && teams.includes(macro.team))
    )
  const macros = async (person) => (await person.get('/api/v1/macros/search?view=replying')).length
  check('respostas prontas da Helena', await macros(helena), visible('helena', ['cobranca']))
  check('respostas prontas da Camila', await macros(camila), visible('camila', ['cobranca']))
  check('visões da Helena', (await helena.get('/api/v1/views/me')).length, 2)
  check('visões compartilhadas com o Rafael', (await rafael.get('/api/v1/views/shared')).length, 2)
  const contacts = await page(helena, '/api/v1/contacts')
  check('total de contatos', contacts.total, CONTACTS.length)
  check(
    'contatos bloqueados',
    count(contacts.results, (row) => !row.enabled),
    1
  )
  check(
    'contatos sem e-mail',
    count(contacts.results, (row) => !row.email),
    count(CONTACTS, (c) => !c.email)
  )
  const marcos = ids.contatos['marcos.antunes']
  check('anotações do contato', (await helena.get(`/api/v1/contacts/${marcos}/notes`)).length, 2)
  check('atributos', (await helena.get('/api/v1/custom-attributes?applies_to=contact')).length, 4)
  // From 8 h of a working day, the server also reminds of the deadlines at hand.
  const notifications = (await helena.get('/api/v1/notifications?page=1&page_size=50')).filter(
    (row) => !/ prazos? vence/.test(row.title)
  )
  check('avisos da Helena', notifications.length, NOTIFICATIONS.length)
  check(
    'avisos por ler',
    count(notifications, (row) => !row.is_read),
    count(NOTIFICATIONS, (row) => !row.read)
  )
  const [thread] = await helena.get('/api/v1/ai/threads')
  check('conversa com a IA', [thread.name, thread.pending], ['Íris', 1])
  const messages = await helena.get(`/api/v1/ai/threads/${ids.assistente}/messages`)
  check('mensagens com a IA', messages.length, THREAD.length)

  const { messages: juno } = await helena.get('/api/v1/juno/messages')
  check('mensagens com o Juno', juno.length, JUNO.length)
  check(
    'o que o Juno fez',
    juno.at(-1).steps.map(({ action, conversation_uuid: uuid }) => [action, uuid]),
    [false, true, true].map((action) => [action, ids.conversas['whatsapp-longa'].uuid])
  )
}

// A petition does not take a case off the list while the court still lists its notice.
const settled = (item) =>
  (item.filing?.estado === 'cumprido' && Boolean(item.filing.renuncia)) ||
  (item.waivers || []).filter(
    (waiver) => typeof waiver.notice === 'number' && waiver.estado === 'cumprido'
  ).length === item.notices.length

async function courtCases() {
  const { helena, bruno } = people
  const { sistemas } = await helena.get(`${VIAJUD}/estado`)
  check(
    'tribunais com acesso',
    count(sistemas, (court) => court.configurado),
    7
  )
  const { listas } = await helena.get(`${VIAJUD}/inicio`)
  check('a lista da JFPR está sendo lida', listas.eproc_jfpr.atualizando)
  check('o login do TJRS está parado', listas.eproc_tjrs.navegador.suspenso.manual)
  check('a última leitura do TJSC falhou', listas.eproc_tjsc.mensagem, 'erro')

  // Every state the screens know, on the page of each case.
  const states = {}
  for (const [key, { id }] of Object.entries(ids.processos)) {
    const item = await bruno.get(`${VIAJUD}/processos/${id}`)
    const scenario = /^cenario-.*-(protocolo|renuncia)-/.exec(key)
    const expected = scenario
      ? scenario[1] === 'protocolo'
        ? 'concluido'
        : 'sem_peca'
      : STATES[key]
    states[key] = caseState(item)
    check(`situação de ${key}`, states[key], expected)
  }
  check('situações diferentes', new Set(Object.values(states)).size, 22)

  const waiting = CASES.filter((item) => item.present !== false && !settled(item))
  for (const desk of [
    'projudi',
    'eproc',
    'eproc_tjsc',
    'eproc_tjrs',
    'eproc_jfpr',
    'eproc_trf4_2g'
  ]) {
    const { itens } = await helena.get(`${VIAJUD}/fila?sistema=${desk}`)
    const own = waiting.filter(
      (item) => item.system === desk || (desk === 'eproc' && item.system === 'eproc_tjpr_2g')
    )
    check(`fila de ${desk}`, itens.length, own.length)
  }
  await home(waiting)
  await fullCases()

  const all = await helena.get(`${VIAJUD}/processos`)
  check(
    'processos com intimação na lista',
    all.contagem.na_lista,
    count(CASES, (item) => item.present !== false)
  )
  const { processos } = await helena.get(
    `${VIAJUD}/processos?q=${encodeURIComponent('josé exemplo')}`
  )
  check(
    'busca por nome da parte',
    processos.map((row) => row.numero),
    [ids.processos['projudi-completo'].numero]
  )
  const rules = await helena.get(`${VIAJUD}/regras`)
  check('regras', (rules.regras || rules).length, RULES.length)
  check(
    'regras ativas',
    count(rules.regras || rules, (rule) => rule.ativo),
    count(RULES, (rule) => rule.ativo !== 0)
  )
}

async function home(waiting) {
  const summary = await people.helena.get(`${VIAJUD}/inicio`)
  const waived = (item) =>
    count(
      item.waivers || [],
      (waiver) => typeof waiver.notice === 'number' && waiver.estado === 'cumprido'
    )
  const notices = waiting.reduce((sum, item) => sum + item.notices.length - waived(item), 0)
  check('pendentes no Início', summary.pendentes.todas.total, notices)
  check('há prazo vencido', summary.prazos.vencido.total, 1)
  check('há prazo hoje, se for dia útil', summary.prazos.hoje.total >= (isBusiness(0) ? 1 : 0))
  check('há prazo amanhã, se for dia útil', summary.prazos.amanha.total >= (isBusiness(1) ? 1 : 0))
  check('há erros', summary.pendentes.erro.total >= 5)
  check(
    'o gráfico tem dias com petições',
    count(summary.cumpridas.serie, (day) => day.peticoes) >= 15
  )
  check(
    'o gráfico tem dias com renúncias',
    count(summary.cumpridas.serie, (day) => day.renuncias) >= 3
  )
}

/** isBusiness tells whether today (0) or tomorrow (1) is a working day. */
const isBusiness = (days) => businessDay(days).getTime() === addDays(officeDay(), days).getTime()

async function fullCases() {
  const { helena } = people
  for (const [key, versions, documents] of [
    ['projudi-completo', 3, 15],
    ['eproc-completo', 2, 15]
  ]) {
    const { id } = ids.processos[key]
    const item = await helena.get(`${VIAJUD}/processos/${id}`)
    const result = item.resultado
    const filled = [
      'providencia',
      'justificativa',
      'fase',
      'ato_pendente',
      'mensagem_cliente',
      'regra_sugerida',
      'peca'
    ]
    check(
      `${key}: análise preenchida`,
      filled.filter((field) => !result[field]),
      []
    )
    check(
      `${key}: riscos e observações`,
      result.riscos.length >= 2 && result.observacoes.length >= 2
    )
    check(`${key}: versões`, item.versoes.length, versions)
    check(`${key}: documentos dos autos`, item.coleta.documentos.length >= documents)
    check(`${key}: histórico`, item.protocolos.length >= 1)
    for (const file of item.arquivos.filter(({ tipo }) => /^peca|^calculo/.test(tipo))) {
      const response = await helena.request(
        'GET',
        `${VIAJUD}/arquivos?caminho=${encodeURIComponent(file.caminho)}`,
        {
          raw: true
        }
      )
      check(
        `${key}: ${file.rotulo} abre`,
        [response.status, Number(response.headers.get('content-length')) > 1000],
        [200, true]
      )
    }
    const [document] = item.coleta.documentos
    const response = await helena.request(
      'GET',
      `${VIAJUD}/processos/${id}/documentos?nome=${encodeURIComponent(document.arquivo)}`,
      { raw: true }
    )
    check(
      `${key}: documento dos autos abre`,
      response.headers.get('content-type'),
      'application/pdf'
    )
  }
  const { arquivos } = await helena.get(
    `${VIAJUD}/processos/${ids.processos['projudi-completo'].id}`
  )
  check(
    'tipos de arquivo do processo completo',
    arquivos.map((file) => file.tipo),
    [
      'peca_pdf',
      'peca_docx',
      'calculo_pdf',
      'calculo_docx',
      'documento_relacionado_pdf',
      'pacote',
      'documentos',
      'processo_completo'
    ]
  )
  const calculation = await helena.post(`${VIAJUD}/calculo`, {
    criterio: 'legal',
    indice: 'ipca15',
    metodo_correcao: 'pro_rata',
    data_calculo: isoDay(officeDay()),
    parcelas: [
      {
        descricao: 'Parcela',
        valor: '1.000,00',
        data: `${YEAR - 2}-01-10`,
        juros_desde: `${YEAR - 2}-01-10`
      }
    ],
    abatimentos: [],
    acrescimos: []
  })
  check('o cálculo corrige o valor', calculation.total > 1000)
}

// -------------------------------------------------------------------------------- the fake robot

const caseOf = (key) => people.helena.get(`${VIAJUD}/processos/${ids.processos[key].id}`)
const settledCase = (key) =>
  waitFor(
    `${key} não terminou`,
    async () => {
      const item = await caseOf(key)
      return item.status !== 'protocolando' && item
    },
    { timeout: 60_000, every: 500 }
  )

async function fileProjudi(key) {
  const { helena } = people
  const { id } = ids.processos[key]
  const { itens, certificado } = await helena.post(`${VIAJUD}/protocolos/projudi/previa`, {
    ids: [id]
  })
  const [{ versao, assinatura }] = itens
  const catalog = await helena.post(`${VIAJUD}/protocolos/projudi/catalogo`, { id })
  const tipo = catalog.sugestao || Object.keys(catalog.tipos)[0]
  const item = {
    id,
    versao,
    assinatura,
    tipo,
    catalogo_token: catalog.token,
    urgente: false,
    anexos: []
  }
  return helena.post(`${VIAJUD}/protocolos/projudi`, {
    digital: certificado.digital,
    itens: [item]
  })
}

async function fileEproc(key) {
  const { helena } = people
  const { id } = ids.processos[key]
  const { itens } = await helena.post(`${VIAJUD}/protocolos/eproc/previa`, { ids: [id] })
  const [{ versao, assinatura, evento, prazos, gerados }] = itens
  const options = await helena.post(`${VIAJUD}/processos/${id}/eproc/opcoes`, {
    versao,
    assinatura,
    evento
  })
  const pedido = {
    confirmar: true,
    assinatura,
    versao,
    evento,
    prazos: prazos.map((deadline) => deadline.seq),
    substituir: [],
    gerados: gerados.map(({ nome, sha256 }) => ({
      nome,
      sha256,
      tipo: options.tipo_peca,
      sigilo: 'Padrão do eproc',
      observacao: ''
    })),
    anexos: [],
    conferencia_anexos: null
  }
  return helena.upload(`${VIAJUD}/processos/${id}/eproc/protocolar`, {
    fields: { pedido: JSON.stringify(pedido) }
  })
}

async function waive(key) {
  const { helena } = people
  const item = await caseOf(key)
  if (item.sistema === 'projudi') {
    const { chave } = item.renuncia_atos[0]
    const { versao, assinatura } = await helena.post(`${VIAJUD}/renuncias/projudi/previa`, {
      id: item.id,
      chave
    })
    const order = {
      id: item.id,
      chave,
      versao,
      assinatura,
      confirmar: true,
      confirmar_pendencia_cliente: false
    }
    return helena.post(`${VIAJUD}/renuncias/projudi`, order)
  }
  const route = `${VIAJUD}/processos/${item.id}/eproc`
  const { versao, assinatura, parados } = await helena.post(`${route}/renuncia/previa`)
  const retirar = parados.map((pdf) => pdf.id)
  const order = { versao, assinatura, confirmar: true, confirmar_pendencia_cliente: false, retirar }
  return helena.post(`${route}/renunciar`, order)
}

async function scenarios() {
  const { helena } = people
  const robot = environment.robo
  await fetch(`${robot}/_ficticio/pedidos`, { method: 'DELETE' })
  const acts = [
    ['projudi-protocolo', fileProjudi, 'cumprido', 'falhou', 'incerto'],
    ['eproc-protocolo', fileEproc, 'protocolado', 'falhou', 'incerto'],
    ['projudi-renuncia', waive, 'renunciado', 'renuncia_falhou', 'renuncia_incerta'],
    ['eproc-renuncia', waive, 'renunciado', 'renuncia_falhou', 'renuncia_incerta']
  ]
  // Each court works on one case at a time, so the four acts go side by side and their cases in line.
  await Promise.all(
    acts.map(async ([act, order, done, failed, uncertain]) => {
      const key = (name) => `cenario-${act}-${name}`
      const finish = async (name, expected) => {
        check(`${act}, ${name}`, caseState(await settledCase(key(name))), expected)
      }
      await order(key('sucesso'))
      await finish('sucesso', done)

      const refusal = await order(key('recusa')).catch((error) => error)
      const reason = refusal.recusados?.[0]?.motivo || refusal.body?.message || ''
      check(`${act}, recusa: motivo`, /Nada foi enviado/.test(reason))
      check(`${act}, recusa: nada muda`, (await caseOf(key('recusa'))).status !== 'protocolando')

      await order(key('incerto'))
      await finish('incerto', uncertain)
      const { id, protocolos, renuncias } = await caseOf(key('incerto'))
      const waiver = act === 'projudi-renuncia'
      const record = (waiver ? renuncias : protocolos)[0]
      await helena.post(
        `${VIAJUD}/processos/${id}/${waiver ? 'renuncias' : 'protocolos'}/${record.id}/conferir`,
        {
          confirmacao: act.startsWith('eproc') ? '77' : waiver ? '20000002' : '10000001'
        }
      )
      await finish('incerto', done)

      const dropped = await order(key('queda')).catch((error) => error)
      check(`${act}, queda: o servidor avisa`, dropped.status, 500)
      await finish('queda', done)

      await order(key('falha'))
      await finish('falha', failed)

      const started = Date.now()
      await order(key('lento'))
      check(`${act}, lento: 75 s para responder`, Date.now() - started >= 75_000)
      await finish('lento', done)
    })
  )
  const { por_processo } = await (await fetch(`${robot}/_ficticio/pedidos`)).json()
  for (const [act] of acts) {
    for (const name of ['sucesso', 'recusa', 'incerto', 'lento', 'queda', 'falha']) {
      const { numero } = ids.processos[`cenario-${act}-${name}`]
      const orders = por_processo[numero]
      check(
        `${act}, ${name}: um só pedido`,
        (orders?.protocolar || 0) + (orders?.renunciar || 0),
        1
      )
    }
  }
  await live(robot)
}

/** live checks what reaches the open screens by themselves: new notices and messages. */
async function live(robot) {
  const { helena } = people
  const events = []
  const socket = new WebSocket(`${environment.servidor.replace('http', 'ws')}/ws`, {
    headers: { Cookie: helena.cookieHeader, Origin: environment.servidor }
  })
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => reject(new Error('O WebSocket não abriu.'))
  })
  socket.onmessage = ({ data }) =>
    events.push(
      ...String(data)
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    )
  const arrived = (type) =>
    waitFor(`o evento ${type} não chegou`, () => events.some((event) => event.type === type))

  // The court still shows the notices of the petitions just filed, so they come back to be checked.
  const queue = async () => {
    const { itens } = await helena.get(`${VIAJUD}/fila?sistema=projudi`)
    const toCheck = itens.filter((item) => item.prazo_aberto)
    return { notices: itens.length - toCheck.length, toCheck: toCheck.map((item) => item.numero) }
  }
  const before = await queue()
  await helena.post(`${VIAJUD}/listas/atualizar`, { sistemas: ['projudi'] })
  await arrived('viajud_novas')
  const after = await queue()
  check('a leitura traz uma intimação', after.notices, before.notices + 1)
  check(
    'a petição protocolada que o tribunal ainda mostra volta para conferir',
    after.toCheck.includes(ids.processos['cenario-projudi-protocolo-sucesso'].numero)
  )

  const uuid = ids.conversas['whatsapp-longa'].uuid
  const total = async () => (await page(helena, `/api/v1/conversations/${uuid}/messages`)).total
  const messages = await total()
  await fetch(`${robot}/_ficticio/controle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao: 'mensagem', texto: 'Mensagem de teste em tempo real' })
  })
  await arrived('new_message')
  await waitFor('a mensagem recebida não apareceu', async () => (await total()) === messages + 1)
  passed++

  const sent = await helena.post(`/api/v1/conversations/${uuid}/messages`, {
    message: '<p>Resposta de teste</p>',
    private: false,
    sender_type: 'agent',
    attachments: [],
    mentions: []
  })
  await waitFor('a resposta não foi entregue', async () => {
    const { results } = await page(helena, `/api/v1/conversations/${uuid}/messages`)
    return results.find((row) => row.uuid === sent.uuid)?.meta.provider_status === 'read'
  })
  passed++
  socket.close()
  await sleep(100)
}

// ------------------------------------------------------------------------------------------------

try {
  await agents()
  await conversations()
  await shortcutsAndContacts()
  await courtCases()
  if (args.cenarios) await scenarios()
} catch (error) {
  failures.push(error.message)
  console.log(`FALHA  ${error.stack}`)
}
console.log(
  failures.length
    ? `${failures.length} falha(s) em ${passed + failures.length} conferências.`
    : `Tudo certo: ${passed} conferências.`
)
process.exit(failures.length ? 1 : 0)
