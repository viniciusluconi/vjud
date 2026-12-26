// Fills a new database with the fictitious office. What the server derives by itself (passwords, encrypted
// settings, avatars, thumbnails) goes through its API; history with past dates goes straight to the tables.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { avatar, docx, housePhoto, pdf, receiptPhoto, wav } from './arquivos.mjs'
import { STUCK_ID, WHATSAPP } from './canais.mjs'
import {
  Api,
  PASSWORD,
  SYSTEM_PASSWORD,
  addDays,
  ago,
  at,
  brDate,
  businessDay,
  insertSql,
  lit,
  noticeKey,
  officeDay,
  signature,
  uuidOf
} from './comum.mjs'
import {
  AGENTS,
  ASSISTANT,
  ATTRIBUTES,
  CONTACTS,
  CONVERSATIONS,
  EMAIL_DOMAIN,
  JUNO,
  MACROS,
  MAIL,
  NOTIFICATIONS,
  ROLES,
  TAGS,
  TEAMS,
  THREAD
} from './dados-atendimento.mjs'
import {
  ARCHIVED,
  CASES,
  CERTIFICATE,
  EPROC_UNITS,
  LISTS,
  RULES,
  analysisOf,
  indexSeries,
  pastFilings
} from './dados-viajud.mjs'
import {
  OFFICE,
  eprocCover,
  packageFiles,
  projudiCover,
  simplePackage,
  writeDocument,
  writePackage,
  writeRelated
} from './documentos.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TODAY = officeDay()

/** The server's own texts, so what is written here reads as what it writes. */
const TEXTS = JSON.parse(fs.readFileSync(path.join(HERE, '../../../i18n/pt-BR.json'), 'utf8'))
const text = (key, params = {}) => {
  if (!TEXTS[key]) throw new Error(`Falta o texto ${key} em i18n/pt-BR.json.`)
  return Object.entries(params).reduce(
    (out, [name, value]) => out.replaceAll(`{${name}}`, value),
    TEXTS[key]
  )
}

/** keepIndexesFresh tells the server the indexes were just updated, so it does not try to download them. */
export const keepIndexesFresh = (db) =>
  db.exec(
    `INSERT INTO viajud.config (chave, valor) VALUES ('indices_atualizados_em', ${lit(`${new Date().toISOString().slice(0, 19)}Z`)})
     ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor;`
  )

/**
 * presetLanguage goes before the server starts: changed later by the API, the language only reaches part of
 * its messages, and the others stay in English until it starts again.
 */
export const presetLanguage = (db) =>
  db.exec(`UPDATE settings SET value = '"pt-BR"'::jsonb WHERE key = 'app.lang';`)

/** resumeRunning puts back the cases that are being worked on, which the server interrupts when it starts. */
export async function resumeRunning(db, running) {
  if (!running.length) return
  await db.exec(
    running
      .map(
        ({ id, status, mensagem }) =>
          `UPDATE viajud.processos SET status = ${lit(status)}, mensagem = ${lit(mensagem)} WHERE id = ${id};`
      )
      .join('\n')
  )
}

/** seed fills the database and gives the ids of what the tests look for. */
export async function seed({ base, db, data, robot, log = () => {} }) {
  const admin = await new Api(base).login('System', SYSTEM_PASSWORD)
  const ctx = { admin, base, db, data, robot, ids: {}, api: {} }
  log('configurações e equipe')
  await settings(ctx)
  await people(ctx)
  await inboxes(ctx)
  await shortcuts(ctx)
  log('contatos')
  await contacts(ctx)
  log('conversas')
  await conversations(ctx)
  await assistant(ctx)
  await juno(ctx)
  await notifications(ctx)
  log('Viajud')
  const viajud = await courtCases(ctx)
  return {
    usuarios: Object.fromEntries(Object.entries(ctx.agents).map(([key, agent]) => [key, agent.id])),
    equipes: ctx.teams,
    caixas: ctx.inboxes,
    contatos: ctx.contactIds,
    conversas: ctx.conversationIds,
    mensagens: ctx.messageIds,
    assistente: ctx.assistantId,
    ...viajud
  }
}

const byName = (rows, field = 'name') => Object.fromEntries(rows.map((row) => [row[field], row.id]))

// ---------------------------------------------------------------------------------- settings, people

async function settings(ctx) {
  const { admin, base } = ctx
  const hours = Object.fromEntries(
    ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((day) => [
      day,
      { open: '08:00', close: '18:00' }
    ])
  )
  const schedule = await admin.post('/api/v1/business-hours', {
    name: 'Horário do escritório',
    description: 'De segunda a sexta, das 8 h às 18 h.',
    is_always_open: false,
    hours,
    holidays: []
  })
  await admin.put('/api/v1/settings/general', {
    'app.site_name': 'Vjud',
    'app.lang': 'pt-BR',
    'app.root_url': base,
    'app.logo_url': '',
    'app.favicon_url': `${base}/favicon.ico`,
    'app.max_file_upload_size': 20,
    'app.allowed_file_upload_extensions': ['*'],
    'app.timezone': 'America/Sao_Paulo',
    'app.business_hours_id': String(schedule.id),
    'app.show_conversation_subject': true,
    'app.block_assign_away_reassigning': false
  })
  const policy = (name, description, first, next, resolution) =>
    admin.post('/api/v1/sla', {
      name,
      description,
      first_response_time: first,
      next_response_time: next,
      resolution_time: resolution,
      notifications: []
    })
  ctx.slas = {
    padrao: await policy('Atendimento padrão', 'Primeira resposta em 2 horas.', '2h', '4h', '24h'),
    urgente: await policy('Urgente', 'Primeira resposta em 30 minutos.', '30m', '1h', '8h')
  }
  for (const name of TAGS) await admin.post('/api/v1/tags', { name })
  ctx.tags = byName(await admin.get('/api/v1/tags'))
  await admin.post('/api/v1/statuses', { name: 'Aguardando cliente', category: 'waiting' })
  ctx.statuses = byName(await admin.get('/api/v1/statuses'))
  ctx.priorities = byName(await admin.get('/api/v1/priorities'))
  for (const attribute of ATTRIBUTES) await admin.post('/api/v1/custom-attributes', attribute)
}

async function people(ctx) {
  const { admin, base } = ctx
  for (const role of ROLES) await admin.post('/api/v1/roles', role)
  ctx.teams = {}
  for (const { key, name, emoji } of TEAMS) {
    // Manual: with "Round robin" the server would assign the open conversations by itself.
    const team = await admin.post('/api/v1/teams', {
      name,
      emoji,
      conversation_assignment_type: 'Manual',
      timezone: 'America/Sao_Paulo',
      max_auto_assigned_conversations: 0
    })
    ctx.teams[key] = team.id
  }
  ctx.agents = {}
  for (const { key, first_name, last_name, roles, teams, avatar: look } of AGENTS) {
    const email = `${key}@${EMAIL_DOMAIN}`
    const profile = { first_name, last_name, email, roles, teams, enabled: true }
    const agent = await admin.post('/api/v1/agents', { ...profile, send_welcome_email: false })
    await admin.put(`/api/v1/agents/${agent.id}`, {
      ...profile,
      new_password: PASSWORD,
      availability_status: 'online'
    })
    ctx.agents[key] = { id: agent.id, name: `${first_name} ${last_name}`, email }
    ctx.api[key] = await new Api(base).login(email)
    if (look) {
      await ctx.api[key].upload('/api/v1/agents/me', {
        method: 'PUT',
        files: [{ name: `${key}.png`, type: 'image/png', data: avatar(look) }]
      })
    }
  }
}

