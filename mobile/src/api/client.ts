import { t } from '@/i18n'
import { ApiError, kindOfStatus } from './errors'
import { encodeMultipart, type FormField } from './multipart'

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  query?: Record<string, QueryValue>
  /** Sent as JSON. */
  body?: unknown
  /** Sent as multipart/form-data, in this order. */
  form?: FormField[]
  timeout?: number
  signal?: AbortSignal
}

/** What an answer means to who asked for it. */
interface Belonging {
  /** It still comes after the person left: who asked tells how it ended, and to whom. */
  outlives?: boolean
}

/** A finished answer: the body has already arrived. */
export interface Answer {
  status: number
  ok: boolean
  headers: Headers
  text: string
  /** Only when the request asked for a file. */
  bytes: Uint8Array | null
}

/** What the session gives the client: where the server is and how this phone proves who it is. */
export interface Connection {
  server: string
  headers: Record<string, string>
}

interface Setup {
  /** Null while nobody is signed in. */
  connection: () => Connection | null
  /** Whose session it is: the same value until they leave. */
  session?: () => unknown
  isOnline: () => boolean
  /** The server no longer accepts the session. */
  onUnauthorized: () => void
}

const DEFAULT_TIMEOUT = 15_000

let setup: Setup = { connection: () => null, isOnline: () => true, onUnauthorized: () => {} }

/** configureClient is called once, by the session. */
export const configureClient = (value: Setup) => {
  setup = value
}

export function currentConnection(): Connection {
  const connection = setup.connection()
  if (!connection) throw new ApiError('unauthorized', t('auth.invalidOrExpiredSession'))
  return connection
}

export function buildUrl(server: string, path: string, query: RequestOptions['query'] = {}) {
  const search = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
    .join('&')
  return `${server}${path}${search ? `${path.includes('?') ? '&' : '?'}${search}` : ''}`
}

// How far the server's clock is from the phone's, by the date of its last answer.
let skew = 0

/** serverNow is the time at the server, to compare with what it wrote. */
export const serverNow = () => Date.now() + skew

/**
 * send makes one request, once. It never tries again by itself: only who called knows whether repeating is
 * safe. Reads are repeated by the query cache; what changes something, never.
 */
