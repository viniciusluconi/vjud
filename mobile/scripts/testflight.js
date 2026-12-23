// Talks to App Store Connect about the builds of the app, for the workflow that sends them to TestFlight
// (.github/workflows/testflight.yml).
//
//   node scripts/testflight.js conferir            what is registered at Apple, and what is still missing
//   node scripts/testflight.js aguardar <build>    waits until Apple finishes processing a build
//
// It only reads: it never sends a build for review nor changes who receives it. The key comes from the
// environment, where the workflow puts the secrets of the repository.
const { sign } = require('crypto')

const API = 'https://api.appstoreconnect.apple.com/v1'
const BUNDLE_ID = 'com.viniciusluconi.vjud'
const INTERVAL_MS = 30_000
const LIMIT_MS = 45 * 60_000
const TOKEN_SECONDS = 15 * 60

const base64url = (value) => Buffer.from(value).toString('base64url')

/** createToken signs the short-lived pass that App Store Connect asks for in every request. */
function createToken({ keyId, issuer, key }, now = Date.now()) {
  const issued = Math.floor(now / 1000)
  const content = [
    { alg: 'ES256', kid: keyId, typ: 'JWT' },
    { iss: issuer, iat: issued, exp: issued + TOKEN_SECONDS, aud: 'appstoreconnect-v1' }
  ]
    .map((part) => base64url(JSON.stringify(part)))
    .join('.')
  const signature = sign('sha256', Buffer.from(content), { key, dsaEncoding: 'ieee-p1363' })
  return `${content}.${base64url(signature)}`
}

const SECRETS = [
  'APP_STORE_CONNECT_KEY_ID',
  'APP_STORE_CONNECT_ISSUER_ID',
  'APP_STORE_CONNECT_KEY',
  'APPLE_TEAM_ID'
]

function credentials() {
  const missing = SECRETS.filter((name) => !process.env[name])
  if (missing.length) {
    throw new Error(
      `Faltam segredos no GitHub (Settings › Secrets and variables › Actions):\n- ${missing.join('\n- ')}`
    )
  }
  const [keyId, issuer, key] = SECRETS.map((name) => process.env[name].trim())
  if (!key.includes('-----BEGIN PRIVATE KEY-----')) {
    throw new Error('APP_STORE_CONNECT_KEY tem de ser o texto inteiro do arquivo .p8.')
  }
  return { keyId, issuer, key }
}

async function get(path, query) {
  const url = new URL(`${API}${path}`)
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  const answer = await fetch(url, {
    headers: { Authorization: `Bearer ${createToken(credentials())}` }
  })
  const body = await answer.json().catch(() => ({}))
  if (answer.ok) return body
  const reason = body.errors?.map((error) => `${error.title}: ${error.detail}`).join(' ')
  const error = new Error(`App Store Connect respondeu ${answer.status}. ${reason ?? ''}`)
  throw Object.assign(error, { status: answer.status })
}

const findIdentifier = () =>
  get('/bundleIds', { 'filter[identifier]': BUNDLE_ID, include: 'bundleIdCapabilities' })
const exact = ({ data }) => data.find((item) => item.attributes.identifier === BUNDLE_ID)

/** isAdmin tells whose the key is. Only an administrator's reads the users, and has Apple sign in its cloud. */
const isAdmin = () =>
  get('/users', { limit: 1 }).then(
    () => true,
    (error) => {
      if (error.status === 403) return false
      throw error
    }
  )

async function findApp() {
  const { data } = await get('/apps', { 'filter[bundleId]': BUNDLE_ID })
  // The filter also brings identifiers that only begin the same.
  return data.find((item) => item.attributes.bundleId === BUNDLE_ID)
}

/** missingAt tells what still has to be registered at Apple, in the order it is done. */
function missingAt({ identifiers, app, groups, admin }) {
  const identifier = exact(identifiers)
  const own = new Set(identifier?.relationships.bundleIdCapabilities.data.map(({ id }) => id))
  const push = (identifiers.included ?? []).some(
    ({ id, attributes }) => own.has(id) && attributes.capabilityType === 'PUSH_NOTIFICATIONS'
  )
  const missing = admin
    ? []
    : [
        'Uma chave com o papel Admin, para a Apple assinar o app: App Store Connect › Users and Access › Integrations'
      ]
  if (!identifier) {
    missing.push(
      `O identificador ${BUNDLE_ID}, com Push Notifications: developer.apple.com › Identifiers › +`
    )
  } else if (!push) {
    missing.push('Push Notifications ligado no identificador: developer.apple.com › Identifiers')
  }
  if (!app) missing.push('O app Vjud: App Store Connect › Apps › + › New App')
  else if (!groups.some((group) => group.attributes.isInternalGroup)) {
    missing.push(
      'Um grupo de teste interno: App Store Connect › Vjud › TestFlight › Internal Testing'
    )
  }
  return missing
}

async function check() {
  const [identifiers, app, admin] = await Promise.all([
    findIdentifier(),
    findApp(),
    isAdmin()
  ])
  const groups = app ? (await get(`/apps/${app.id}/betaGroups`, {})).data : []
  const missing = missingAt({ identifiers, app, groups, admin })
  if (missing.length) throw new Error(`Falta cadastrar na Apple:\n- ${missing.join('\n- ')}`)
  console.log(`Tudo cadastrado: ${app.attributes.name} (${BUNDLE_ID}).`)
}

/** outcome reads how the processing of a build is going: `done`, `failed`, or neither yet. */
function outcome({ data = [], included = [] }) {
  const [build] = data
  if (!build) return { state: 'waiting', text: 'A Apple ainda não listou o build.' }
  const { processingState, buildAudienceType } = build.attributes
  const internal = included.find((item) => item.type === 'buildBetaDetails')?.attributes
    .internalBuildState
  if (processingState === 'FAILED' || processingState === 'INVALID') {
    return { state: 'failed', text: `A Apple recusou o build: ${processingState}.` }
  }
  if (internal === 'PROCESSING_EXCEPTION' || internal === 'MISSING_EXPORT_COMPLIANCE') {
    return { state: 'failed', text: `O build não pode ser testado: ${internal}.` }
  }
  if (processingState === 'VALID' && internal !== 'PROCESSING') {
    return {
      state: 'done',
      text: `Build processado. Situação no teste interno: ${internal ?? '—'}. Público: ${buildAudienceType}.`
    }
  }
  return { state: 'waiting', text: `Em processamento (${processingState}).` }
}

async function wait(number) {
  const app = await findApp()
  if (!app) throw new Error(`O app ${BUNDLE_ID} não existe no App Store Connect.`)
  const limit = Date.now() + LIMIT_MS
  let last = ''
  while (Date.now() < limit) {
    const answer = await get('/builds', {
      'filter[app]': app.id,
      'filter[version]': number,
      include: 'buildBetaDetail'
    })
    const { state, text } = outcome(answer)
    if (text !== last) console.log(text)
    last = text
    if (state === 'done') return console.log(`Build ${number}: ${text}`)
    if (state === 'failed') throw new Error(text)
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS))
  }
  throw new Error(
    `O build ${number} foi enviado, mas a Apple não terminou de processar em 45 minutos.`
  )
}

module.exports = { createToken, missingAt, outcome }

if (require.main === module) {
  const [, , command, number] = process.argv
  const commands = { conferir: check, aguardar: () => wait(number) }
  if (!commands[command] || (command === 'aguardar' && !number)) {
    console.error('Uso: node scripts/testflight.js conferir | aguardar <build>')
    process.exit(2)
  }
  commands[command]().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