async function inboxes(ctx) {
  const { admin, robot } = ctx
  const whatsapp = await admin.post('/api/v1/inboxes', {
    name: 'WhatsApp do escritório',
    channel: 'whatsapp',
    enabled: true,
    csat_enabled: false,
    config: {
      phone_number_id: WHATSAPP.phoneNumberId,
      waba_id: WHATSAPP.wabaId,
      access_token: WHATSAPP.accessToken,
      app_secret: WHATSAPP.appSecret,
      webhook_verify_token: WHATSAPP.verifyToken,
      api_version: 'v26.0'
    }
  })
  const colors = (color) => ({
    colors: { primary: color },
    logo_url: '',
    launcher: { logo_url: '', color },
    home_screen: {
      header_text_color: '#ffffff',
      background: { type: 'solid', color },
      fade_background: false
    }
  })
  const chat = await admin.post('/api/v1/inboxes', {
    name: 'Chat do site',
    channel: 'livechat',
    enabled: true,
    from: '',
    config: {
      brand_name: 'Escritório Exemplo',
      theme: 'light',
      branding: { light: colors('#1f5fa8'), dark: colors('#1f5fa8') },
      launcher: { position: 'right', spacing: { side: 20, bottom: 20 } },
      session_duration: '4h',
      visitors: { allow_start_conversation: true },
      users: { allow_start_conversation: true }
    }
  })
  // No IMAP: with no account to read, the server polls nothing. The SMTP is the mail server of the fake robot.
  const email = await admin.post('/api/v1/inboxes', {
    name: 'E-mail do escritório',
    channel: 'email',
    enabled: true,
    from: MAIL.office,
    config: {
      auth_type: 'password',
      from: MAIL.office,
      smtp: [
        {
          host: '127.0.0.1',
          port: robot.port + 1,
          username: '',
          password: '',
          auth_protocol: 'none',
          tls_type: 'none',
          max_conns: 2,
          max_msg_retries: 1,
          idle_timeout: '5s',
          pool_wait_timeout: '5s'
        }
      ],
      imap: []
    }
  })
  ctx.inboxes = { whatsapp: whatsapp.id, chat: chat.id, email: email.id }
}

async function shortcuts(ctx) {
  const { admin, agents, teams, api, statuses, priorities } = ctx
  for (const macro of MACROS) {
    // Tags go by name; the team, the status and the priority, by id. Ids are text in this route.
    const actions = (macro.actions || []).map(({ type, value, team, status, priority }) => ({
      type,
      value: value || [String(teams[team] || statuses[status] || priorities[priority])]
    }))
    await admin.post('/api/v1/macros', {
      name: macro.name,
      message_content: macro.text ? toHtml(macro.text) : '',
      visibility: macro.visibility,
      user_id: macro.owner ? String(agents[macro.owner].id) : null,
      team_id: macro.team ? String(teams[macro.team]) : null,
      visible_when: macro.when,
      actions
    })
  }
  const rule = (field, operator, value) => ({ model: 'conversations', field, operator, value })
  const view = (name, ...rules) => ({ name, filters: { logic: 'AND', rules } })
  await api.helena.post(
    '/api/v1/views/me',
    view(
      'Minhas urgentes',
      rule('assigned_user_id', 'equals', String(agents.helena.id)),
      rule('priority_id', 'equals', String(priorities.High))
    )
  )
  await api.helena.post(
    '/api/v1/views/me',
    view('Adiadas', rule('status_id', 'equals', String(statuses.Snoozed)))
  )
  await admin.post('/api/v1/shared-views', {
    ...view('Sem responsável', rule('assigned_user_id', 'not set', '')),
    visibility: 'all'
  })
  await admin.post('/api/v1/shared-views', {
    ...view(
      'Cobrança em aberto',
      rule('assigned_team_id', 'equals', String(teams.cobranca)),
      rule('status_id', 'equals', String(statuses.Open))
    ),
    visibility: 'team',
    team_id: teams.cobranca
  })
}

// ---------------------------------------------------------------------------------------- contacts

async function contacts(ctx) {
  const { db, api, agents } = ctx
  ctx.contactIds = {}
  for (const contact of CONTACTS) {
    const created = await api.helena.upload('/api/v1/contacts', {
      fields: {
        first_name: contact.first_name,
        last_name: contact.last_name,
        ...(contact.email ? { email: contact.email } : {}),
        ...(contact.phone ? { phone_number: contact.phone, phone_number_country_code: 'BR' } : {}),
        country: 'BR'
      }
    })
    ctx.contactIds[contact.key] = created.id
    for (const [who, note] of contact.notes || []) {
      await api[who].post(`/api/v1/contacts/${created.id}/notes`, { note })
    }
    if (contact.blocked)
      await api.camila.put(`/api/v1/contacts/${created.id}/block`, { enabled: false })
  }
  // The list is sorted by date, so each contact arrives on a day of its own, before its first conversation.
  await db.exec(
    CONTACTS.map((contact, index) => {
      const created = ago({ days: 12 + index * 5, hours: index }).toISOString()
      const attributes = lit(contact.attributes || {})
      return `UPDATE users SET custom_attributes = ${attributes}, created_at = '${created}', updated_at = '${created}' WHERE id = ${ctx.contactIds[contact.key]};`
    }).join('\n') +
      `\nUPDATE contact_notes SET created_at = now() - (id * interval '29 hours'), updated_at = now() - (id * interval '29 hours');`
  )
  const identities = CONTACTS.filter((contact) => contact.phone).map((contact) => ({
    contact_id: ctx.contactIds[contact.key],
    channel: 'whatsapp',
    identifier: `55${contact.phone}`
  }))
  await db.exec(
    `INSERT INTO contact_channel_identities (contact_id, channel, identifier)
     SELECT contact_id, channel, identifier FROM json_populate_recordset(NULL::contact_channel_identities, ${lit(JSON.stringify(identities))}::json)
     ON CONFLICT DO NOTHING;`
  )
  ctx.contactNames = Object.fromEntries(
    CONTACTS.map(({ key, first_name, last_name }) => [key, `${first_name} ${last_name}`.trim()])
  )
  ctx.agentIds = Object.fromEntries(Object.entries(agents).map(([key, agent]) => [key, agent.id]))
}

// ---------------------------------------------------------------------------------- message content

const escapeHtml = (value) =>
  value.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]
  )

/** toHtml writes text with *bold*, _italic_ and lists as the web's editor does. */
export function toHtml(value) {
  const inline = (line) =>
    escapeHtml(line)
      .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
      .replace(/(^|\s)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>')
      .replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
      )
  const out = []
  let list = null
  const flush = () => {
    if (!list) return
    out.push(
      `<${list.tag}>${list.items.map((item) => `<li><p>${item}</p></li>`).join('')}</${list.tag}>`
    )
    list = null
  }
  for (const line of value.split('\n')) {
    const item = /^(?:(-)|\d+\.)\s+(.*)$/.exec(line)
    if (item) {
      const tag = item[1] ? 'ul' : 'ol'
      if (list?.tag !== tag) flush()
      list ||= { tag, items: [] }
      list.items.push(inline(item[2]))
      continue
    }
    flush()
    out.push(line ? `<p>${inline(line)}</p>` : '<p></p>')
  }
  flush()
  return out.join('')
}

const plain = (value) => value.replace(/[*_]([^*_\n]+)[*_]/g, '$1')
const stripHtml = (html) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|tr|li|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()

const officePaper = (title, lines) => ({
  title,
  header: [OFFICE.name.toLocaleUpperCase('pt-BR'), OFFICE.address],
  blocks: [{ titulo: title }, ...lines]
})
const pdfFile = (name, title, lines) => () => ({
  name,
  type: 'application/pdf',
  data: pdf(officePaper(title, lines))
})

