#!/usr/bin/env node
// Starts the fictitious environment: a new database, the real server, the fake court robot and the data.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULTS,
  Database,
  PASSWORD,
  ROBOT_TOKEN,
  SYSTEM_PASSWORD,
  parseDsn,
  parseRedis,
  readArgs,
  redis,
  waitFor
} from './comum.mjs'
import { AGENTS, EMAIL_DOMAIN } from './dados-atendimento.mjs'
import { keepIndexesFresh, presetLanguage, resumeRunning, seed } from './semear.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MARKER = '.vjud-ficticio'
const HELP = `Uso: node iniciar.mjs --binario <libredesk> --pasta <pasta de trabalho> [opções]

  --porta 9100      porta do servidor
  --robo 9101       porta do robô fictício (a seguinte recebe os e-mails)
  --dsn postgres://usuario:senha@127.0.0.1:5432
  --banco vjud_ficticio
  --redis 127.0.0.1:6379/5
  --so-semear       recria o banco, grava os dados e sai
  --sem-semear      inicia com o banco e a pasta que já existem

Sem --sem-semear, o banco do Postgres, o do Redis e a pasta de trabalho são apagados. Para dois ambientes ao
mesmo tempo, mude os três e as portas.`

const log = (message) => console.error(`[ficticio] ${message}`)
const children = []
let stopping = false

/** run starts a program that keeps running, with its output in a file of the work folder. */
function run(name, command, args, options) {
  const output = fs.openSync(path.join(options.cwd, `${name}.log`), 'a')
  // In a group of its own, so a Ctrl-C reaches only this script, which stops them in the right order.
  const child = spawn(command, args, {
    ...options,
    detached: true,
    stdio: ['ignore', output, output]
  })
  children.push({ name, child })
  child.on('error', (error) => stop(1, `${name} não iniciou: ${error.message}`))
  child.on('exit', (code) => {
    if (!stopping)
      stop(
        1,
        `${name} parou sozinho (código ${code}). Veja ${path.join(options.cwd, `${name}.log`)}`
      )
  })
  return child
}

/** once runs a command to its end and fails with what it printed. */
function once(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('exit', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`${path.basename(command)} ${args.join(' ')}:\n${output.slice(-2000)}`))
    )
  })
}

/** stop ends what was started here, the robot first: the server waits for the answers it still expects. */
async function stop(code, message) {
  if (stopping) return
  stopping = true
  if (message) log(message)
  for (const { child } of children) {
    if (child.exitCode === null && child.pid) {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      child.kill('SIGTERM')
      const timer = setTimeout(() => child.kill('SIGKILL'), 15_000)
      await gone
      clearTimeout(timer)
    }
  }
  process.exit(code)
}

const portIsFree = (port) =>
  new Promise((resolve) => {
    const probe = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => probe.close(() => resolve(true)))
      .listen(port, '127.0.0.1')
  })

/** prepareFolder empties the work folder, but only one made by this script. */
function prepareFolder(folder) {
  if (fs.existsSync(folder) && fs.readdirSync(folder).length) {
    if (!fs.existsSync(path.join(folder, MARKER))) {
      throw new Error(
        `A pasta ${folder} tem arquivos que não são deste ambiente. Escolha uma pasta vazia.`
      )
    }
    fs.rmSync(folder, { recursive: true, force: true })
  }
  for (const name of ['dados', 'uploads'])
    fs.mkdirSync(path.join(folder, name), { recursive: true })
  fs.writeFileSync(path.join(folder, MARKER), 'Pasta apagada a cada início do ambiente fictício.\n')
}

/** configure starts from the sample, so a new option of the server comes with its default. */
function configure(sample, sections) {
  const lines = sample.split('\n')
  for (const [section, values] of Object.entries(sections)) {
    let start = lines.findIndex((line) => line.trim() === `[${section}]`)
    if (start < 0) start = lines.push('', `[${section}]`) - 1
    for (const [key, value] of Object.entries(values)) {
      const next = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line))
      const end = next < 0 ? lines.length : next
      const known = lines.findIndex(
        (line, index) => index > start && index < end && new RegExp(`^\\s*${key}\\s*=`).test(line)
      )
      const line = `${key} = ${JSON.stringify(value)}`
      if (known >= 0) lines[known] = line
      else lines.splice(start + 1, 0, line)
    }
  }
  return lines.join('\n')
}

