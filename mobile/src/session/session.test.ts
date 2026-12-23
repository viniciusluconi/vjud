import AsyncStorage from '@react-native-async-storage/async-storage'

import { api } from '@/api/client'
import { t } from '@/i18n'
import { toast, useToasts } from '@/ui/toast'
import {
  endSession,
  getPublicConfig,
  onSignOut,
  refreshAgent,
  restoreSession,
  retryRestore,
  setLockEnabled,
  signIn,
  signOut,
  useSession
} from '.'
import * as keychain from './keychain'
import { useLock } from './lock'
import { can } from './store'

jest.mock('./keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))

const SERVER = 'https://vjud.exemplo.invalid'
const AGENT = {
  id: 7,
  first_name: 'Helena',
  last_name: 'Duarte',
  email: 'helena@exemplo.invalid',
  permissions: ['viajud:read'],
  roles: ['Admin'],
  teams: []
}

const vault = new Map<string, string>()
let answers: Record<string, () => Response | Promise<Response>>
const asked: { method: string; path: string; headers: Record<string, string>; body?: unknown }[] =
  []

const ok = (data: unknown, headers?: Record<string, string>) => () =>
  new Response(JSON.stringify({ status: 'success', data }), { status: 200, headers })
const refused = (status: number, message: string) => () =>
  new Response(JSON.stringify({ status: 'error', message }), { status })

beforeEach(async () => {
  await endSession()
  await AsyncStorage.clear()
  vault.clear()
  asked.length = 0
  jest.mocked(keychain.read).mockImplementation(async (key) => vault.get(key) ?? null)
  jest.mocked(keychain.write).mockImplementation(async (key, value) => void vault.set(key, value))
  jest.mocked(keychain.remove).mockImplementation(async (key) => void vault.delete(key))
  answers = {
    'GET /api/v1/app/info': ok({ session: true, oidc: true, push: false }),
    'POST /api/v1/app/sessions': ok({
      token: 'vja_abc',
      expires_at: '2027-01-21T12:00:00Z',
      user: AGENT
    }),
    'GET /api/v1/agents/me': ok(AGENT),
    'DELETE /api/v1/app/sessions/current': ok(true)
  }
  globalThis.fetch = jest.fn(async (url: string, init: RequestInit) => {
    const path = url.slice(SERVER.length).split('?')[0]!
    asked.push({
      method: init.method!,
      path,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined
    })
    const answer = answers[`${init.method} ${path}`]
    if (!answer) throw new Error(`unexpected ${init.method} ${path}`)
    return answer()
  }) as unknown as typeof fetch
})

test('signing in keeps the token in the Keychain, and the password nowhere', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo-da-helena')
  const { status, agent, credential } = useSession.getState()
  expect(status).toBe('signedIn')
  expect(agent?.first_name).toBe('Helena')
  expect(credential).toMatchObject({ kind: 'app', token: 'vja_abc', server: SERVER })
  const kept = [
    ...vault.values(),
    ...(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()))
  ]
  expect(JSON.stringify(kept)).toContain('vja_abc')
  expect(JSON.stringify(kept)).not.toContain('segredo-da-helena')
  expect(asked.at(-1)?.headers.Authorization).toBe('Bearer vja_abc')
})

test("a server without the app's session is used with the web's", async () => {
  answers['GET /api/v1/app/info'] = refused(404, 'Route not found')
  answers['POST /api/v1/auth/login'] = ok(AGENT, {
    'set-cookie':
      'libredesk_session=abc123; path=/; HttpOnly, csrf_token=x+/y=; expires=Tue, 22 Dec 2026 10:00:00 GMT'
  })
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  expect(useSession.getState().credential).toMatchObject({
    kind: 'web',
    session: 'abc123',
    csrf: 'x+/y='
  })
  expect(asked.find(({ path }) => path === '/api/v1/agents/me')?.headers).toMatchObject({
    Cookie: 'libredesk_session=abc123; csrf_token=x+/y=',
    'X-CSRFTOKEN': 'x+/y='
  })
})

test('a wrong password changes nothing and says why', async () => {
  answers['POST /api/v1/app/sessions'] = refused(400, 'E-mail ou senha inválidos.')
  await expect(signIn(SERVER, 'helena@exemplo.invalid', 'x')).rejects.toThrow(
    'E-mail ou senha inválidos.'
  )
  expect(useSession.getState().status).toBe('signedOut')
  expect(vault.size).toBe(0)
})

test('a drop right after signing in is tried again with the same session', async () => {
  const read = answers['GET /api/v1/agents/me']!
  delete answers['GET /api/v1/agents/me']
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  expect(useSession.getState()).toMatchObject({ status: 'loading', notice: expect.any(String) })
  answers['GET /api/v1/agents/me'] = read
  await retryRestore()
  expect(useSession.getState().status).toBe('signedIn')
  expect(asked.filter(({ method }) => method === 'POST')).toHaveLength(1)
})

test.each([
  ['a page of another site', 200, '<!doctype html>', 'Não encontramos o Vjud neste endereço.'],
  ['a page that does not exist', 404, 'Not Found', 'Não encontramos o Vjud neste endereço.'],
  ['a gateway that says it is down', 503, '<html></html>', t('app.error.server')]
])('the address of %s', async (_name, status, page, text) => {
  answers['GET /api/v1/config'] = () => new Response(page, { status })
  await expect(getPublicConfig(SERVER)).rejects.toThrow(text)
})