const AGREEMENT = [
  '**Credora:** Móveis Exemplo Ltda. **Devedor:** João Batista Nunes (nomes fictícios).',
  { secao: 'Cláusula 1ª. Do débito' },
  'O devedor reconhece o débito de R$ 5.062,00, decorrente das notas promissórias discutidas no processo.',
  { secao: 'Cláusula 2ª. Do pagamento' },
  {
    tabela: {
      colunas: ['Parcela', 'Vencimento', 'Valor'],
      linhas: [
        ['Entrada', brDate(businessDay(3)), 'R$ 1.000,00'],
        ...[1, 2, 3, 4, 5].map((n) => [`${n}/5`, `10/${String(n).padStart(2, '0')}`, 'R$ 812,40'])
      ],
      direita: [2]
    }
  },
  { secao: 'Cláusula 3ª. Do atraso' },
  'O atraso de qualquer parcela gera multa de 20% e o vencimento antecipado das demais.',
  {
    assinaturas: [
      ['Marcos Antunes', 'Credora'],
      ['João Batista Nunes', 'Devedor']
    ]
  }
]

/** The attachments of the conversations, by the name the messages use. */
const FILES = {
  contrato: pdfFile('contrato-de-compra-e-venda.pdf', 'Contrato de compra e venda', [
    ...Array.from(
      { length: 9 },
      (_, index) =>
        `**Cláusula ${index + 1}ª.** As partes ajustam a venda de móveis planejados, com entrega e montagem em até 60 dias, mediante pagamento parcelado representado por notas promissórias, na forma e nos prazos descritos neste instrumento, que as duas partes declaram conhecer e aceitar por inteiro.`
    )
  ]),
  casa: () => ({ name: 'fachada.png', type: 'image/png', data: housePhoto() }),
  voz: () => ({
    name: 'audio.ogg',
    type: 'audio/ogg',
    data: fs.readFileSync(path.join(HERE, 'nota-de-voz.ogg'))
  }),
  pix: () => ({
    name: 'comprovante.png',
    type: 'image/png',
    data: receiptPhoto({
      title: 'Transferência enviada',
      value: 'R$ 1.250,00',
      lines: [
        ['De', 'João Batista Nunes'],
        ['Para', 'Móveis Exemplo Ltda'],
        ['Banco', 'Banco Exemplo - 000'],
        ['Data', `${brDate(addDays(TODAY, -121))} 09:41`],
        ['Autenticação', '0000.1111.2222.3333']
      ],
      note: 'Comprovante fictício'
    })
  }),
  entrada: () => ({
    name: 'comprovante-entrada.png',
    type: 'image/png',
    data: receiptPhoto({
      title: 'Pagamento realizado',
      value: 'R$ 1.000,00',
      lines: [
        ['De', 'João Batista Nunes'],
        ['Para', 'Escritório Exemplo'],
        ['Banco', 'Banco Exemplo - 000'],
        ['Data', brDate(TODAY)],
        ['Autenticação', '4444.5555.6666.7777']
      ],
      note: 'Comprovante fictício'
    })
  }),
  minuta: () => ({
    name: 'minuta-de-acordo.docx',
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data: docx({
      title: 'Minuta de acordo',
      blocks: [{ titulo: 'Minuta de acordo' }, ...AGREEMENT]
    })
  }),
  termo: pdfFile('termo-de-acordo.pdf', 'Termo de acordo', AGREEMENT),
  assinado: pdfFile('termo-de-acordo-assinado.pdf', 'Termo de acordo', [
    ...AGREEMENT,
    { centro: 'Assinado pelas partes (assinatura fictícia).' }
  ]),
  boleto: pdfFile('boleto-segunda-via.pdf', 'Boleto fictício, sem valor', [
    { linha: `Vencimento: ${brDate(businessDay(3))}` },
    { linha: 'Valor: R$ 320,00' },
    { linha: 'Linha digitável: 00000.00000 00000.000000 00000.000000 0 00000000000000' }
  ]),
  recibo: pdfFile('recibo.pdf', 'Recibo', [
    'Recebemos de Otávio Barreto (nome fictício) a quantia de R$ 450,00, referente aos honorários do mês.'
  ]),
  parecer: pdfFile('parecer-clausula-7.pdf', 'Parecer sobre a cláusula 7', [
    { secao: '1. Do reajuste' },
    'O reajuste só pode ser cobrado depois de 12 meses da assinatura do contrato.',
    { secao: '2. Da multa' },
    'A multa de 10% incide sobre o valor da parte entregue com atraso, e não sobre o total da nota.',
    { secao: '3. Do frete' },
    'Responde pelo frete da devolução a parte que lhe deu causa.',
    { assinaturas: [OFFICE.signatures[0]] }
  ]),
  notas: pdfFile('notas-fiscais.pdf', 'Notas fiscais fictícias', [
    {
      tabela: {
        colunas: ['Nota', 'Entrega', 'Situação', 'Valor'],
        linhas: [
          ['000.412', 'No prazo', 'Vencida', 'R$ 18.420,00'],
          ['000.427', 'Parcial, 9 dias depois', 'Vencida', 'R$ 9.310,50'],
          ['000.438', 'No prazo', 'A vencer', 'R$ 22.075,90']
        ],
        direita: [3]
      }
    }
  ]),
  gravacao: () => ({
    name: 'gravacao-da-reuniao.wav',
    type: 'audio/wav',
    data: wav({ seconds: 7 })
  })
}

/** whenOf turns "-6 08:41" or "-95m" into an instant. */
function whenOf(value) {
  const minutes = /^-(\d+)m$/.exec(value)
  if (minutes) return ago({ minutes: Number(minutes[1]) })
  const [days, time] = value.split(' ')
  return at(addDays(TODAY, Number(days)), time)
}

const ACTIVITY = {
  self_assign: (actor) => text('conversation.activity.selfAssigned', { actor }),
  assigned_user_change: (actor, name) =>
    text('conversation.activity.assignedUser', { actor, name }),
  assigned_team_change: (actor, name) =>
    text('conversation.activity.assignedTeam', { actor, name }),
  status_change: (actor, status) => text('conversation.activity.statusChanged', { actor, status }),
  priority_change: (actor, priority) =>
    text('conversation.activity.priorityChanged', { actor, priority }),
  tag_added: (actor, tag) => text('conversation.activity.tagAdded', { actor, tag })
}

const mediaKind = (type) => {
  const [family] = type.split('/')
  return ['image', 'audio', 'video'].includes(family) ? family : 'document'
}
const preview = (type) =>
  ({
    image: text('globals.terms.image').split(' | ')[0],
    audio: text('globals.terms.audio'),
    document: text('globals.terms.file').split(' | ')[0]
  })[mediaKind(type)]

// ----------------------------------------------------------------------------------- conversations

