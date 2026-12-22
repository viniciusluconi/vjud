// Shared by the scripts of this folder: arguments, Postgres (through psql), Redis, the API client,
// dates and the identifiers the server and the robot compute.
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

export const PASSWORD = 'SenhaDeTeste!123'
export const SYSTEM_PASSWORD = 'SistemaDeTeste!123'
// Fixed on purpose: this environment only listens on this machine and holds no real data.
export const ROBOT_TOKEN = 'token-ficticio-do-robo'

export const DEFAULTS = {
  porta: '9100',
  robo: '9101',
  dsn: 'postgres://libredesk:libredesk@127.0.0.1:5432',
  banco: 'vjud_ficticio',
  redis: '127.0.0.1:6379/5'
}

/** readArgs reads `--nome valor` and `--nome=valor`; the names in `flags` take no value. */
export function readArgs(argv, { flags = [], known = [] } = {}) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const match = /^--([a-z-]+)(?:=(.*))?$/s.exec(argv[i])
    if (!match) throw new Error(`Argumento inesperado: ${argv[i]}`)
    const [, name, inline] = match
    if (flags.includes(name)) {
      out[name] = true
      continue
    }
    if (known.length && !known.includes(name)) throw new Error(`Opção desconhecida: --${name}`)
    const value = inline ?? argv[++i]
    if (value === undefined) throw new Error(`Falta o valor de --${name}.`)
    out[name] = value
  }
  return out
}

/**
 * localOnly refuses an address out of this machine: the database and the cache are erased at each start, and
 * nothing here may reach the internet.
 */
export function localOnly(host, what) {
  if (!['localhost', '127.0.0.1'].includes(host)) {
    throw new Error(`${what} só pode ser localhost ou 127.0.0.1, e não "${host}".`)
  }
  return host
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** waitFor calls `check` until it returns something truthy, and fails after `timeout` milliseconds. */
export async function waitFor(label, check, { timeout = 60_000, every = 250 } = {}) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      last = error
    }
    await sleep(every)
  }
  throw new Error(`Tempo esgotado: ${label}.${last ? ` (${last.message})` : ''}`)
}

// ---------------------------------------------------------------------------------------- Postgres

/** findPsql also looks where Homebrew leaves the versions it does not link into the PATH. */
export function findPsql() {
  const kegs = ['/opt/homebrew/opt', '/usr/local/opt'].flatMap((base) =>
    fs.existsSync(base)
      ? fs
          .readdirSync(base)
          .filter((name) => /^(postgresql|libpq)(@\d+)?$/.test(name))
          .sort()
          .reverse()
          .map((name) => path.join(base, name, 'bin', 'psql'))
      : []
  )
  for (const candidate of [process.env.PSQL, 'psql', ...kegs].filter(Boolean)) {
    const { error, status } = spawnSync(candidate, ['--version'], { stdio: 'ignore' })
    if (!error && status === 0) return candidate
  }
  throw new Error(
    'psql não encontrado. Instale o cliente do Postgres ou informe o caminho na variável PSQL.'
  )
}

/** parseDsn splits postgres://user:password@host:port, with no database name. */
export function parseDsn(dsn) {
  const url = new URL(dsn)
  if (!/^postgres(ql)?:$/.test(url.protocol))
    throw new Error('O endereço do banco começa com postgres://')
  return {
    host: localOnly(url.hostname, 'O endereço do Postgres'),
    port: url.port || '5432',
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password)
  }
}

export class Database {
  constructor(dsn, name) {
    this.server = parseDsn(dsn)
    this.name = name
    this.psql = findPsql()
    this.running = new Set()
  }

  /** cancel stops what is running: on SIGINT, psql also cancels the query, which would go on without it. */
  cancel() {
    for (const child of this.running) child.kill('SIGINT')
  }