async function main() {
  const args = {
    ...DEFAULTS,
    ...readArgs(process.argv.slice(2), {
      flags: ['so-semear', 'sem-semear', 'ajuda'],
      known: ['binario', 'pasta', 'porta', 'robo', 'dsn', 'banco', 'redis']
    })
  }
  if (args.ajuda || !args.binario || !args.pasta) {
    console.error(HELP)
    process.exit(args.ajuda ? 0 : 2)
  }
  const binary = path.resolve(args.binario)
  const folder = path.resolve(args.pasta)
  const port = Number(args.porta)
  const robotPort = Number(args.robo)
  const fresh = !args['sem-semear']
  fs.accessSync(binary, fs.constants.X_OK)
  for (const wanted of [port, robotPort, robotPort + 1]) {
    if (!(await portIsFree(wanted))) throw new Error(`A porta ${wanted} já está em uso.`)
  }
  if (parseRedis(args.redis).db === 0) {
    throw new Error('Use um banco do Redis diferente do 0: ele é apagado a cada início.')
  }
  // The database is dropped: the name must say it is one of these.
  if (!/^vjud_ficticio\w*$/.test(args.banco)) {
    throw new Error('O nome do banco começa com vjud_ficticio.')
  }
  await redis(args.redis, ['PING'])
  const db = new Database(args.dsn, args.banco)
  // Not 127.0.0.1: without HTTPS, the server only takes a WebSocket whose origin is "localhost".
  const base = `http://localhost:${port}`
  const robot = { port: robotPort, url: `http://127.0.0.1:${robotPort}` }
  const data = path.join(folder, 'dados')
  const config = path.join(folder, 'config.toml')
  // Only what the server needs, and a proxy that leads nowhere: nothing here may reach the internet.
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR || '/tmp',
    LANG: 'C.UTF-8',
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: '127.0.0.1,localhost'
  }

  if (fresh) {
    log('banco e pasta de trabalho novos')
    prepareFolder(folder)
    await new Database(args.dsn, 'postgres').exec(
      `DROP DATABASE IF EXISTS ${args.banco} WITH (FORCE);\nCREATE DATABASE ${args.banco} TEMPLATE template0 ENCODING 'UTF8';`
    )
    await redis(args.redis, ['FLUSHDB'])
    const server = parseDsn(args.dsn)
    const cache = parseRedis(args.redis)
    const limit = { requests_per_minute: 100000 }
    const sample = fs.readFileSync(path.join(HERE, '../../../config.sample.toml'), 'utf8')
    fs.writeFileSync(
      config,
      configure(sample, {
        app: {
          env: 'prod',
          log_level: 'info',
          check_updates: false,
          encryption_key: 'chave-ficticia-de-32-caracteres!'
        },
        'app.server': { address: `127.0.0.1:${port}`, disable_secure_cookies: true },
        'upload.fs': { upload_path: path.join(folder, 'uploads') },
        db: {
          host: server.host,
          port: Number(server.port),
          user: server.user,
          // The server does not start without one. Homebrew's Postgres has none, and ignores what it gets.
          password: server.password || 'sem-senha',
          database: args.banco
        },
        redis: { address: `${cache.host}:${cache.port}`, db: cache.db },
        'rate_limit.widget': limit,
        'rate_limit.auth': limit,
        'rate_limit.public': limit,
        'rate_limit.media': limit,
        viajud: { robot_url: robot.url, robot_token: ROBOT_TOKEN, data_dir: data },
        whatsapp: { api_url: `${robot.url}/meta` }
      })
    )
    const options = {
      cwd: folder,
      env: { ...env, LIBREDESK_SYSTEM_USER_PASSWORD: SYSTEM_PASSWORD }
    }
    await once(binary, ['--config', config, '--install', '--idempotent-install', '--yes'], options)
    await once(binary, ['--config', config, '--upgrade', '--yes'], options)
    await presetLanguage(db)
  } else if (!fs.existsSync(path.join(folder, 'ids.json'))) {
    throw new Error(`Não há ambiente em ${folder}. Inicie uma vez sem --sem-semear.`)
  }
  await keepIndexesFresh(db)

  log('robô fictício e servidor')
  run(
    'robo',
    process.execPath,
    [
      path.join(HERE, 'robo.mjs'),
      ...['--porta', String(robotPort), '--dsn', args.dsn, '--banco', args.banco],
      ...['--pasta', data, '--servidor', base]
    ],
    { cwd: folder, env: { ...env, ...(process.env.PSQL ? { PSQL: process.env.PSQL } : {}) } }
  )
  await waitFor(
    'o robô fictício não respondeu',
    async () => (await fetch(`${robot.url}/api/robo/saude`)).ok
  )
  const server = run('servidor', binary, ['--config', config], { cwd: folder, env })
  await waitFor('o servidor não respondeu', async () => (await fetch(`${base}/health`)).ok)

  const idsFile = path.join(folder, 'ids.json')
  if (fresh) {
    const ids = await seed({ base, db, data, robot, log })
    fs.writeFileSync(idsFile, `${JSON.stringify(ids, null, 2)}\n`)
  }
  await resumeRunning(db, JSON.parse(fs.readFileSync(idsFile, 'utf8')).em_andamento)

  const summary = {
    servidor: base,
    robo: robot.url,
    pasta: folder,
    ids: idsFile,
    usuarios: AGENTS.map(({ key }) => `${key}@${EMAIL_DOMAIN}`),
    senha: PASSWORD,
    pid: process.pid,
    pid_servidor: server.pid
  }
  if (args['so-semear']) {
    delete summary.pid
    delete summary.pid_servidor
    console.log(JSON.stringify({ ...summary, semeado: true }))
    return stop(0)
  }
  fs.writeFileSync(path.join(folder, 'ambiente.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.log(JSON.stringify(summary))
  log('pronto. Ctrl-C para parar.')
  setInterval(() => keepIndexesFresh(db).catch((error) => log(error.message)), 3_600_000)
  return undefined
}

process.on('exit', () => {
  for (const { child } of children) if (child.exitCode === null) child.kill('SIGKILL')
})
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0, 'parando'))
main().catch((error) => stop(1, `falhou: ${error.message}`))