async function conversations(ctx) {
  const { db, contactIds } = ctx
  const items = CONVERSATIONS.map((item) => ({ ...item, started: whenOf(item.messages[0][0]) }))
  items.sort((a, b) => a.started - b.started)

  const visitors = items.filter((item) => item.visitor)
  if (visitors.length) {
    const rows = await db.insert(
      'users',
      visitors.map(({ visitor, started }) => ({
        type: 'visitor',
        ...visitor,
        enabled: true,
        custom_attributes: {},
        availability_status: 'offline',
        created_at: started,
        updated_at: started
      })),
      { returning: 'id' }
    )
    visitors.forEach((item, index) => (contactIds[item.key] = rows[index].id))
  }
  ctx.aiUser = await createAssistant(ctx)

  const built = []
  for (const item of items) built.push(await buildConversation(ctx, item))
  const rows = await db.insert(
    'conversations',
    built.map(({ row }) => row),
    { returning: 'id, uuid, reference_number' }
  )
  const byUuid = Object.fromEntries(rows.map((row) => [row.uuid, row]))
  ctx.conversationIds = {}
  ctx.messageIds = {}
  for (const { item, row, messages, people: ids } of built) {
    const { id, reference_number } = byUuid[row.uuid]
    item.id = id
    item.reference = reference_number
    ctx.conversationIds[item.key] = { id, uuid: row.uuid, referencia: reference_number }
    for (const message of messages) message.row.conversation_id = id
    item.participants = ids
  }
  const all = built.flatMap(({ messages }) => messages)
  const stored = await db.insert(
    'conversation_messages',
    all.map((message) => message.row),
    { returning: 'id, uuid' }
  )
  const messageIds = Object.fromEntries(stored.map((row) => [row.uuid, row.id]))
  for (const { item, messages } of built) {
    for (const message of messages) {
      message.id = messageIds[message.row.uuid]
      if (message.options.key) {
        ctx.messageIds[`${item.key}/${message.options.key}`] = message.row.uuid
      }
    }
  }

  // The pending message needs the highest id and must stay as it is (see canais.mjs).
  const stuck = all.find((message) => message.options.pending)
  const sql = [
    // The server may have begun to send it already.
    `UPDATE conversation_messages SET id = ${STUCK_ID}, meta = meta - 'wa_send_started_at' WHERE id = ${stuck.id};`,
    // The start of a try goes through without being kept, so the next one also waits for its answer.
    `CREATE OR REPLACE FUNCTION manter_pendente() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.meta ? 'wa_send_started_at' THEN NEW.meta := OLD.meta; RETURN NEW; END IF;
      RETURN NULL;
    END $$;`,
    `CREATE TRIGGER manter_pendente BEFORE UPDATE ON conversation_messages FOR EACH ROW WHEN (OLD.id = ${STUCK_ID}) EXECUTE FUNCTION manter_pendente();`
  ]
  stuck.id = STUCK_ID
  for (const message of all) {
    for (const file of message.files) {
      sql.push(
        `UPDATE media SET model_type = 'messages', model_id = ${message.id}, disposition = 'attachment', private = true, content_type = ${lit(file.type)}, created_at = '${message.row.created_at}'${message.row.sender_type === 'contact' ? ', uploaded_by = NULL' : ''} WHERE id = ${file.id};`
      )
    }
  }
  await db.exec(sql.join('\n'))
  await conversationExtras(ctx, built)
}

/** buildConversation makes the rows of a conversation and of its messages, still without ids. */
async function buildConversation(ctx, item) {
  const { api, agents, contactIds, contactNames, inboxes: boxes, robot } = ctx
  const contactId = contactIds[item.contact || item.key]
  const contactName = item.visitor
    ? `${item.visitor.first_name} ${item.visitor.last_name}`
    : contactNames[item.contact]
  const contact = CONTACTS.find((other) => other.key === item.contact)
  const phone = contact?.phone ? `55${contact.phone}` : ''
  const image = `http://127.0.0.1:${robot.port}/_ficticio/logotipo.png`
  const messages = []
  let previous = 0
  for (const [index, [when, who, body, options = {}]] of item.messages.entries()) {
    // Messages of the same minute keep their order, some seconds apart.
    const time = new Date(Math.max(whenOf(when).getTime(), previous + 7000))
    previous = time.getTime()
    const fromContact = who === 'c'
    const files = []
    for (const name of options.files || (options.file ? [options.file] : [])) {
      const file = FILES[name]()
      const sender = fromContact ? api.helena : api[who]
      const uploaded = await sender.upload('/api/v1/media', { files: [file] })
      files.push({ ...file, id: uploaded.id, uuid: uploaded.uuid })
    }
    const message = {
      options,
      files,
      row: {
        uuid: uuidOf(`${item.key}:${index}`),
        type: options.act ? 'activity' : fromContact ? 'incoming' : 'outgoing',
        status: options.pending
          ? 'pending'
          : options.failed
            ? 'failed'
            : fromContact
              ? 'received'
              : 'sent',
        private: Boolean(options.note || options.act),
        content_type: 'text',
        content: body,
        text_content: plain(body),
        source_id: null,
        sender_id: fromContact ? contactId : who === 'ia' ? ctx.aiUser.id : agents[who].id,
        sender_type: fromContact ? 'contact' : 'agent',
        meta: {},
        created_at: time.toISOString(),
        updated_at: time.toISOString()
      }
    }
    fillContent(ctx, { item, index, message, who, body, contact, contactName, phone, image })
    messages.push(message)
  }
  linkQuotes({ item, messages, contactName, agents, contactId })

  const visible = messages.filter(({ row }) => !row.private)
  const last = messages.at(-1)
  const lastPublic = visible.at(-1)
  const replies = visible.filter(({ row }) => row.sender_type === 'agent' && row.status === 'sent')
  const received = visible.filter(({ row }) => row.sender_type === 'contact')
  const lastReply = replies.at(-1)?.row.created_at || null
  const waiting = received.find(({ row }) => !lastReply || row.created_at > lastReply)
  const open = ['Open'].includes(item.status)
  const ended = ['Resolved', 'Closed'].includes(item.status) ? messages.at(-1).row.created_at : null
  const show = ({ row, files, options }) =>
    options.csat
      ? text('csat.lastMessagePreview')
      : row.text_content || (files[0] ? preview(files[0].type) : '')
  const snoozed = item.snooze ? at(addDays(TODAY, item.snooze.days), item.snooze.time) : null
  const row = {
    uuid: uuidOf(item.key),
    created_at: item.started,
    updated_at: last.row.created_at,
    contact_id: contactId,
    inbox_id: boxes[item.inbox],
    assigned_user_id: item.agent ? agents[item.agent].id : null,
    assigned_team_id: item.team ? ctx.teams[item.team] : null,
    sla_policy_id: item.sla ? ctx.slas[item.sla.policy].id : null,
    status_id: ctx.statuses[item.status],
    priority_id: item.priority ? ctx.priorities[item.priority] : null,
    // Empty, never null: the server reads it as text when it sends a message.
    subject: item.subject || '',
    custom_attributes: item.attributes || {},
    meta: {},
    contact_last_seen_at: lastReply || item.started,
    first_reply_at: replies[0]?.row.created_at || null,
    last_reply_at: lastReply,
    waiting_since: open && waiting ? waiting.row.created_at : null,
    last_inbound_at: received.at(-1)?.row.created_at || null,
    resolved_at: ended,
    last_resolved_at: ended,
    closed_at: item.status === 'Closed' ? ended : null,
    snoozed_until: snoozed,
    next_sla_deadline_at: item.sla?.state === 'pendente' ? ago({ minutes: -item.sla.due }) : null,
    last_message: show(last),
    last_message_at: last.row.created_at,
    last_message_sender: last.row.sender_type,
    last_message_sender_id: last.row.sender_id,
    last_interaction: show(lastPublic),
    last_interaction_at: lastPublic.row.created_at,
    last_interaction_sender: lastPublic.row.sender_type,
    last_interaction_sender_id: lastPublic.row.sender_id
  }
  const senders = messages.filter(({ row: { type } }) => type !== 'activity')
  return {
    item,
    row,
    messages,
    people: [...new Set(senders.map(({ row: sender }) => sender.sender_id))]
  }
}