  /** exec runs a script, sent through the standard input so its size does not matter. */
  exec(sql) {
    const { host, port, user, password } = this.server
    return new Promise((resolve, reject) => {
      const child = spawn(this.psql, ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], {
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          LANG: 'C.UTF-8',
          PGHOST: host,
          PGPORT: port,
          PGUSER: user,
          PGPASSWORD: password,
          PGDATABASE: this.name,
          PGCLIENTENCODING: 'UTF8',
          PGTZ: 'UTC',
          PGCONNECT_TIMEOUT: '10',
          PGOPTIONS: '-c client_min_messages=warning'
        }
      })
      this.running.add(child)
      child.on('close', () => this.running.delete(child))
      const out = []
      const errors = []
      child.stdout.on('data', (chunk) => out.push(chunk))
      child.stderr.on('data', (chunk) => errors.push(chunk))
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) return resolve(Buffer.concat(out).toString('utf8').trim())
        reject(
          new Error(`psql: ${Buffer.concat(errors).toString('utf8').trim() || `código ${code}`}`)
        )
      })
      child.stdin.on('error', () => {})
      child.stdin.end(sql)
    })
  }

  /** rows runs one query, or one statement with RETURNING, and gives its rows as objects. */
  async rows(query, before = '') {
    const text = await this.exec(
      `${before}\nWITH t AS (${query}) SELECT coalesce(json_agg(row_to_json(t)), '[]'::json) FROM t;`
    )
    return JSON.parse(text)
  }

  async one(query, before = '') {
    return (await this.rows(query, before))[0] || null
  }

  /** insert writes rows with the same columns; the column types come from the table itself. */
  async insert(table, rows, { returning = '' } = {}) {
    if (!rows.length) return []
    const sql = insertSql(table, rows)
    if (!returning) {
      await this.exec(sql)
      return []
    }
    return this.rows(`${sql.replace(/;$/, '')} RETURNING ${returning}`)
  }
}

export function insertSql(table, rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const list = columns.map((name) => `"${name}"`).join(', ')
  return `INSERT INTO ${table} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${table}, ${lit(JSON.stringify(rows))}::json);`
}

/** lit writes a value as an SQL literal. Objects become JSON. */
export function lit(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return `'${value.toISOString()}'`
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return `'${text.replaceAll("'", "''")}'`
}

// ------------------------------------------------------------------------------------------- Redis

export function parseRedis(text) {
  const match = /^(?:redis:\/\/)?([^:/]+):(\d+)\/(\d+)$/.exec(text)
  if (!match) throw new Error('O endereço do Redis tem a forma 127.0.0.1:6379/5')
  return {
    host: localOnly(match[1], 'O endereço do Redis'),
    port: Number(match[2]),
    db: Number(match[3])
  }
}

function parseReply(buffer, at = 0) {
  const end = buffer.indexOf('\r\n', at)
  if (end < 0) return null
  const line = buffer.toString('utf8', at + 1, end)
  const next = end + 2
  switch (String.fromCharCode(buffer[at])) {
    case '+':
      return { value: line, next }
    case ':':
      return { value: Number(line), next }
    case '-':
      return { value: new Error(line), next }
    case '$': {
      const size = Number(line)
      if (size < 0) return { value: null, next }
      if (buffer.length < next + size + 2) return null
      return { value: buffer.toString('utf8', next, next + size), next: next + size + 2 }
    }
    case '*': {
      const items = []
      let cursor = next
      for (let i = 0; i < Number(line); i++) {
        const item = parseReply(buffer, cursor)
        if (!item) return null
        items.push(item.value)
        cursor = item.next
      }
      return { value: items, next: cursor }
    }
  }
  return { value: new Error('resposta desconhecida do Redis'), next: buffer.length }
}

/** redis sends commands to the chosen database and gives their replies. */
export function redis(address, ...commands) {
  const { host, port, db } = parseRedis(address)
  const all = [['SELECT', String(db)], ...commands]
  const encoded = all
    .map(
      (words) =>
        `*${words.length}\r\n${words.map((w) => `$${Buffer.byteLength(w)}\r\n${w}\r\n`).join('')}`
    )
    .join('')
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port }, () => socket.write(encoded))
    socket.setTimeout(5000, () => socket.destroy(new Error('O Redis não respondeu.')))
    socket.on('error', reject)
    let buffer = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      const replies = []
      let at = 0
      while (replies.length < all.length && at < buffer.length) {
        const reply = parseReply(buffer, at)
        if (!reply) return
        replies.push(reply.value)
        at = reply.next
      }
      if (replies.length < all.length) return
      socket.end()
      const failure = replies.find((reply) => reply instanceof Error)
      if (failure) reject(new Error(`Redis: ${failure.message}`))
      else resolve(replies.slice(1))
    })
  })
}

