import AsyncStorage from '@react-native-async-storage/async-storage'

import {
  api,
  configureClient,
  readEnvelope,
  send,
  type Answer,
  type Connection
} from '@/api/client'
import { ApiError, isApiError } from '@/api/errors'
import type { AppInfo, CurrentAgent, PublicConfig } from '@/api/types/account'
import { t } from '@/i18n'
import { isOnline } from '@/realtime/network'
import { closeOverlays } from '@/ui/overlay'
import { useToasts } from '@/ui/toast'
import {
  connectionOf,
  deleteCredential,
  isLockEnabled,
  readCookie,
  readCredential,
  saveCredential,
  type Credential
} from './credential'
import { deviceDescription } from './device'
import { useLock } from './lock'
import { useSession } from './store'

export { can, useAgent, useCan, useSession } from './store'

// What must end with the session: the live connection, the cached data, this phone's notifications.
type Cleanup = () => void | Promise<void>
const beforeSignOut = new Set<Cleanup>()
const afterSignOut = new Set<Cleanup>()

/** onSignOut registers what to undo when the session ends; `before` runs while requests still work. */
export function onSignOut(cleanup: Cleanup, moment: 'before' | 'after' = 'after') {
  const list = moment === 'before' ? beforeSignOut : afterSignOut
  list.add(cleanup)
  return () => list.delete(cleanup)
}

configureClient({
  connection: () => {
    const { credential } = useSession.getState()
    return credential && connectionOf(credential)
  },
  session: () => useSession.getState().credential,
  isOnline,
  onUnauthorized: () => void confirmExpired()
})

let confirming = false

/**
 * confirmExpired asks who is signed in before ending the session: with the web's cookies the server also
 * answers 401 when its database fails for a moment.
 */
async function confirmExpired() {
  const { status, credential } = useSession.getState()
  if (confirming || status !== 'signedIn' || !credential) return
  confirming = true
  try {
    const answer = await send(connectionOf(credential), 'GET', '/api/v1/agents/me')
    if (answer.status === 401 && useSession.getState().credential === credential) {
      await endSession(t('app.session.expired'))
    }
  } catch {
    // Without an answer nothing is known: the next request finds out.
  } finally {
    confirming = false
  }
}

/** readAgent takes the signed-in person out of an answer. A role without permissions comes as null. */
function readAgent(answer: Answer): CurrentAgent {
  const agent = readEnvelope<CurrentAgent>(answer)
  return {
    ...agent,
    roles: agent.roles ?? [],
    permissions: agent.permissions ?? [],
    teams: agent.teams ?? []
  }
}

const anonymous = (server: string): Connection => ({ server, headers: {} })

/** getPublicConfig reads what the sign-in screen shows; it also proves that there is a server there. */
export async function getPublicConfig(server: string, signal?: AbortSignal): Promise<PublicConfig> {
  const answer = await send(anonymous(server), 'GET', '/api/v1/config', { signal })
  try {
    const config = readEnvelope<PublicConfig>(answer)
    if (config && typeof config === 'object') return config
  } catch (error) {
    // Only the Vjud gives a type to its errors. With a 5xx it may be there, behind a gateway that says it is down.
    if (answer.status >= 500 || (isApiError(error) && error.type)) throw error
  }
  throw new ApiError('server', t('app.server.notVjud'))
}

/** getAppInfo tells what the server offers to the app, or null in a server that came before the app. */
export async function getAppInfo(server: string, signal?: AbortSignal): Promise<AppInfo | null> {
  try {
    return readEnvelope<AppInfo>(
      await send(anonymous(server), 'GET', '/api/v1/app/info', { signal })
    )
  } catch (error) {
    if (isApiError(error) && error.status) return null
    throw error
  }
}

export interface AppLogin {
  token: string
  expires_at: string
  user: CurrentAgent
}

/** signIn exchanges the e-mail and password for a session. The password is not kept anywhere. */
export async function signIn(server: string, email: string, password: string) {
  const appInfo = await getAppInfo(server)
  if (appInfo?.session) {
    const answer = await send(anonymous(server), 'POST', '/api/v1/app/sessions', {
      body: { email, password, ...deviceDescription() }
    })
    return openAppSession(server, appInfo, readEnvelope<AppLogin>(answer))
  }

  const answer = await send(anonymous(server), 'POST', '/api/v1/auth/login', {
    body: { email, password }
  })
  const user = readEnvelope<CurrentAgent>(answer)
  const cookies = answer.headers.get('set-cookie')
  const session = readCookie(cookies, 'libredesk_session')
  const csrf = readCookie(cookies, 'csrf_token')
  if (!session || !csrf) throw new ApiError('server', t('app.error.server'))
  await start(
    { kind: 'web', server, session, csrf, userId: user.id, email: user.email ?? email },
    appInfo
  )
}