/** fillContent writes the text and the details of a message as its channel stores them. */
function fillContent(ctx, { item, index, message, who, body, contact, contactName, phone, image }) {
  const { options, row } = message
  const { agents } = ctx
  const fromContact = who === 'c'
  const stamp = row.created_at
  if (options.act) {
    const [kind, value] = options.act
    row.content = ACTIVITY[kind](agents[who].name, value)
    row.text_content = row.content
    row.meta = { activity_type: kind }
    return
  }
  // The editor writes HTML; the client's words arrive as plain text.
  if (options.html) {
    row.content_type = 'html'
    row.content = options.html(image)
    row.text_content = stripHtml(row.content)
  } else if (!fromContact && !options.phone) {
    row.content_type = 'html'
    row.content = toHtml(body)
  } else if (item.inbox === 'email') {
    row.content_type = 'html'
    row.content = `<div>${escapeHtml(body).replaceAll('\n', '<br>')}</div>`
  }
  if (options.mention) {
    const { id, name } = agents[options.mention]
    row.content = row.content.replace(
      '<p>',
      `<p><span class="ld-mention" data-type="agent" data-id="${id}" data-label="${name}" data-mention-suggestion-char="@">@${name}</span> `
    )
    row.text_content = `@${name} ${row.text_content}`
  }
  if (options.deleted) {
    row.content = text(
      options.note ? 'conversation.privateNoteDeleted' : 'conversation.message.deleted'
    )
    row.text_content = row.content
    row.meta.deleted_at = stamp
  }
  if (options.edited) row.meta.edited_at = stamp
  if (options.suggestion) {
    const { suggestion } = options
    const list = suggestion
      .map(
        ({ texto, detalhes = [] }) =>
          `<li>${texto}${detalhes.length ? `<ul>${detalhes.map((detail) => `<li>${detail}</li>`).join('')}</ul>` : ''}</li>`
      )
      .join('')
    row.content = `<p><strong>IA · DECISÃO</strong></p><p><strong>Devedor:</strong> ${contactName}<br><strong>Pedido:</strong> Parcelar em 10 vezes de R$ 300,00</p><p><strong>Sugestão:</strong></p><ol>${list}</ol>`
    row.text_content = stripHtml(row.content)
    row.meta.ai_suggestion = { status: 'pending', kind: 'decisao', items: suggestion }
  }
  if (options.unsupported) row.meta.wa_unsupported = true
  if (options.forwarded) row.meta.forwarded = true
  if (options.transcript) {
    Object.assign(row.meta, { transcript: options.transcript, transcript_status: 'done' })
  }
  if (options.csat) {
    Object.assign(row.meta, {
      is_csat: true,
      is_automated: true,
      csat_uuid: uuidOf(`${item.key}:csat`),
      csat_submitted: true,
      submitted_rating: options.csat.rating,
      submitted_feedback: options.csat.feedback
    })
    row.content = `<p>${text('csat.rateYourInteraction')}</p>`
    row.text_content = text('csat.rateYourInteraction')
  }
  if (row.private) return
  if (item.inbox === 'whatsapp') {
    if (!options.pending && !options.failed)
      row.source_id = `wamid.SEMENTE${row.uuid.replaceAll('-', '')}`
    if (!fromContact) {
      row.meta.whatsapp = { to_phone: phone }
      if (options.failed) {
        Object.assign(row.meta, {
          provider_status: 'failed',
          provider_failed_at: stamp,
          provider_failure_reason: options.failed
        })
      } else if (!options.pending) {
        Object.assign(row.meta, {
          provider_status: 'read',
          provider_sent_at: stamp,
          provider_delivered_at: stamp,
          provider_read_at: stamp
        })
      }
      if (options.phone) row.meta.wa_business_app = true
    }
  }
  if (item.inbox === 'email') {
    const person =
      options.mail?.from === 'beatriz' ? MAIL.beatriz : `${contactName} <${contact.email}>`
    const [from, to] = fromContact ? [person, MAIL.office] : [MAIL.office, person]
    row.source_id = `${row.uuid}@${fromContact ? 'example.com' : EMAIL_DOMAIN}`
    row.meta = {
      ...row.meta,
      subject: index && !fromContact ? `RE: ${item.subject}` : item.subject,
      from: [from],
      to: [to],
      ...(options.mail?.cc ? { cc: [MAIL.finance] } : {}),
      ...(fromContact ? { inbox_address: MAIL.office } : { send_from: MAIL.office })
    }
  }
}

/** linkQuotes resolves the quotes and reactions, which point at other messages. */
function linkQuotes({ item, messages, contactName, agents, contactId }) {
  const author = ({ row }) => {
    if (row.sender_type === 'contact') return { from: 'contact', author: contactName }
    const agent = Object.values(agents).find((other) => other.id === row.sender_id)
    return { from: 'agent', author: agent?.name || ASSISTANT.name, user_id: row.sender_id }
  }
  for (const message of messages) {
    const { quote, react } = message.options
    if (quote) {
      const target = messages.find((other) => other.options.key === quote)
      if (!target) throw new Error(`Citação sem origem em ${item.key}: ${quote}`)
      const [file] = target.files
      message.row.meta.reply_to = {
        uuid: target.row.uuid,
        source_id: target.row.source_id,
        ...author(target),
        text: target.row.text_content.slice(0, 300),
        ...(file ? { media: mediaKind(file.type) } : {}),
        ...(file && mediaKind(file.type) === 'document' ? { file_name: file.name } : {})
      }
    }
    if (react) {
      message.row.meta.reactions = react.map(([who, emoji]) => ({
        emoji,
        from: who === 'c' ? 'contact' : 'agent',
        user_id: who === 'c' ? contactId : agents[who].id,
        name: who === 'c' ? contactName : agents[who].name,
        at: new Date(new Date(message.row.created_at).getTime() + 60_000).toISOString()
      }))
    }
  }
}

/** conversationExtras writes what hangs from the conversations: tags, readings, pins, mentions, SLA, drafts. */
async function conversationExtras(ctx, built) {
  const { db, agents, tags, slas } = ctx
  const rows = { tags: [], people: [], seen: [], pins: [], mentions: [], drafts: [], csat: [] }
  const sla = []
  for (const { item, messages, row } of built) {
    for (const name of item.tags || [])
      rows.tags.push({ conversation_id: item.id, tag_id: tags[name] })
    for (const id of item.participants) rows.people.push({ conversation_id: item.id, user_id: id })
    if (item.pinned) {
      rows.pins.push({
        conversation_id: item.id,
        user_id: agents.helena.id,
        created_at: row.created_at
      })
    }
    if (item.draft) {
      rows.drafts.push({
        conversation_id: item.id,
        user_id: agents.helena.id,
        type: 'reply',
        content: toHtml(item.draft),
        meta: {},
        created_at: row.updated_at,
        updated_at: row.updated_at
      })
    }
    // What the contact wrote after the last reading counts as unread.
    const seen = messages.at(-1 - (item.unread || 0))
    if (seen) {
      for (const key of ['helena', 'rafael', 'camila']) {
        rows.seen.push({
          conversation_id: item.id,
          user_id: agents[key].id,
          last_seen_at: seen.row.created_at
        })
      }
    }
    for (const { options, id, row: message } of messages) {
      if (options.mention) {
        rows.mentions.push({
          conversation_id: item.id,
          message_id: id,
          mentioned_user_id: agents[options.mention].id,
          mentioned_by_user_id: message.sender_id,
          created_at: message.created_at
        })
      }
      if (options.csat) {
        rows.csat.push({
          uuid: message.meta.csat_uuid,
          conversation_id: item.id,
          rating: options.csat.rating,
          feedback: options.csat.feedback,
          meta: {},
          response_timestamp: message.created_at,
          created_at: message.created_at
        })
      }
    }
    if (item.sla) sla.push(slaSql(item, row, slas[item.sla.policy].id))
  }
  const sql = [
    ['conversation_tags', rows.tags],
    ['conversation_participants', rows.people],
    ['conversation_last_seen', rows.seen],
    ['conversation_pins', rows.pins],
    ['conversation_mentions', rows.mentions],
    ['conversation_drafts', rows.drafts],
    ['csat_responses', rows.csat]
  ]
    .filter(([, list]) => list.length)
    .map(([table, list]) =>
      insertSql(
        table,
        list.map((row) => ({ created_at: new Date(), ...row }))
      )
    )
  await db.exec([...sql, ...sla].join('\n'))
}