// --------------------------------------------------------------------------------------------- API

export class ApiError extends Error {
  constructor(method, route, status, body) {
    super(`${method} ${route}: ${status} ${body?.message || ''}`.trim())
    this.status = status
    this.body = body
  }
}

/** Api is one signed-in person: it keeps the session cookies and repeats the CSRF one in a header. */
export class Api {
  constructor(base) {
    localOnly(new URL(base).hostname, 'O endereço do servidor')
    this.base = base.replace(/\/$/, '')
    this.cookies = new Map()
  }

  get cookieHeader() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
  }

  async request(method, route, { body, form, headers = {}, raw = false } = {}) {
    const csrf = this.cookies.get('csrf_token')
    const response = await fetch(this.base + route, {
      method,
      redirect: 'manual',
      headers: {
        ...(this.cookies.size ? { Cookie: this.cookieHeader } : {}),
        ...(csrf && method !== 'GET' ? { 'X-CSRFTOKEN': csrf } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers
      },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined)
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';')
      const at = pair.indexOf('=')
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1))
    }
    if (raw) return response
    const text = await response.text()
    let parsed = null
    try {
      parsed = JSON.parse(text)
    } catch {
      // Not JSON: a file, or the page of an unknown address.
    }
    if (!response.ok) throw new ApiError(method, route, response.status, parsed)
    return parsed && 'data' in parsed ? parsed.data : (parsed ?? text)
  }

  get(route) {
    return this.request('GET', route)
  }
  post(route, body = {}) {
    return this.request('POST', route, { body })
  }
  put(route, body = {}) {
    return this.request('PUT', route, { body })
  }
  delete(route) {
    return this.request('DELETE', route)
  }

  /** upload sends a multipart form: text fields, and files as { field, name, type, data }. */
  upload(route, { fields = {}, files = [], method = 'POST' } = {}) {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, String(value))
    for (const file of files) {
      form.append(file.field || 'files', new Blob([file.data], { type: file.type }), file.name)
    }
    return this.request(method, route, { form })
  }

  async login(email, password = PASSWORD) {
    this.user = await this.post('/api/v1/auth/login', { email, password })
    return this
  }
}

// ------------------------------------------------------------------------------------------- Dates

const DAY = 86_400_000
const OFFICE_OFFSET = 3 * 3_600_000
const pad = (n, size = 2) => String(n).padStart(size, '0')

// National holidays with a fixed date. The court recess (20/12 to 20/01) is left out on purpose:
// with it, an environment made in that month would have no deadline this week.
const HOLIDAYS = new Set([
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25'
])

/** officeDay is an instant's calendar day in the office (UTC-3), as a UTC midnight. */
export const officeDay = (date = new Date()) =>
  new Date(Math.floor((date.getTime() - OFFICE_OFFSET) / DAY) * DAY)

const isBusinessDay = (day) =>
  day.getUTCDay() % 6 !== 0 &&
  !HOLIDAYS.has(`${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`)

export const addDays = (day, count) => new Date(day.getTime() + count * DAY)

/** businessDay counts working days from a day; zero gives the day itself, or the next working one. */
export function businessDay(count, from = officeDay()) {
  let day = from
  if (count === 0) {
    while (!isBusinessDay(day)) day = addDays(day, 1)
    return day
  }
  for (let left = Math.abs(count); left > 0;) {
    day = addDays(day, Math.sign(count))
    if (isBusinessDay(day)) left--
  }
  return day
}

/** at puts an office clock time ("14:30") on a calendar day. */
export function at(day, time = '09:00') {
  const [hours, minutes, seconds = 0] = time.split(':').map(Number)
  return new Date(day.getTime() + OFFICE_OFFSET + ((hours * 60 + minutes) * 60 + seconds) * 1000)
}