test('the app opens again with the saved session', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  useSession.setState({ status: 'loading', credential: null, agent: null })
  await restoreSession()
  expect(useSession.getState()).toMatchObject({ status: 'signedIn', credential: { kind: 'app' } })
})

test('without connection the session waits instead of being lost', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  useSession.setState({ status: 'loading', credential: null, agent: null })
  answers = {}
  await restoreSession()
  expect(useSession.getState().status).toBe('loading')
  expect(useSession.getState().notice).not.toBe('')
  expect(vault.size).toBe(1)
})

test('what a removed app left in the Keychain is not a session', async () => {
  vault.set('vjud.sessao', JSON.stringify({ kind: 'app', server: SERVER, token: 'vja_velho' }))
  await restoreSession()
  expect(useSession.getState().status).toBe('signedOut')
  expect(vault.size).toBe(0)
})

test('who cannot unlock the app does not read, after leaving, what waited behind the lock', async () => {
  toast.info('Processo cadastrado.')
  await endSession()
  expect(useToasts.getState().items).toHaveLength(1)
  useLock.setState({ locked: true })
  await endSession()
  expect(useToasts.getState().items).toHaveLength(0)
  useLock.setState({ locked: false })
})

test('leaving takes away what a notice offers to do, and leaves the others', async () => {
  useToasts.setState({ items: [] })
  toast.info('Cálculo limpo.', { label: 'Desfazer', onPress: jest.fn() })
  toast.info('Processo cadastrado.')
  await endSession()
  expect(useToasts.getState().items.map(({ text }) => text)).toEqual(['Processo cadastrado.'])
})

test('a refused Face ID leaves the app locked, with the session kept', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  await setLockEnabled(true)
  expect(keychain.write).toHaveBeenLastCalledWith('vjud.sessao', expect.any(String), true)
  jest.mocked(keychain.read).mockRejectedValueOnce(new Error('user canceled'))
  await restoreSession()
  expect(useSession.getState().status).toBe('locked')
  expect(vault.size).toBe(1)
})

test('one refusal is confirmed before the session ends', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  answers['GET /api/v1/viajud/inicio'] = refused(401, 'Algo deu errado')
  await expect(api.get('/api/v1/viajud/inicio')).rejects.toThrow()
  await new Promise(setImmediate)
  expect(useSession.getState().status).toBe('signedIn')

  answers['GET /api/v1/agents/me'] = refused(401, 'Sessão inválida ou expirada')
  await expect(api.get('/api/v1/viajud/inicio')).rejects.toThrow()
  await new Promise(setImmediate)
  expect(useSession.getState()).toMatchObject({
    status: 'signedOut',
    notice: 'Sua sessão terminou. Entre de novo.'
  })
  expect(vault.size).toBe(0)
})

test('signing out ends the session in the server, and here even without connection', async () => {
  const order: string[] = []
  const stopBefore = onSignOut(() => void order.push('before'), 'before')
  const stopAfter = onSignOut(() => void order.push('after'))
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  await signOut()
  expect(asked.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/v1/app/sessions/current' })
  expect(order).toEqual(['before', 'after'])

  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  delete answers['DELETE /api/v1/app/sessions/current']
  await signOut()
  expect(useSession.getState().status).toBe('signedOut')
  expect(vault.size).toBe(0)
  stopBefore()
  stopAfter()
})

test('an answer that comes after the person left changes nothing for who comes next', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  let arrive: () => void = () => undefined
  answers['GET /api/v1/agents/me'] = () =>
    new Promise((resolve) => (arrive = () => resolve(refused(401, 'Sessão inválida')())))
  const late = refreshAgent()
  answers['GET /api/v1/agents/me'] = ok(AGENT)
  await signOut()
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  arrive()
  await late
  expect(useSession.getState()).toMatchObject({ status: 'signedIn', notice: '' })
})

test('a session iOS threw away, with new faces on the phone, takes with it what the screens kept', async () => {
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  await setLockEnabled(true)
  await AsyncStorage.setItem('vjud.nova-conversa', 'Acordo sigiloso')
  jest.mocked(keychain.read).mockResolvedValue(null)
  await restoreSession()
  expect(useSession.getState()).toMatchObject({
    status: 'signedOut',
    notice: t('app.lock.changed')
  })
  expect(await AsyncStorage.getItem('vjud.nova-conversa')).toBeNull()
})

test('what a screen kept of one person does not stay for the next, even if it was not opened', async () => {
  await AsyncStorage.multiSet([
    ['vjud.servidor', SERVER],
    ['vjud.nova-conversa', 'Acordo sigiloso'],
    ['de-outra-biblioteca', '1']
  ])
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  await signOut()
  expect([...(await AsyncStorage.getAllKeys())].sort()).toEqual([
    'de-outra-biblioteca',
    'vjud.instalado',
    'vjud.servidor'
  ])
})

test('a role without permissions gives none, and a new one shows at the next reading', async () => {
  answers['GET /api/v1/agents/me'] = ok({ ...AGENT, permissions: null, roles: null })
  await signIn(SERVER, 'helena@exemplo.invalid', 'segredo')
  expect(can('viajud:read')).toBe(false)
  answers['GET /api/v1/agents/me'] = ok(AGENT)
  await refreshAgent()
  expect(can('viajud:read')).toBe(true)
})