function slaSql(item, row, policy) {
  const { state, due } = item.sla
  const deadline = lit(ago({ minutes: -(due || 0) }))
  const met = lit(row.first_reply_at || row.last_message_at)
  const start = lit(row.created_at)
  const status = { pendente: 'pending', violado: 'breached', cumprido: 'met' }[state]
  const resolution = state === 'cumprido' ? lit(row.resolved_at) : 'NULL'
  return `
    WITH novo AS (
      INSERT INTO applied_slas (conversation_id, sla_policy_id, status, created_at, first_response_deadline_at, resolution_deadline_at,
        first_response_met_at, first_response_breached_at, resolution_met_at)
      VALUES (${item.id}, ${policy}, '${status}', ${start}, ${state === 'violado' ? deadline : `${start}::timestamptz + interval '2 hours'`},
        greatest(now() + interval '20 hours', ${start}::timestamptz + interval '24 hours'),
        ${state === 'violado' ? 'NULL' : met}, ${state === 'violado' ? deadline : 'NULL'}, ${resolution})
      RETURNING id
    )
    INSERT INTO sla_events (applied_sla_id, sla_policy_id, status, type, created_at, deadline_at, breached_at, met_at)
    SELECT id, ${policy}, '${status}', 'next_response', ${start}, ${state === 'cumprido' ? met : deadline},
      ${state === 'violado' ? deadline : 'NULL'}, ${state === 'cumprido' ? met : 'NULL'} FROM novo;`
}

// --------------------------------------------------------------------- AI assistant, notifications

async function createAssistant(ctx) {
  const { admin, db } = ctx
  const created = await admin.upload('/api/v1/ai/assistants', {
    fields: { data: JSON.stringify(ASSISTANT) },
    files: [{ name: 'iris.png', type: 'image/png', data: assistantAvatar() }]
  })
  ctx.assistantId = created.id
  return db.one(
    `SELECT u.id FROM users u JOIN ai_assistants a ON a.user_id = u.id WHERE a.id = ${created.id}`
  )
}

const assistantAvatar = () =>
  avatar({
    background: '#dcd3f7',
    hair: '#5b45a8',
    skin: '#f1c9b0',
    shirt: '#5b45a8',
    longHair: true
  })

/** assistant writes the conversation between the assistant and the team, and what it learnt. */
async function assistant(ctx) {
  const { db, agents, assistantId, conversationIds } = ctx
  const uuids = {}
  const rows = THREAD.map((entry, index) => {
    const uuid = uuidOf(`thread:${index}`)
    const when = whenOf(entry.when).toISOString()
    if (entry.key) uuids[entry.key] = { uuid, entry }
    const { applied, ...meta } = entry.meta || {}
    if (meta.decided_by) Object.assign(meta, { decided_by_id: agents.helena.id, decided_at: when })
    if (applied) meta.applied_at = when
    const who = meta.contact?.name
    const line = meta.lines?.[0]?.text || meta.subject || entry.content
    meta.preview = who ? `${who} — ${line}` : line
    if (entry.replyTo) {
      const source = uuids[entry.replyTo]
      meta.reply_to = {
        uuid: source.uuid,
        from: 'ai',
        author: ASSISTANT.name,
        text: source.entry.content
      }
    }
    return {
      uuid,
      created_at: when,
      updated_at: when,
      assistant_id: assistantId,
      author: entry.author ? 'agent' : 'ai',
      author_id: entry.author ? agents[entry.author].id : null,
      conversation_id: entry.conversation ? conversationIds[entry.conversation].id : null,
      kind: entry.kind,
      status: entry.status || '',
      due_at: entry.due ? at(businessDay(entry.due), '10:00') : null,
      content: entry.content,
      meta
    }
  })
  const stored = await db.insert('ai_thread_messages', rows, { returning: 'id, kind, content' })
  const lesson = stored.find((row) => row.kind === 'lesson')
  await db.exec(`
    INSERT INTO ai_assistant_lessons (assistant_id, lesson, source_message_id, created_by_id)
    VALUES (${assistantId}, ${lit(lesson.content)}, ${lesson.id}, ${agents.helena.id});
    UPDATE ai_thread_messages SET meta = meta || jsonb_build_object('lesson_id', (SELECT max(id) FROM ai_assistant_lessons)) WHERE id = ${lesson.id};
    INSERT INTO ai_thread_reads (assistant_id, user_id, last_read_id) VALUES (${assistantId}, ${agents.helena.id}, ${lesson.id});`)
}

/** juno writes the conversation Helena has with Juno. */
async function juno(ctx) {
  const { db, agents, contactNames, conversationIds } = ctx
  const nameIn = (key) => contactNames[CONVERSATIONS.find((item) => item.key === key).contact]
  await db.insert(
    'juno_messages',
    JUNO.map(({ when, from = 'assistant', content, steps = [], ...marks }, index) => {
      const date = whenOf(when).toISOString()
      return {
        uuid: uuidOf(`juno:${index}`),
        created_at: date,
        updated_at: date,
        user_id: agents.helena.id,
        role: from,
        status: 'done',
        content,
        error: '',
        reaction: marks.reaction || '',
        feedback: '',
        starred: Boolean(marks.starred),
        steps: steps.map(({ step, action, of, detail }, place) => {
          const conversation = of && conversationIds[of]
          return {
            id: String(place + 1),
            tool: step || action,
            label: step
              ? text(`juno.step.${step}.done`)
              : text(`juno.action.${action}.done`, { name: nameIn(of) }),
            detail,
            status: 'done',
            action: Boolean(action),
            conversation_uuid: conversation?.uuid,
            conversation_number: conversation?.referencia,
            at: date
          }
        })
      }
    })
  )
}

async function notifications(ctx) {
  const { db, agents, conversationIds, contactIds } = ctx
  const helena = agents.helena.id
  const rows = NOTIFICATIONS.map((entry) => {
    const conversation = entry.conversation && conversationIds[entry.conversation]
    const item = CONVERSATIONS.find((other) => other.key === entry.conversation)
    const actor = entry.actor === 'c' ? contactIds[item.contact] : agents[entry.actor]?.id
    const reference = { referenceNumber: conversation?.referencia }
    const next = brDate(businessDay(1))
    const titles = {
      new_reply: () => text('notification.newReply', reference),
      mention: () =>
        text('notification.mentionedInConversation', {
          ...reference,
          author: agents[entry.actor].name
        }),
      assignment: () => text('notification.conversationAssigned', reference),
      conversation_reopened: () => text('notification.conversationReopened', reference),
      sla_next_response_warning: () =>
        text('notification.slaAlert', {
          ...reference,
          type: text(`sla.alertType.${entry.alert}`),
          metric: text(`sla.metric.${entry.metric}`)
        }),
      court_notice: () =>
        entry.count === 1 ? '1 nova intimação' : `${entry.count} novas intimações`
    }
    return {
      created_at: ago({ minutes: entry.when }),
      updated_at: ago({ minutes: entry.when }),
      user_id: helena,
      notification_type: entry.type,
      title: titles[entry.type](),
      body: entry.body || `${entry.name} · prazo mais próximo em ${next}`,
      is_read: Boolean(entry.read),
      conversation_id: conversation?.id ?? null,
      actor_id: actor ?? null,
      meta: entry.system
        ? {
            url: `/viajud/intimacoes/${entry.system}`,
            sistema: entry.system,
            quantidade: entry.count
          }
        : {}
    }
  })
  await db.insert('user_notifications', rows)
}