export const ago = ({ days = 0, hours = 0, minutes = 0, seconds = 0 }) =>
  new Date(Date.now() - (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000)

/** brDate writes a calendar day as "22/12/2026". */
export const brDate = (day) =>
  `${pad(day.getUTCDate())}/${pad(day.getUTCMonth() + 1)}/${pad(day.getUTCFullYear(), 4)}`

/** brDateTime writes an instant with the office's clock, as eproc does: "22/12/2026 14:30:05". */
export function brDateTime(date, { seconds = true } = {}) {
  const local = new Date(date.getTime() - OFFICE_OFFSET)
  const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`
  return `${brDate(local)} ${time}${seconds ? `:${pad(local.getUTCSeconds())}` : ''}`
}

export const isoDay = (day) => day.toISOString().slice(0, 10)

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro'
]
export const longDate = (day) =>
  `${day.getUTCDate()} de ${MONTHS[day.getUTCMonth()]} de ${day.getUTCFullYear()}`

// ------------------------------------------------------------------------------------- Identifiers

const sha = (algorithm, text) => crypto.createHash(algorithm).update(text).digest('hex')
export const sha256 = (data) => sha('sha256', data)

/** uuidOf gives always the same UUID to the same name, so tests can point at an item. */
export function uuidOf(name) {
  const hex = sha256(`vjud-ficticio:${name}`)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

const squeeze = (text) => text.split(/\s+/).filter(Boolean).join(' ')

/** eventTitle is the notice's title without what changes with the days, as the server reads it. */
export function eventTitle(text) {
  const title = String(text ?? '')
    .replace(
      /\s*\((?:\d+\s+dias?\b[^)]*|\d{1,2}\s+de\s+\p{L}+\s+de\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4})\)\s*$/iu,
      ''
    )
    .replace(/[\s.]*\bVeiculado no DJEN em \d{1,2}\/\d{1,2}\/\d{4}[\s.]*$/i, '')
    .replace(/\b(cancelada)\s+cancelada\b/i, '$1')
  return squeeze(title.normalize('NFKC').toLowerCase().replaceAll('ß', 'ss'))
}

const plain = (text) =>
  squeeze(
    String(text ?? '')
      .normalize('NFKD')
      .replace(/[^\x00-\x7f]/g, '')
      .toLowerCase()
  )

/** noticeKey identifies one notice of a Projudi case (noticeKey in Go, renuncia.chave in Python). */
export function noticeKey(notice) {
  const parts = [eventTitle(notice.evento), notice.data_envio, notice.parte_juizo || '']
  return sha256(`[${parts.map((part) => JSON.stringify(plain(part))).join(', ')}]`)
}

/** pyJson writes JSON the way Python's json.dumps does, which is what the robot hashes. */
export function pyJson(value, sorted = false) {
  if (Array.isArray(value)) return `[${value.map((item) => pyJson(item, sorted)).join(', ')}]`
  if (value && typeof value === 'object') {
    const keys = sorted ? Object.keys(value).sort() : Object.keys(value)
    return `{${keys.map((key) => `${JSON.stringify(key)}: ${pyJson(value[key], sorted)}`).join(', ')}}`
  }
  return JSON.stringify(value ?? null)
}

const EPROC_VOLATILE = ['inicio_prazo', 'final_prazo', 'situacao', 'prazo', 'ultimo_dia_ciencia']

/** signature is pipeline.assinatura: it changes when the court sends another notice. */
export function signature(system, notices) {
  const stable = (notice) => {
    const copy = { ...notice }
    if (system.startsWith('eproc')) {
      for (const field of EPROC_VOLATILE) delete copy[field]
    } else if (copy.situacao) {
      delete copy.situacao
      delete copy.grau
      copy.inicio_prazo = ''
      copy.final_prazo = ''
    }
    return pyJson(copy, true)
  }
  return sha('sha1', pyJson(notices.map(stable).sort())).slice(0, 16)
}