export async function openAppSession(server: string, appInfo: AppInfo, login: AppLogin) {
  const { token, expires_at: expiresAt, user } = login
  await start(
    { kind: 'app', server, token, expiresAt, userId: user.id, email: user.email ?? '' },
    appInfo
  )
}

async function start(credential: Credential, appInfo: AppInfo | null) {
  // Kept first: if what comes next fails, trying again uses the same session instead of opening another.
  await saveCredential(credential, false)
  useSession.setState({ credential, appInfo, lockEnabled: false, notice: '' })
  // The answer of the sign-in does not bring the permissions, which decide what the app shows.
  await loadAgent(credential)
}

/** restoreSession opens the app with the saved session. With the lock on, it asks for Face ID. */
export async function restoreSession() {
  const lockEnabled = await isLockEnabled()
  let credential: Credential | null
  try {
    credential = await readCredential()
  } catch {
    // Face ID was refused or is not available now: the session stays saved and the person may try again.
    useSession.setState({ status: 'locked', lockEnabled })
    return
  }
  // iOS throws the credential away when the faces or the fingers registered on the phone change.
  if (!credential) return endSession(lockEnabled ? t('app.lock.changed') : '')
  useSession.setState({ credential, lockEnabled })
  await loadAgent(credential)
}

/** loadAgent reads who is signed in. Without a connection the screen offers to try again. */
async function loadAgent(credential: Credential) {
  try {
    const answer = await send(connectionOf(credential), 'GET', '/api/v1/agents/me')
    if (answer.status === 401) return await endSession(t('app.session.expired'))
    const agent = readAgent(answer)
    useSession.setState({ status: 'signedIn', agent, notice: '' })
    if (useSession.getState().appInfo) return
    void getAppInfo(credential.server).then(
      (appInfo) => useSession.setState({ appInfo }),
      () => undefined
    )
  } catch (error) {
    useSession.setState({
      status: 'loading',
      notice: isApiError(error) ? error.message : t('app.error.server')
    })
  }
}

/** retryRestore tries again after a start without connection. */
export async function retryRestore() {
  const { credential } = useSession.getState()
  useSession.setState({ notice: '' })
  if (credential) await loadAgent(credential)
  else await restoreSession()
}

/** refreshAgent reads the person's data and permissions again: the office may have changed them. */
export async function refreshAgent() {
  const { credential } = useSession.getState()
  if (!credential) return
  const answer = await send(connectionOf(credential), 'GET', '/api/v1/agents/me')
  // Meanwhile the person may have left, and someone else come in.
  if (useSession.getState().credential !== credential) return
  if (answer.status === 401) return endSession(t('app.session.expired'))
  useSession.setState({ agent: readAgent(answer) })
}

/** setLockEnabled turns the Face ID lock on or off, rewriting the credential with the new protection. */
export async function setLockEnabled(enabled: boolean) {
  const { credential } = useSession.getState()
  if (!credential) return
  await saveCredential(credential, enabled)
  useSession.setState({ lockEnabled: enabled })
}

// What stays for the next person: where the office's Vjud is, how the app looks, and an order to a court without an
// answer, which is only shown to who made it.
const KEPT = new Set(['vjud.instalado', 'vjud.servidor', 'vjud.tema', 'vjud.pedido'])

/** clearStorage deletes what the screens kept, also the ones that were not opened this time. */
async function clearStorage() {
  const keys = await AsyncStorage.getAllKeys()
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith('vjud.') && !KEPT.has(key)))
}

const run = (list: Set<Cleanup>) => Promise.allSettled([...list].map(async (cleanup) => cleanup()))

/** endSession forgets the session on this phone, without talking to the server. */
export async function endSession(notice = '') {
  // Before the screens go: what is open over one would stay without it.
  closeOverlays()
  // Neither does what waited behind the lock, which who is holding the phone may not be able to open, nor what a notice
  // offers to do, such as to undo: it would bring back what was this person's.
  const { locked } = useLock.getState()
  useToasts.setState(({ items }) => ({ items: items.filter(({ action }) => !locked && !action) }))
  await deleteCredential()
  useSession.setState({
    status: 'signedOut',
    credential: null,
    agent: null,
    appInfo: null,
    lockEnabled: false,
    notice
  })
  await run(afterSignOut)
  await clearStorage()
}

/**
 * signOut ends the session on the server and on this phone. Without a connection the phone forgets it all
 * the same, and the server's session ends by itself.
 */
export async function signOut() {
  const { credential } = useSession.getState()
  if (credential) {
    await run(beforeSignOut)
    try {
      if (credential.kind === 'app') await api.delete('/api/v1/app/sessions/current')
      else await api.post('/api/v1/auth/logout')
    } catch {
      // The phone forgets the session anyway.
    }
  }
  await endSession()
}