// ------------------------------------------------------------------------------------------- Viajud

async function courtCases(ctx) {
  const { db, admin, agents } = ctx
  const setting = (key, value) =>
    `INSERT INTO viajud.config (chave, valor) VALUES (${lit(key)}, ${lit(value)}) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor;`
  await db.exec(
    [
      setting('juizos_eproc', JSON.stringify(EPROC_UNITS)),
      insertSql('viajud.indices', indexSeries()),
      insertSql('viajud.certificado_projudi', [{ id: 1, segredo: 'ficticio', ...CERTIFICATE }]),
      insertSql(
        'viajud.regras',
        RULES.map(({ escopo, texto, by, days, ativo = 1, origem }) => ({
          escopo,
          texto,
          ativo,
          usuario_id: agents[by].id,
          origem: origem
            ? `Processo ${CASES.find((item) => item.key === 'projudi-completo').number}`
            : null,
          criado_em: ago({ days, hours: 3 })
        }))
      )
    ].join('\n')
  )

  const running = []
  const out = {}
  for (const item of CASES) {
    const built = await buildCase(ctx, item, admin)
    const [{ id }] = await db.insert('viajud.processos', [built.row], { returning: 'id' })
    out[item.key] = { id, numero: item.number, sistema: item.system }
    if (item.running) running.push({ id, status: item.status, mensagem: item.message })
    await db.exec(caseRecords(ctx, item, id, built).join('\n') || 'SELECT 1;')
  }
  await archivedWork(ctx)
  const totals = `(SELECT count(*) FROM viajud.processos p WHERE p.sistema = l.sistema AND p.presente = 1)`
  await db.exec(
    `${insertSql(
      'viajud.listas',
      LISTS.map((list) => ({ mensagem: '', avisos: [], falhas: 0, ...list }))
    )}
     UPDATE viajud.listas l SET mensagem = ${totals} || ' processo(s)' WHERE mensagem = '';`
  )
  return { processos: out, em_andamento: running }
}

/** buildCase writes the files of a case and gives its row. */
async function buildCase(ctx, item, admin) {
  const { agents, data } = ctx
  const { system, number, notices, unit, kind, client, other } = item
  const now = new Date()
  const sign = signature(system, notices)
  // After an analysis, a new notice makes the case new again: its files and analysis are of the older ones.
  const known = item.analysed ? notices.slice(-item.analysed) : notices
  const result = analysisOf({ ...item, notices: known })
  const latest = item.versions?.at(-1)
  const updated = item.running
    ? now
    : item.filing
      ? ago({ minutes: item.filing.minutes })
      : latest
        ? ago({ days: latest.daysAgo, hours: 2 })
        : ago({ minutes: Math.min(20 + (item.received || 60) * 10, 5000) })
  let folder = null
  let files = []
  const versions = []

  if (item.collected || result) {
    const collectedAt = ago({ hours: Math.max(1, Math.min(26, (item.received || 30) / 3)) })
    const startedAt = ago({ days: 240 })
    const cover = (system === 'projudi' ? projudiCover : eprocCover)({
      number,
      unit,
      kind,
      author: client,
      defendant: other
    })
    const made = item.events
      ? writePackage(data, {
          system,
          number,
          notices: known,
          cover,
          events: item.events(item),
          collectedAt,
          warnings: item.warnings || []
        })
      : simplePackage(data, {
          system,
          number,
          notices: known,
          author: client,
          defendant: other,
          unit,
          kind,
          startedAt,
          collectedAt
        })
    folder = made.folder
    if (item.collectedFiles) files.push(...packageFiles(data, folder, number))
    if (item.message?.includes('documento(s)')) {
      item.message = item.message.replace(/^\d+/, String(made.pack.documentos.length))
    }
  }

  if (item.calculation) {
    result._calculo = await admin.post('/api/v1/viajud/calculo', {
      ...item.calculation,
      autos: number,
      credor: client,
      devedor: other,
      data_calculo: new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
    })
    result._demonstrativo_separado = true
  }

  const history =
    item.versions ||
    (result ? [{ version: 1, adendo: '', daysAgo: 0, by: item.owner || 'helena' }] : [])
  for (const version of history) {
    const current = version.version === item.version
    const madeAt = version.daysAgo ? ago({ days: version.daysAgo, hours: 2 }) : updated
    const content = {
      ...result,
      ...(version.providencia ? { providencia: version.providencia } : {}),
      _versao: version.version,
      _gerado_em: madeAt.toISOString()
    }
    if (!current) delete content._calculo
    const day = officeDay(madeAt)
    const made = []
    if (content.peca) {
      const name = version.name ? `${version.name} ${number}` : result.nome_arquivo
      content.nome_arquivo = name
      made.push(...writeDocument(data, { texto: content.peca, nome: name, day }))
    }
    if (content._calculo) {
      made.push(
        ...writeDocument(data, {
          texto: statement(content._calculo, item),
          nome: `Demonstrativo de débito ${number}`,
          sem_timbrado: true,
          tipo: 'calculo',
          day
        })
      )
    }
    versions.push({
      versao: version.version,
      usuario_id: agents[version.by].id,
      adendo: version.adendo || null,
      resultado: content,
      arquivos: made,
      criado_em: madeAt
    })
    if (current && item.related) {
      made.push(writeRelated(data, { ...item.related, number, version: item.version, day }))
    }
    if (current) {
      files = [...made, ...files]
      Object.assign(result, content)
    }
  }

  const row = {
    sistema: system,
    numero: number,
    dados: {
      url: item.url || '',
      intimacoes: notices,
      // The class and the unit of the court come with the case files; Projudi's list already has them.
      ...(folder || system === 'projudi' ? { capa: { classe: kind, juizo: unit } } : {}),
      ...(item.registered
        ? { cadastro: { usuario_id: agents.helena.id, em: ago({ days: 2 }).toISOString() } }
        : {})
    },
    assinatura: sign,
    assinatura_gerada: result ? signature(system, known) : null,
    presente: item.present === false ? 0 : 1,
    visto_em: ago({ hours: item.received || 48 }),
    atualizado_em: updated,
    status: item.running ? 'nova' : item.status,
    mensagem: item.message || null,
    bloqueado_por: item.owner ? agents[item.owner].id : null,
    bloqueado_em: item.owner ? ago({ hours: Math.min(item.received || 5, 20) }) : null,
    orientacao: item.orientation || null,
    resultado: result,
    arquivos: files.length ? files : null,
    pasta: folder,
    versao: item.version || 0
  }
  return { row, versions, sign, known }
}

/** statement lists a calculation in the petition markup, as the separate file of the petition. */
function statement(result, item) {
  const money = (value) =>
    Number(value)
      .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      .replace(/\s/g, ' ')
  return [
    '@FECHO: nenhum',
    '@TITULO: Demonstrativo de débito atualizado',
    `@SEMRECUO: **Autos:** ${item.number}`,
    `@SEMRECUO: **Credor:** ${item.client}`,
    `@SEMRECUO: **Devedor:** ${item.other}`,
    '@ESPACO',
    ...(result.criterios_texto || []).map((line) => `@SEMRECUO: ${line}`),
    '@ESPACO',
    '| Descrição | Data | Valor |',
    ...item.calculation.parcelas.map(
      (row) =>
        `| ${row.descricao} | ${row.data.split('-').reverse().join('/')} | ${money(row.valor)} |`
    ),
    ...item.calculation.abatimentos.map(
      (row) =>
        `| (-) ${row.descricao} | ${row.data.split('-').reverse().join('/')} | ${money(row.valor)} |`
    ),
    `| **Total atualizado** |  | **${money(result.total)}** |`
  ].join('\n')
}