export async function send(
  connection: Connection,
  method: Method,
  path: string,
  {
    query,
    body,
    form,
    timeout = DEFAULT_TIMEOUT,
    signal,
    binary
  }: RequestOptions & { binary?: boolean } = {}
): Promise<Answer> {
  // A file made on the spot is asked for with a POST, and changes nothing either.
  const isRead = method === 'GET' || binary
  if (!setup.isOnline()) {
    // Only who asked for a change needs to hear that it did not leave the phone.
    const text = isRead ? 'globals.messages.noInternetConnection' : 'app.error.offline'
    throw new ApiError('offline', t(text))
  }

  const headers: Record<string, string> = { Accept: 'application/json', ...connection.headers }
  let payload: string | Uint8Array | undefined
  if (form) {
    const encoded = await encodeMultipart(form)
    payload = encoded.body
    headers['Content-Type'] = encoded.contentType
  } else if (body !== undefined) {
    payload = JSON.stringify(body)
    headers['Content-Type'] = 'application/json'
  }

  const controller = new AbortController()
  let expired = false
  const timer = setTimeout(() => {
    expired = true
    controller.abort()
  }, timeout)
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel)
  if (signal?.aborted) cancel()
  try {
    // Without `omit` iOS would keep the session's cookie on disk, outside the Keychain.
    const response = await fetch(buildUrl(connection.server, path, query), {
      method,
      headers,
      body: payload as BodyInit | undefined,
      credentials: 'omit',
      signal: controller.signal
    })
    const date = Date.parse(response.headers.get('date') ?? '')
    if (date) skew = date - Date.now()
    // The body counts for the deadline too. A failed download still brings the error as text.
    const file = binary && response.ok
    const bytes = file ? new Uint8Array(await response.arrayBuffer()) : null
    const text = file ? '' : await response.text()
    return { status: response.status, ok: response.ok, headers: response.headers, text, bytes }
  } catch {
    const uncertain = !isRead
    if (signal?.aborted && !expired) throw new ApiError('canceled', '', { uncertain })
    if (expired) throw new ApiError('timeout', t('app.error.timeout'), { uncertain })
    throw new ApiError('offline', t('app.error.noAnswer'), { uncertain })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

interface Envelope<T> {
  status?: string
  data?: T
  message?: string
  error_type?: string
}

/** readEnvelope takes the data out of the server's answer, or throws its error. `isChange` is for what may be done twice. */
export function readEnvelope<T>(answer: Answer, isChange = false): T {
  let envelope: Envelope<T> | null = null
  try {
    envelope = answer.text ? (JSON.parse(answer.text) as Envelope<T>) : null
  } catch {
    // A proxy in front of the server answers with a page, not with the envelope.
  }
  if (answer.ok && envelope && envelope.status !== 'error') return envelope.data as T
  const status = answer.ok ? 502 : answer.status
  const kind = kindOfStatus(status)
  // The server writes this one in English.
  const text = kind === 'busy' ? t('globals.messages.tooManyRequests') : envelope?.message
  throw new ApiError(kind, text || t('app.error.server'), {
    status,
    type: envelope?.error_type,
    data: envelope?.data,
    // A gateway gives up on a slow order while the server is still carrying it out.
    uncertain: isChange && !envelope && status >= 500
  })
}

/**
 * untilSignOut gives an answer only to who asked for it. Once they leave it never comes, because what waits for it
 * would go on in the account of who comes next.
 */
export function untilSignOut<T>(work: Promise<T>): Promise<T> {
  const session = setup.session?.()
  const ifStillHere =
    <V>(go: (value: V) => void) =>
    (value: V) => {
      if (setup.session?.() === session) go(value)
    }
  return new Promise((resolve, reject) => {
    work.then(ifStillHere<T>(resolve), ifStillHere(reject))
  })
}

async function ask<T>(method: Method, path: string, options?: RequestOptions): Promise<T> {
  const answer = await send(currentConnection(), method, path, options)
  if (answer.status === 401) setup.onUnauthorized()
  return readEnvelope<T>(answer, method !== 'GET')
}

function request<T>(
  method: Method,
  path: string,
  { outlives, ...options }: RequestOptions & Belonging = {}
): Promise<T> {
  const work = ask<T>(method, path, options)
  return outlives ? work : untilSignOut(work)
}

/** download gets a file made on the spot, such as a zip, asked for with a body. */
export async function download(
  path: string,
  body: unknown,
  timeout: number
): Promise<Answer & { bytes: Uint8Array }> {
  const answer = await untilSignOut(
    send(currentConnection(), 'POST', path, { body, timeout, binary: true })
  )
  if (answer.status === 401) setup.onUnauthorized()
  if (!answer.bytes) readEnvelope(answer)
  return { ...answer, bytes: answer.bytes ?? new Uint8Array() }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions & Belonging) =>
    request<T>('POST', path, { ...(options?.form ? {} : { body: body ?? {} }), ...options }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, { ...(options?.form ? {} : { body: body ?? {} }), ...options }),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('DELETE', path, { ...(body === undefined ? {} : { body }), ...options })
}

/** reportUnauthorized is for who asks the server for something without `api`, such as a download. */
export const reportUnauthorized = () => setup.onUnauthorized()

/** fileSource is what an image or a download needs to read a file of the server, with the session. */
export function fileSource(path: string) {
  const connection = setup.connection()
  if (!connection) return null
  const uri = path.startsWith('/') ? `${connection.server}${path}` : path
  // Any other address is of another place, such as the storage of the files, which must never receive the session.
  return { uri, headers: uri.startsWith(`${connection.server}/`) ? connection.headers : {} }
}