/** caseRecords gives the statements for the versions, filings, waivers and arrivals of a case. */
function caseRecords(ctx, item, id, { versions, sign, row }) {
  const { agents } = ctx
  const sql = []
  const projudi = item.system === 'projudi'
  if (versions.length) {
    sql.push(
      insertSql(
        'viajud.versoes',
        versions.map((version) => ({ processo_id: id, ...version }))
      )
    )
  }
  const filing = (record, signatureOf, when, receipt) => {
    const common = {
      processo_id: id,
      assinatura: signatureOf,
      versao: record.version || item.version,
      usuario_id: agents[record.by].id,
      estado: record.estado,
      ciencia: record.ciencia || 0,
      recibo: receipt,
      mensagem: record.mensagem,
      atualizado_em: when
    }
    if (projudi) {
      return insertSql('viajud.protocolos_projudi', [
        {
          ...common,
          titular: CERTIFICATE.titular,
          digital: CERTIFICATE.digital,
          tipo: record.tipo || 'manifestacao',
          urgente: record.urgente || 0,
          anexos: '[]'
        }
      ])
    }
    const documents = record.renuncia
      ? []
      : (
          record.documentos ||
          (row.arquivos || []).filter((f) => f.tipo === 'peca_pdf').map((f) => f.nome)
        ).map((nome) => ({
          nome,
          tipo: 'PETIÇÃO',
          sigilo: 'Padrão do eproc',
          observacao: '',
          sha256: '',
          bytes: 0
        }))
    return insertSql('viajud.protocolos_eproc', [
      {
        ...common,
        evento: record.evento,
        prazos: JSON.stringify(record.prazos || eventsOf(item)),
        documentos: JSON.stringify(documents),
        pasta: record.renuncia ? '' : 'tmpficticio',
        renuncia: record.renuncia || 0,
        status_analise: record.renuncia ? 'sem_peca' : null,
        parados: record.parados ? JSON.stringify(record.parados) : null
      }
    ])
  }
  if (item.filing) {
    const when = ago({ minutes: item.filing.minutes })
    const done = item.filing.estado === 'cumprido'
    sql.push(
      filing(item.filing, sign, when, done ? item.filing.recibo || receiptOf(id, when) : null)
    )
  }
  for (const [index, record] of (item.oldFilings || []).entries()) {
    const when = ago({ days: record.daysAgo, hours: index })
    sql.push(
      filing(
        record,
        `antiga${String(index).padStart(10, '0')}`,
        when,
        record.recibo || receiptOf(id, when)
      )
    )
  }
  for (const [index, waiver] of (item.waivers || []).entries()) {
    const notice = typeof waiver.notice === 'number' ? item.notices[waiver.notice] : waiver.notice
    const when = ago({ days: waiver.daysAgo || 0, minutes: waiver.minutes || 0 })
    sql.push(
      insertSql('viajud.renuncias_projudi', [
        {
          processo_id: id,
          chave: noticeKey(notice),
          assinatura: waiver.daysAgo ? `antiga${String(index).padStart(10, '0')}` : sign,
          versao: waiver.version || item.version,
          ato: notice,
          usuario_id: agents[waiver.by].id,
          estado: waiver.estado,
          ciencia: waiver.ciencia || 0,
          recibo: waiver.estado === 'cumprido' ? receiptOf(id, when, 7) : null,
          mensagem: waiver.mensagem,
          status_analise:
            item.analysis && typeof item.analysis === 'string' ? 'concluido' : 'sem_peca',
          atualizado_em: when
        }
      ])
    )
  }
  if (item.notices.length) {
    sql.push(
      insertSql(
        'viajud.intimacoes_recebidas',
        item.notices.map((notice, index) => {
          const arrived = ago({ hours: (item.received || 72) + index })
          return {
            processo_id: id,
            sistema: item.system,
            chave: noticeKey(notice),
            inicial: 0,
            prazo: notice.final_prazo,
            recebida_em: arrived,
            avisada_em: arrived
          }
        })
      )
    )
  }
  return sql
}

const eventsOf = (item) =>
  item.notices.map((notice, index) => ({
    seq: 14 + index * 3,
    ato: notice.evento,
    data: notice.data_envio,
    fim: notice.final_prazo,
    pendente: notice.situacao === 'ciencia'
  }))

const receiptOf = (id, when, kind = 0) =>
  `000${kind}${String(id).padStart(6, '0')}${when.toISOString().replace(/\D/g, '').slice(0, 14)}`

/** archivedWork records what was filed in the last two months, for the numbers and the chart of the home. */
async function archivedWork(ctx) {
  const { db, agents } = ctx
  const rows = await db.insert(
    'viajud.processos',
    ARCHIVED.map(({ system, number, client, unit }) => ({
      sistema: system,
      numero: number,
      dados: {
        url: '',
        intimacoes: [],
        capa: { classe: 'CUMPRIMENTO DE SENTENÇA', juizo: unit },
        partes: client
      },
      assinatura: signature(system, []),
      presente: 0,
      visto_em: ago({ days: 90 }),
      atualizado_em: ago({ days: 40 }),
      status: 'nova',
      versao: 0
    })),
    { returning: 'id, sistema' }
  )
  const projudi = []
  const eproc = []
  const waivers = []
  pastFilings().forEach((filing, index) => {
    const cases = rows.filter((row) => row.sistema === filing.system)
    const row = cases[index % cases.length]
    const common = {
      processo_id: row.id,
      assinatura: `passada${String(index).padStart(9, '0')}`,
      versao: 1,
      usuario_id: agents[filing.by].id,
      estado: 'cumprido',
      atualizado_em: filing.at
    }
    const receipt = `0009${String(index).padStart(6, '0')}${filing.at.toISOString().replace(/\D/g, '').slice(0, 14)}`
    if (filing.system !== 'projudi') {
      eproc.push({
        ...common,
        evento: filing.waiver ? 'RENÚNCIA AO PRAZO' : 'PETIÇÃO',
        prazos: '[]',
        documentos: '[]',
        pasta: '',
        ciencia: 0,
        renuncia: filing.waiver ? 1 : 0,
        recibo: `Evento ${100 + index}`,
        mensagem: filing.waiver ? 'Prazo renunciado no eproc.' : 'Petição protocolada no eproc.'
      })
    } else if (filing.waiver) {
      const notice = {
        evento: `INTIMAÇÃO ANTIGA ${index}`,
        data_envio: brDate(officeDay(filing.at))
      }
      waivers.push({
        ...common,
        chave: noticeKey(notice),
        ato: notice,
        ciencia: 0,
        recibo: receipt,
        mensagem: 'Prazo renunciado.',
        status_analise: 'sem_peca'
      })
    } else {
      projudi.push({
        ...common,
        titular: CERTIFICATE.titular,
        digital: CERTIFICATE.digital,
        tipo: 'manifestacao',
        urgente: 0,
        anexos: '[]',
        ciencia: 0,
        recibo: receipt,
        mensagem: 'Intimação cumprida.'
      })
    }
  })
  await db.insert('viajud.protocolos_projudi', projudi)
  await db.insert('viajud.protocolos_eproc', eproc)
  await db.insert('viajud.renuncias_projudi', waivers)
}
